import { Outlet, createFileRoute } from "@tanstack/react-router";
import { AppHeader } from "~/components/AppHeader";
import { requireUser } from "~/auth/requireUser";

export const Route = createFileRoute("/dashboard")({
  loader: async ({ location }) => requireUser(location.href),
  component: DashboardLayout,
});

function DashboardLayout() {
  const user = Route.useLoaderData();
  return (
    <div className="min-h-screen bg-background">
      <AppHeader user={user} />
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
