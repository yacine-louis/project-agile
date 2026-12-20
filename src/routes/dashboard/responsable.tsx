import { createFileRoute } from "@tanstack/react-router";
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
    <RoleHome
      title="Tableau de bord responsable PFE"
      description="Retrouvez ici la vue d'ensemble des projets de fin d'études."
      user={user}
    />
  );
}
