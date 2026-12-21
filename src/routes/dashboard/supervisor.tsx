import { createFileRoute } from "@tanstack/react-router";
import { requireUser } from "~/auth/requireUser";
import { RoleHome } from "~/components/RoleHome";

export const Route = createFileRoute("/dashboard/supervisor")({
  loader: async ({ location }) => requireUser(location.href, "supervisor"),
  head: () => ({ meta: [{ title: "Tableau de bord encadrant — Gestion des PFE" }] }),
  component: Page,
});

function Page() {
  const user = Route.useLoaderData();
  return (
    <RoleHome
      title="Tableau de bord encadrant"
      description="Retrouvez ici le suivi des projets dont vous êtes encadrant."
      user={user}
    />
  );
}
