import { redirect } from "@tanstack/react-router";
import { getCurrentUser } from "./auth.functions";
import { dashboardForRole, type PublicUser, type Role } from "./roles";

/**
 * Route-loader guard: resolves the session user or redirects to /login.
 * When `requiredRole` is set, users with another role are redirected to
 * their own dashboard.
 */
export async function requireUser(
  currentPath: string,
  requiredRole?: Role,
): Promise<PublicUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw redirect({
      to: "/login",
      search: { redirect: currentPath },
    });
  }
  if (requiredRole && user.role !== requiredRole) {
    throw redirect({ to: dashboardForRole(user.role) });
  }
  return user;
}
