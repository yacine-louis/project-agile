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
          className="flex shrink-0 items-center gap-2 whitespace-nowrap font-semibold text-foreground"
        >
          <GraduationCap className="size-5 text-primary" aria-hidden />
          Gestion des PFE
        </Link>
        <div className="flex flex-wrap items-center justify-end gap-4">
          {hasPermission(user.role, "subjects:readCatalog") && (
            <Link
              to="/dashboard/catalogue"
              className="text-sm font-medium text-foreground hover:text-primary"
            >
              Catalogue des sujets
            </Link>
          )}
          {hasPermission(user.role, "subjects:updateOwn") && (
            <Link
              to="/dashboard/my-subjects"
              className="text-sm font-medium text-foreground hover:text-primary"
            >
              Mes propositions
            </Link>
          )}
          {hasPermission(user.role, "subjects:validate") && (
            <Link
              to="/dashboard/subject-proposals"
              className="text-sm font-medium text-foreground hover:text-primary"
            >
              Validation des sujets
            </Link>
          )}
          {hasPermission(user.role, "teams:create") && (
            <Link
              to="/dashboard/my-team"
              className="text-sm font-medium text-foreground hover:text-primary"
            >
              Mon équipe
            </Link>
          )}
          {hasPermission(user.role, "applications:readOwn") && (
            <Link
              to="/dashboard/applications"
              className="text-sm font-medium text-foreground hover:text-primary"
            >
              Mes candidatures
            </Link>
          )}
          {hasPermission(user.role, "applications:reviewOwnSubject") && (
            <Link
              to="/dashboard/application-reviews"
              className="text-sm font-medium text-foreground hover:text-primary"
            >
              Candidatures à mes sujets
            </Link>
          )}
          {hasPermission(user.role, "assignments:manage") && (
            <Link
              to="/dashboard/assignments"
              className="text-sm font-medium text-foreground hover:text-primary"
            >
              Candidatures et affectations
            </Link>
          )}
          {(hasPermission(user.role, "projects:readOwn") ||
            hasPermission(user.role, "projects:readSupervised") ||
            hasPermission(user.role, "projects:readAll")) && (
            <Link
              to="/dashboard/projects"
              className="text-sm font-medium text-foreground hover:text-primary"
            >
              Suivi des PFE
            </Link>
          )}
          {(hasPermission(user.role, "defenses:submitFinalOwn") ||
            hasPermission(user.role, "defenses:manage") ||
            hasPermission(user.role, "defenses:evaluate") ||
            hasPermission(user.role, "projects:readSupervised")) && (
            <Link
              to="/dashboard/graduations"
              className="text-sm font-medium text-foreground hover:text-primary"
            >
              Soutenances
            </Link>
          )}
          <Link
            to="/dashboard/profile"
            className="text-sm font-medium text-foreground hover:text-primary"
          >
            Mon profil
          </Link>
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
