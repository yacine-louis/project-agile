import * as v from "valibot";
import { createServerFn } from "@tanstack/react-start";
import { dashboardForRole, type PublicUser } from "./roles";

export const loginSchema = v.object({
  email: v.pipe(
    v.string(),
    v.trim(),
    v.toLowerCase(),
    v.nonEmpty("L'email est requis."),
    v.email("Adresse email invalide."),
  ),
  password: v.pipe(
    v.string(),
    v.nonEmpty("Le mot de passe est requis."),
  ),
});

export type LoginInput = v.InferOutput<typeof loginSchema>;
export type LoginResult =
  | { ok: true; user: PublicUser; redirectTo: string }
  | { ok: false; error: string };

const INVALID_CREDENTIALS = "Email ou mot de passe incorrect.";

/** Current user from the session cookie, or null when unauthenticated. */
export const getCurrentUser = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublicUser | null> => {
    const { getSessionUser } = await import("./session.server");
    return getSessionUser();
  },
);

export const loginFn = createServerFn({ method: "POST" })
  .validator(loginSchema)
  .handler(async ({ data }): Promise<LoginResult> => {
    const { db } = await import("~/db/client");
    const { users } = await import("~/db/schema");
    const { eq } = await import("drizzle-orm");
    const { verifyPassword, hashPassword } = await import(
      "./password.server"
    );
    const { createSession } = await import("./session.server");

    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, data.email))
      .limit(1);
    const user = rows[0];

    // Verify against a dummy hash when the email is unknown so the
    // response time does not reveal whether the account exists.
    const hash = user
      ? user.passwordHash
      : await hashPassword("dummy-password-for-timing");
    const valid = await verifyPassword(data.password, hash);
    if (!user || !valid) {
      return { ok: false, error: INVALID_CREDENTIALS };
    }
    if (!user.isActive) {
      return {
        ok: false,
        error: "Ce compte est désactivé. Contactez le responsable PFE.",
      };
    }

    await createSession(user.id);
    const publicUser: PublicUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      isActive: user.isActive,
    };
    return {
      ok: true,
      user: publicUser,
      redirectTo: dashboardForRole(user.role),
    };
  });

export const logoutFn = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ ok: true }> => {
    const { destroySession } = await import("./session.server");
    await destroySession();
    return { ok: true };
  },
);
