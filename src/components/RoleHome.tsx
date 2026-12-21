import { Check } from "lucide-react";
import { PERMISSION_LABELS, permissionsForRole } from "~/auth/permissions";
import { ROLE_LABELS, type PublicUser } from "~/auth/roles";

export function RoleHome({
  title,
  description,
  user,
}: {
  title: string;
  description: string;
  user: PublicUser;
}) {
  const permissions = permissionsForRole(user.role);
  return (
    <div>
      <h1 className="text-2xl font-semibold text-foreground">{title}</h1>
      <p className="mt-2 text-muted-foreground">
        Bienvenue, {user.name}. {description}
      </p>

      <section className="mt-6 rounded-xl border border-border bg-card p-6 shadow-sm">
        <h2 className="font-medium text-foreground">
          Vos autorisations ({ROLE_LABELS[user.role]})
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Fonctionnalités liées à votre rôle. Toute autre opération est
          refusée par le serveur.
        </p>
        <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          {permissions.map((permission) => (
            <li key={permission} className="flex items-start gap-2">
              <Check
                className="mt-0.5 size-4 shrink-0 text-primary"
                aria-hidden
              />
              <span className="text-foreground">
                {PERMISSION_LABELS[permission]}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
