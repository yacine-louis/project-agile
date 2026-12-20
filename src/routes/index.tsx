import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: Home,
  loader: async () => "data",
});

function Home() {
  const state = Route.useLoaderData();
  return <p>{state}</p>;
}
