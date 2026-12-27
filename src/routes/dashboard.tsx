import { Outlet, createFileRoute } from "@tanstack/react-router";
import { AppHeader } from "~/components/AppHeader";
import { requireUser } from "~/auth/requireUser";
import { getUnreadNotificationCountFn } from "~/notifications/notifications.functions";

export const Route = createFileRoute("/dashboard")({
  loader: async ({ location }) => {
    const user = await requireUser(location.href);
    const unreadCount = await getUnreadNotificationCountFn();
    return { user, unreadCount };
  },
  component: DashboardLayout,
});

function DashboardLayout() {
  const { user, unreadCount } = Route.useLoaderData();
  return (
    <div className="min-h-screen bg-background">
      <AppHeader user={user} unreadCount={unreadCount} />
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
