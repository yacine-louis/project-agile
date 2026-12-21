import * as v from "valibot";
import { createServerFn } from "@tanstack/react-start";
import {
  PROFILE_EDITABLE_FIELDS,
  STUDENT_LEVELS,
  type PublicUser,
  type UserProfile,
} from "~/auth/roles";

/**
 * Self-service profile management (Module 1).
 *
 * Authorization model: neither function accepts a target user id. The
 * profile being read/updated is always derived from the session cookie
 * server-side, so there is no way for a user to view or modify another
 * user's profile through these endpoints. Fields outside the caller's
 * role (see PROFILE_EDITABLE_FIELDS) — and any attempt to smuggle in
 * `role`, `isActive` or credentials — are rejected.
 */

export type ProfileResult =
  | { ok: true; profile: UserProfile }
  | { ok: false; error: string };

const nameSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1, "Le nom est requis."),
  v.maxLength(100, "Le nom est trop long."),
);
const emailSchema = v.pipe(
  v.string(),
  v.trim(),
  v.toLowerCase(),
  v.nonEmpty("L'email est requis."),
  v.email("Adresse email invalide."),
);
/** Optional free-text field: empty string clears it (stored as null). */
function optionalText(max: number, label: string) {
  return v.pipe(
    v.string(),
    v.trim(),
    v.maxLength(max, `${label} est trop long.`),
  );
}
const phoneSchema = v.pipe(
  v.string(),
  v.trim(),
  v.maxLength(20, "Le numéro de téléphone est trop long."),
  v.check(
    (value) => value === "" || /^[+0-9][0-9\s().-]{5,19}$/.test(value),
    "Numéro de téléphone invalide.",
  ),
);

/**
 * Strict shape: unknown keys (id, role, isActive, password, …) fail
 * validation instead of being silently ignored. Role-specific fields are
 * all optional here and filtered per role in the handler below.
 */
export const updateMyProfileSchema = v.strictObject({
  name: nameSchema,
  email: emailSchema,
  phone: v.optional(phoneSchema, ""),
  studentNumber: v.pipe(
    v.optional(v.string(), ""),
    v.transform((value) => value.trim()),
    v.maxLength(30, "Le matricule est trop long."),
    v.check(
      (value) => value === "" || /^[A-Za-z0-9-]+$/.test(value),
      "Le matricule ne peut contenir que des lettres, chiffres et tirets.",
    ),
  ),
  program: v.optional(optionalText(100, "La filière"), ""),
  level: v.optional(
    v.pipe(
      v.string(),
      v.check(
        (value) =>
          value === "" ||
          (STUDENT_LEVELS as readonly string[]).includes(value),
        "Niveau d'études invalide.",
      ),
    ),
    "",
  ),
  department: v.optional(optionalText(100, "Le département"), ""),
  specialty: v.optional(optionalText(100, "La spécialité"), ""),
});

export type UpdateMyProfileInput = v.InferOutput<typeof updateMyProfileSchema>;

const STUDENT_ONLY = ["studentNumber", "program", "level"] as const;
const STAFF_ONLY = ["department", "specialty"] as const;

async function requireSessionUser(
  permission: "profile:readOwn" | "profile:updateOwn",
): Promise<PublicUser> {
  const { requirePermission } = await import("~/auth/authorize.server");
  return requirePermission(permission);
}

function toUserProfile(row: {
  id: string;
  email: string;
  name: string;
  role: UserProfile["role"];
  isActive: boolean;
  phone: string | null;
  studentNumber: string | null;
  program: string | null;
  level: string | null;
  department: string | null;
  specialty: string | null;
  createdAt: Date;
}): UserProfile {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    isActive: row.isActive,
    phone: row.phone,
    studentNumber: row.studentNumber,
    program: row.program,
    level: row.level,
    department: row.department,
    specialty: row.specialty,
    createdAt: row.createdAt.toISOString(),
  };
}

async function loadProfile(userId: string): Promise<UserProfile | null> {
  const { db } = await import("~/db/client");
  const { users } = await import("~/db/schema");
  const { eq } = await import("drizzle-orm");
  const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return rows[0] ? toUserProfile(rows[0]) : null;
}

/** The connected user's own profile (role-specific fields included). */
export const getMyProfileFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<UserProfile> => {
    const user = await requireSessionUser("profile:readOwn");
    const profile = await loadProfile(user.id);
    if (!profile) throw new Error("Compte introuvable.");
    return profile;
  },
);

/** Update the connected user's own profile. Never targets another user. */
export const updateMyProfileFn = createServerFn({ method: "POST" })
  .validator(updateMyProfileSchema)
  .handler(async ({ data }): Promise<ProfileResult> => {
    const user = await requireSessionUser("profile:updateOwn");
    const editable = PROFILE_EDITABLE_FIELDS[user.role];

    // Reject fields that do not belong to the caller's role when they
    // carry a value (empty values are ignored, so a form that submits
    // every field still works).
    const forbidden: Array<{ field: string; label: string }> =
      user.role === "student"
        ? STAFF_ONLY.map((field) => ({ field, label: "Ce champ est réservé au personnel." }))
        : [
            ...STUDENT_ONLY.map((field) => ({
              field,
              label: "Ce champ est réservé aux étudiants.",
            })),
            ...(user.role === "responsable"
              ? [{ field: "specialty", label: "Ce champ n'est pas disponible pour votre rôle." }]
              : []),
          ];
    for (const { field, label } of forbidden) {
      const value = data[field as keyof UpdateMyProfileInput];
      if (typeof value === "string" && value.trim() !== "") {
        return { ok: false, error: label };
      }
    }

    const { db } = await import("~/db/client");
    const { users } = await import("~/db/schema");
    const { eq } = await import("drizzle-orm");

    if (data.email !== user.email) {
      const clash = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, data.email))
        .limit(1);
      if (clash[0] && clash[0].id !== user.id) {
        return { ok: false, error: "Un compte avec cet email existe déjà." };
      }
    }

    const emptyToNull = (value: string) => (value.trim() === "" ? null : value.trim());
    const patch: Record<string, string | null> = {
      name: data.name,
      email: data.email,
    };
    if (editable.includes("phone")) patch.phone = emptyToNull(data.phone);
    if (editable.includes("studentNumber"))
      patch.studentNumber = emptyToNull(data.studentNumber);
    if (editable.includes("program")) patch.program = emptyToNull(data.program);
    if (editable.includes("level")) patch.level = emptyToNull(data.level);
    if (editable.includes("department"))
      patch.department = emptyToNull(data.department);
    if (editable.includes("specialty"))
      patch.specialty = emptyToNull(data.specialty);

    const [row] = await db
      .update(users)
      .set(patch)
      .where(eq(users.id, user.id))
      .returning();
    if (!row) return { ok: false, error: "Compte introuvable." };
    return { ok: true, profile: toUserProfile(row) };
  });
