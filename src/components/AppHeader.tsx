import { Link } from "@tanstack/react-router";
import { GraduationCap } from "lucide-react";
import { hasPermission } from "~/auth/permissions";
import { ROLE_LABELS, type PublicUser } from "~/auth/roles";
import { LogoutButton } from "./LogoutButton";

interface NavItem {
  to: string;
  label: string;
  visible: boolean;
}

const navLinkClass =
  "rounded-md px-2.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground";
const navLinkActiveProps = {
  className:
    "rounded-md bg-primary/10 px-2.5 py-1.5 text-sm font-medium text-primary",
};

export function AppHeader({ user }: { user: PublicUser }) {
  const navItems: NavItem[] = [
    { to: "/dashboard", label: "Tableau de bord", visible: true },
    {
      to: "/dashboard/catalogue",
      label: "Catalogue",
      visible: hasPermission(user.role, "subjects:readCatalog"),
    },
    {
      to: "/dashboard/my-subjects",
      label: "Mes propositions",
      visible: hasPermission(user.role, "subjects:updateOwn"),
    },
    {
      to: "/dashboard/subject-proposals",
      label: "Validation des sujets",
      visible: hasPermission(user.role, "subjects:validate"),
    },
    {
      to: "/dashboard/my-team",
      label: "Mon équipe",
      visible: hasPermission(user.role, "teams:create"),
    },
    {
      to: "/dashboard/applications",
      label: "Mes candidatures",
      visible: hasPermission(user.role, "applications:readOwn"),
    },
    {
      to: "/dashboard/application-reviews",
      label: "Candidatures reçues",
      visible: hasPermission(user.role, "applications:reviewOwnSubject"),
    },
    {
      to: "/dashboard/assignments",
      label: "Affectations",
      visible: hasPermission(user.role, "assignments:manage"),
    },
    {
      to: "/dashboard/projects",
      label: "Suivi des PFE",
      visible:
        hasPermission(user.role, "projects:readOwn") ||
        hasPermission(user.role, "projects:readSupervised") ||
        hasPermission(user.role, "projects:readAll"),
    },
    {
      to: "/dashboard/graduations",
      label: "Soutenances",
      visible:
        hasPermission(user.role, "defenses:submitFinalOwn") ||
        hasPermission(user.role, "defenses:manage") ||
        hasPermission(user.role, "defenses:evaluate") ||
        hasPermission(user.role, "projects:readSupervised"),
    },
    { to: "/dashboard/profile", label: "Mon profil", visible: true },
    {
      to: "/dashboard/users",
      label: "Utilisateurs",
      visible: hasPermission(user.role, "users:read"),
    },
    {
      to: "/dashboard/access-control",
      label: "Rôles & permissions",
      visible: hasPermission(user.role, "accessControl:read"),
    },
  ];

  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto max-w-6xl px-4">
        <div className="flex items-center justify-between gap-4 border-b border-border/60 py-3">
          <Link
            to="/dashboard"
            className="flex shrink-0 items-center gap-2 whitespace-nowrap font-semibold text-foreground"
          >
            <GraduationCap className="size-5 text-primary" aria-hidden />
            <span>Gestion des PFE</span>
          </Link>
          <div className="flex items-center gap-3">
            <div className="hidden text-right text-sm leading-tight sm:block">
              <p className="font-medium text-foreground">{user.name}</p>
              <p className="text-muted-foreground">
                {ROLE_LABELS[user.role]}
                <span className="hidden md:inline"> · {user.email}</span>
              </p>
            </div>
            <LogoutButton />
          </div>
        </div>

        <nav
          aria-label="Navigation principale"
          className="flex items-center gap-1 overflow-x-auto py-2"
        >
          {navItems
            .filter((item) => item.visible)
            .map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={navLinkClass}
                activeProps={navLinkActiveProps}
                activeOptions={{ exact: item.to === "/dashboard" }}
              >
                {item.label}
              </Link>
            ))}
        </nav>
      </div>
    </header>
  );
}
