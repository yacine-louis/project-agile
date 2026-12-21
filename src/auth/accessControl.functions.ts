import { createServerFn } from "@tanstack/react-start";
import {
  PERMISSIONS,
  ROLE_PERMISSIONS,
  type Permission,
} from "./permissions";
import { ROLES, type Role } from "./roles";

export interface AccessControlMatrix {
  /** Permission catalog, grouped in declaration order by module. */
  permissions: readonly { id: Permission; module: string; label: string }[];
  rolePermissions: Record<Role, readonly Permission[]>;
  roles: readonly Role[];
}

/**
 * Role × permission matrix for the PFE manager's access-control page.
 * Re-checked server-side (`accessControl:read`) — students/teachers/
 * supervisors calling this directly get a 403, not just a hidden page.
 */
export const getAccessControlMatrixFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<AccessControlMatrix> => {
    const { requirePermission } = await import("./authorize.server");
    await requirePermission("accessControl:read");
    return {
      permissions: PERMISSIONS,
      rolePermissions: ROLE_PERMISSIONS,
      roles: ROLES,
    };
  },
);
