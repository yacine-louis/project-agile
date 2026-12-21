import { Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { hasPermission } from "~/auth/permissions";
import { ROLE_LABELS, type PublicUser } from "~/auth/roles";
import { LogoutButton } from "./LogoutButton";

export function AppHeader({ user }: { user: PublicUser }) {
  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link
          to="/dashboard"
          className="flex items-center gap-2 font-semibold text-foreground"
        >
          <GraduationCap className="size-5 text-primary" aria-hidden />
          Gestion des PFE
        </Link>
        <div className="flex items-center gap-4">
          <Link
            to="/dashboard/profile"
            className="text-sm font-medium text-foreground hover:text-primary"
          >
            Mon profil
          </Link>
          {hasPermission(user.role, "teams:readOwn") && (
            <Link
              to="/dashboard/team"
              className="text-sm font-medium text-foreground hover:text-primary"
            >
              Mon équipe
            </Link>
          )}
          {hasPermission(user.role, "users:read") && (
            <Link
              to="/dashboard/users"
              className="text-sm font-medium text-foreground hover:text-primary"
            >
              Comptes utilisateurs
            </Link>
          )}
          {hasPermission(user.role, "accessControl:read") && (
            <Link
              to="/dashboard/access-control"
              className="text-sm font-medium text-foreground hover:text-primary"
            >
              Rôles et permissions
            </Link>
          )}
          <div className="text-right text-sm leading-tight">
            <p className="font-medium text-foreground">{user.name}</p>
            <p className="text-muted-foreground">
              {ROLE_LABELS[user.role]} · {user.email}
            </p>
          </div>
          <LogoutButton />
        </div>
      </div>
    </header>
  );
}
