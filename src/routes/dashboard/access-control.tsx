import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Minus } from "lucide-react";
import { getAccessControlMatrixFn } from "~/auth/accessControl.functions";
import type { Permission } from "~/auth/permissions";
import { requirePermissionRoute } from "~/auth/requireUser";
import { ROLE_LABELS } from "~/auth/roles";

export const Route = createFileRoute("/dashboard/access-control")({
  loader: async ({ location }) => {
    // Route guard (UX) + server function re-check (enforcement).
    await requirePermissionRoute(location.href, "accessControl:read");
    const matrix = await getAccessControlMatrixFn();
    return { matrix };
  },
  head: () => ({
    meta: [{ title: "Rôles et permissions — Gestion des PFE" }],
  }),
  component: AccessControlPage,
});

function AccessControlPage() {
  const { matrix } = Route.useLoaderData();

  // Group permissions by module, preserving catalog order.
  const groups: {
    module: string;
    items: { id: Permission; module: string; label: string }[];
  }[] = [];
  for (const permission of matrix.permissions) {
    const group = groups.find((g) => g.module === permission.module);
    if (group) group.items.push(permission);
    else groups.push({ module: permission.module, items: [permission] });
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold text-foreground">
        Rôles et permissions
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Matrice des autorisations par rôle, appliquée côté serveur.
        L&apos;attribution des rôles se fait depuis la page{" "}
        <Link
          to="/dashboard/users"
          className="font-medium text-primary hover:underline"
        >
          Comptes utilisateurs
        </Link>
        .
      </p>

      <div className="mt-6 space-y-6">
        {groups.map((group) => (
          <section
            key={group.module}
            className="overflow-x-auto rounded-xl border border-border bg-card shadow-sm"
          >
            <h2 className="border-b border-border bg-muted/50 px-4 py-3 text-sm font-semibold text-foreground">
              {group.module}
            </h2>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Permission</th>
                  {matrix.roles.map((role) => (
                    <th
                      key={role}
                      className="px-4 py-2 text-center font-medium"
                    >
                      {ROLE_LABELS[role]}
                      <span className="block text-xs font-normal">
                        {matrix.rolePermissions[role].length} permissions
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {group.items.map((permission) => (
                  <tr
                    key={permission.id}
                    className="border-b border-border last:border-0"
                  >
                    <td className="px-4 py-2.5">
                      <span className="text-foreground">{permission.label}</span>
                      <span className="block font-mono text-xs text-muted-foreground">
                        {permission.id}
                      </span>
                    </td>
                    {matrix.roles.map((role) => (
                      <td key={role} className="px-4 py-2.5 text-center">
                        {matrix.rolePermissions[role].includes(permission.id) ? (
                          <Check
                            className="mx-auto size-4 text-primary"
                            aria-label="Autorisé"
                          />
                        ) : (
                          <Minus
                            className="mx-auto size-4 text-muted-foreground"
                            aria-label="Refusé"
                          />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </div>
  );
}
