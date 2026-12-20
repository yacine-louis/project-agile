import { createFileRoute, redirect } from "@tanstack/react-router";
import { getCurrentUser } from "~/auth/auth.functions";
import { dashboardForRole } from "~/auth/roles";

export const Route = createFileRoute("/")({
  loader: async () => {
    const user = await getCurrentUser();
    if (user) throw redirect({ to: dashboardForRole(user.role) });
    throw redirect({ to: "/login", search: { redirect: undefined } });
  },
});
