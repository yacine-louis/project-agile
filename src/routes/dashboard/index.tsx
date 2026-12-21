import { createFileRoute, redirect } from "@tanstack/react-router";
import { requireUser } from "~/auth/requireUser";
import { dashboardForRole } from "~/auth/roles";

export const Route = createFileRoute("/dashboard/")({
  loader: async ({ location }) => {
    const user = await requireUser(location.href);
    throw redirect({ to: dashboardForRole(user.role) });
  },
});
