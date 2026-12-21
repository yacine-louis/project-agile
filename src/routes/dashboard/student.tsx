import { createFileRoute } from "@tanstack/react-router";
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
    <RoleHome
      title="Tableau de bord étudiant"
      description="Retrouvez ici vos projets de fin d'études."
      user={user}
    />
  );
}
