import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ClipboardCheck,
  ClipboardList,
  FolderKanban,
  GraduationCap,
  ShieldCheck,
  Users,
} from "lucide-react";
import { requireUser } from "~/auth/requireUser";
import { RoleHome } from "~/components/RoleHome";

export const Route = createFileRoute("/dashboard/responsable")({
  loader: async ({ location }) => requireUser(location.href, "responsable"),
  head: () => ({ meta: [{ title: "Tableau de bord responsable PFE — Gestion des PFE" }] }),
  component: Page,
});

function Page() {
  const user = Route.useLoaderData();
  return (
    <div>
      <RoleHome
        title="Tableau de bord responsable PFE"
        description="Retrouvez ici la vue d'ensemble des projets de fin d'études."
        user={user}
      />
      <Link
        to="/dashboard/users"
        className="mt-6 inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
      >
        <Users className="size-4 text-primary" aria-hidden />
        Gérer les comptes utilisateurs
      </Link>
      <Link
        to="/dashboard/access-control"
        className="ml-3 mt-6 inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
      >
        <ShieldCheck className="size-4 text-primary" aria-hidden />
        Rôles et permissions
      </Link>
      <Link
        to="/dashboard/subject-proposals"
        className="ml-3 mt-6 inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
      >
        <ClipboardCheck className="size-4 text-primary" aria-hidden />
        Validation des propositions de sujets
      </Link>
      <Link
        to="/dashboard/assignments"
        className="ml-3 mt-6 inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
      >
        <ClipboardList className="size-4 text-primary" aria-hidden />
        Candidatures et affectations
      </Link>
      <Link
        to="/dashboard/projects"
        className="ml-3 mt-6 inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
      >
        <FolderKanban className="size-4 text-primary" aria-hidden />
        Suivi et encadrement des PFE
      </Link>
      <Link
        to="/dashboard/graduations"
        className="ml-3 mt-6 inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
      >
        <GraduationCap className="size-4 text-primary" aria-hidden />
        Gestion des soutenances
      </Link>
    </div>
  );
}
