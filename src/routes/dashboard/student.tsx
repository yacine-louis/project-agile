import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ClipboardList,
  FolderKanban,
  GraduationCap,
  Library,
  Users,
} from "lucide-react";
import { requireUser } from "~/auth/requireUser";
import { RoleHome } from "~/components/RoleHome";

export const Route = createFileRoute("/dashboard/student")({
  loader: async ({ location }) => requireUser(location.href, "student"),
  head: () => ({ meta: [{ title: "Tableau de bord étudiant — Gestion des PFE" }] }),
  component: Page,
});

function Page() {
  const user = Route.useLoaderData();
  return (
    <div>
      <RoleHome
        title="Tableau de bord étudiant"
        description="Parcourez le catalogue des sujets de PFE publiés pour trouver votre projet."
        user={user}
      />
      <Link
        to="/dashboard/catalogue"
        className="mt-6 inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
      >
        <Library className="size-4 text-primary" aria-hidden />
        Catalogue des sujets de PFE
      </Link>
      <Link
        to="/dashboard/my-team"
        className="ml-3 mt-6 inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
      >
        <Users className="size-4 text-primary" aria-hidden />
        Mon équipe
      </Link>
      <Link
        to="/dashboard/applications"
        className="ml-3 mt-6 inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
      >
        <ClipboardList className="size-4 text-primary" aria-hidden />
        Mes candidatures
      </Link>
      <Link
        to="/dashboard/projects"
        className="ml-3 mt-6 inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
      >
        <FolderKanban className="size-4 text-primary" aria-hidden />
        Suivi de mon PFE
      </Link>
      <Link
        to="/dashboard/graduations"
        className="ml-3 mt-6 inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
      >
        <GraduationCap className="size-4 text-primary" aria-hidden />
        Ma soutenance
      </Link>
    </div>
  );
}
