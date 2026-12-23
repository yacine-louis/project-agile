import { redirect } from "@tanstack/react-router";
import { getCurrentUser } from "./auth.functions";
import { hasPermission, type Permission } from "./permissions";
import { dashboardForRole, type PublicUser, type Role } from "./roles";

/**
 * Route-loader guard: resolves the session user or redirects to /login.
 * When `requiredRole` is set (single role or list), users with another
 * role are redirected to their own dashboard.
 *
 * This is a UX guard only — server functions must still enforce the
 * permission themselves (see `~/auth/authorize.server`).
 */
export async function requireUser(
  currentPath: string,
  requiredRole?: Role | readonly Role[],
): Promise<PublicUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw redirect({
      to: "/login",
      search: { redirect: currentPath },
    });
  }
  if (requiredRole) {
    const allowed = Array.isArray(requiredRole)
      ? requiredRole
      : [requiredRole];
    if (!allowed.includes(user.role)) {
      throw redirect({ to: dashboardForRole(user.role) });
    }
  }
  return user;
}

/**
 * Same as `requireUser`, but gates on a permission (e.g. `users:read`)
 * instead of an exact role. Users lacking it are redirected to their
 * own dashboard.
 */
export async function requirePermissionRoute(
  currentPath: string,
  permission: Permission,
): Promise<PublicUser> {
  const user = await requireUser(currentPath);
  if (!hasPermission(user.role, permission)) {
    throw redirect({ to: dashboardForRole(user.role) });
  }
  return user;
}

/**
 * Same as `requirePermissionRoute`, but allows any of the listed permissions
 * (e.g. Module 4 project pages open to students, supervisors and managers).
 */
export async function requireAnyPermissionRoute(
  currentPath: string,
  permissions: readonly Permission[],
): Promise<PublicUser> {
  const user = await requireUser(currentPath);
  if (!permissions.some((permission) => hasPermission(user.role, permission))) {
    throw redirect({ to: dashboardForRole(user.role) });
  }
  return user;
}
