import * as v from "valibot";
import { createServerFn } from "@tanstack/react-start";
import type { Permission } from "~/auth/permissions";
import { ROLES, type ManagedUser, type PublicUser } from "~/auth/roles";

/**
 * User account management — PFE manager (responsable) only, via the RBAC
 * guards in `~/auth/authorize.server`. Every function re-checks the
 * caller's permission server-side; the route loader guard alone is never
 * trusted. Students/teachers/supervisors hold none of the `users:*`
 * permissions, so they are rejected here even if they call the function
 * directly.
 */

async function requireMgr(permission: Permission): Promise<PublicUser> {
  const { requirePermission } = await import("~/auth/authorize.server");
  return requirePermission(permission);
}

const emailSchema = v.pipe(
  v.string(),
  v.trim(),
  v.toLowerCase(),
  v.nonEmpty("L'email est requis."),
  v.email("Adresse email invalide."),
);
const nameSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1, "Le nom est requis."),
  v.maxLength(100, "Le nom est trop long."),
);
const roleSchema = v.picklist(ROLES);
const passwordSchema = v.pipe(
  v.string(),
  v.minLength(8, "Le mot de passe doit contenir au moins 8 caractères."),
);

export const createUserSchema = v.object({
  name: nameSchema,
  email: emailSchema,
  role: roleSchema,
  password: passwordSchema,
  isActive: v.optional(v.boolean(), true),
});

export const updateUserSchema = v.object({
  id: v.pipe(v.string(), v.nonEmpty("Identifiant manquant.")),
  name: nameSchema,
  email: emailSchema,
  role: roleSchema,
  isActive: v.boolean(),
  // Empty/omitted = password unchanged.
  password: v.optional(
    v.pipe(
      v.string(),
      v.check(
        (pw) => pw === "" || pw.length >= 8,
        "Le mot de passe doit contenir au moins 8 caractères.",
      ),
    ),
    "",
  ),
});

export const setUserActiveSchema = v.object({
  id: v.pipe(v.string(), v.nonEmpty("Identifiant manquant.")),
  isActive: v.boolean(),
});

export type CreateUserInput = v.InferOutput<typeof createUserSchema>;
export type UpdateUserInput = v.InferOutput<typeof updateUserSchema>;
export type MutateResult =
  | { ok: true; user: ManagedUser }
  | { ok: false; error: string };

async function assertEmailFree(email: string, exceptId?: string): Promise<void> {
  const { db } = await import("~/db/client");
  const { users } = await import("~/db/schema");
  const { eq } = await import("drizzle-orm");
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (rows[0] && rows[0].id !== exceptId) {
    throw new Error("Un compte avec cet email existe déjà.");
  }
}

function toManagedUser(row: {
  id: string;
  email: string;
  name: string;
  role: ManagedUser["role"];
  isActive: boolean;
  createdAt: Date;
}): ManagedUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Guard against a manager locking themselves out of account management. */
function assertNotSelfHarm(actor: PublicUser, targetId: string, changes: { role?: string; isActive?: boolean }) {
  if (actor.id !== targetId) return;
  if (changes.isActive === false) {
    throw new Error("Vous ne pouvez pas désactiver votre propre compte.");
  }
  if (changes.role && changes.role !== "responsable") {
    throw new Error("Vous ne pouvez pas retirer votre propre rôle de responsable PFE.");
  }
}

async function applyDeactivation(targetId: string, isActive: boolean) {
  if (isActive) return;
  const { revokeUserSessions } = await import("~/auth/session.server");
  await revokeUserSessions(targetId);
}

export const listUsersFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<ManagedUser[]> => {
    await requireMgr("users:read");
    const { db } = await import("~/db/client");
    const { users } = await import("~/db/schema");
    const rows = await db.select().from(users);
    return rows
      .map(toManagedUser)
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  },
);

export const createUserFn = createServerFn({ method: "POST" })
  .validator(createUserSchema)
  .handler(async ({ data }): Promise<MutateResult> => {
    const actor = await requireMgr("users:create");
    // Creating an account with a role is a role assignment.
    const { assertPermission } = await import("~/auth/authorize.server");
    assertPermission(actor, "users:assignRole");
    try {
      await assertEmailFree(data.email);
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
    const { db } = await import("~/db/client");
    const { users } = await import("~/db/schema");
    const { hashPassword } = await import("~/auth/password.server");
    const passwordHash = await hashPassword(data.password);
    const [row] = await db
      .insert(users)
      .values({
        name: data.name,
        email: data.email,
        role: data.role,
        passwordHash,
        isActive: data.isActive,
      })
      .returning();
    return { ok: true, user: toManagedUser(row) };
  });

export const updateUserFn = createServerFn({ method: "POST" })
  .validator(updateUserSchema)
  .handler(async ({ data }): Promise<MutateResult> => {
    const actor = await requireMgr("users:update");
    const { db } = await import("~/db/client");
    const { users } = await import("~/db/schema");
    const { eq } = await import("drizzle-orm");

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.id, data.id))
      .limit(1);
    if (!existing[0]) return { ok: false, error: "Compte introuvable." };

    // Changing a user's role additionally requires the assignRole permission.
    if (data.role !== existing[0].role) {
      const { assertPermission } = await import("~/auth/authorize.server");
      assertPermission(actor, "users:assignRole");
    }

    try {
      assertNotSelfHarm(actor, data.id, {
        role: data.role,
        isActive: data.isActive,
      });
      await assertEmailFree(data.email, data.id);
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }

    const patch: {
      name: string;
      email: string;
      role: typeof data.role;
      isActive: boolean;
      passwordHash?: string;
    } = {
      name: data.name,
      email: data.email,
      role: data.role,
      isActive: data.isActive,
    };
    if (data.password) {
      const { hashPassword } = await import("~/auth/password.server");
      patch.passwordHash = await hashPassword(data.password);
    }

    const [row] = await db
      .update(users)
      .set(patch)
      .where(eq(users.id, data.id))
      .returning();
    await applyDeactivation(data.id, data.isActive);
    return { ok: true, user: toManagedUser(row) };
  });

export const setUserActiveFn = createServerFn({ method: "POST" })
  .validator(setUserActiveSchema)
  .handler(async ({ data }): Promise<MutateResult> => {
    const actor = await requireMgr("users:setActive");
    const { db } = await import("~/db/client");
    const { users } = await import("~/db/schema");
    const { eq } = await import("drizzle-orm");

    try {
      assertNotSelfHarm(actor, data.id, { isActive: data.isActive });
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }

    const [row] = await db
      .update(users)
      .set({ isActive: data.isActive })
      .where(eq(users.id, data.id))
      .returning();
    if (!row) return { ok: false, error: "Compte introuvable." };
    await applyDeactivation(data.id, data.isActive);
    return { ok: true, user: toManagedUser(row) };
  });
