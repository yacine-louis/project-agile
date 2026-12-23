import { Link, createFileRoute } from "@tanstack/react-router";
import { ClipboardList, FilePlus2, GraduationCap } from "lucide-react";
import { requireUser } from "~/auth/requireUser";
import { RoleHome } from "~/components/RoleHome";

export const Route = createFileRoute("/dashboard/teacher")({
  loader: async ({ location }) => requireUser(location.href, "teacher"),
  head: () => ({ meta: [{ title: "Tableau de bord enseignant — Gestion des PFE" }] }),
  component: Page,
});

function Page() {
  const user = Route.useLoaderData();
  return (
    <div>
      <RoleHome
        title="Tableau de bord enseignant"
        description="Proposez des sujets de PFE et suivez leur validation."
        user={user}
      />
      <Link
        to="/dashboard/my-subjects"
        className="mt-6 inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
      >
        <FilePlus2 className="size-4 text-primary" aria-hidden />
        Mes propositions de sujets
      </Link>
      <Link
        to="/dashboard/application-reviews"
        className="ml-3 mt-6 inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
      >
        <ClipboardList className="size-4 text-primary" aria-hidden />
        Candidatures à mes sujets
      </Link>
      <Link
        to="/dashboard/graduations"
        className="ml-3 mt-6 inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
      >
        <GraduationCap className="size-4 text-primary" aria-hidden />
        Jurys de soutenance
      </Link>
    </div>
  );
}
