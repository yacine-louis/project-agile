import { createFileRoute } from "@tanstack/react-router";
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
    <RoleHome
      title="Tableau de bord enseignant"
      description="Retrouvez ici les sujets et projets que vous encadrez."
      user={user}
    />
  );
}
