import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, FolderKanban } from "lucide-react";
import { requireAnyPermissionRoute } from "~/auth/requireUser";
import {
  PROGRESS_STATE_LABELS,
  type ProgressState,
  type ProjectSummaryDTO,
} from "~/projects/project.constants";
import { listProjectsFn } from "~/projects/projects.functions";

export const Route = createFileRoute("/dashboard/projects/")({
  loader: async ({ location }) => {
    await requireAnyPermissionRoute(location.href, [
      "projects:readOwn",
      "projects:readSupervised",
      "projects:readAll",
    ]);
    return listProjectsFn();
  },
  head: () => ({
    meta: [{ title: "Suivi des PFE — Gestion des PFE" }],
  }),
  component: ProjectsPage,
});

const STATE_CLASSES: Record<ProgressState, string> = {
  not_started: "bg-muted text-muted-foreground",
  in_progress: "bg-primary/10 text-primary",
  completed: "bg-emerald-500/10 text-emerald-700",
  at_risk: "bg-destructive/10 text-destructive",
};

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function ProjectCard({ project }: { project: ProjectSummaryDTO }) {
  return (
    <article className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">
            {project.subjectTitle}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {project.teamName} · {project.members.map((m) => m.name).join(", ")}
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-medium ${STATE_CLASSES[project.state]}`}
        >
          {PROGRESS_STATE_LABELS[project.state]}
        </span>
      </div>

      <p className="mt-3 text-sm text-muted-foreground">
        Encadrant :{" "}
        <span className="text-foreground">
          {project.supervisorName ?? "Non affecté"}
        </span>
      </p>

      <div className="mt-4">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Avancement : {project.completedMilestoneCount} /{" "}
            {project.milestoneCount} jalons
          </span>
          <span>{project.progressPercent} %</span>
        </div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${project.progressPercent}%` }}
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Prochaine échéance : {formatDate(project.nextDeadline)}
          {project.overdueMilestoneCount > 0 &&
            ` · ${project.overdueMilestoneCount} en retard`}
        </span>
        <span>
          {project.pendingReviewCount} retour(s) en attente ·{" "}
          {project.pendingMeetingCount} rendez-vous en attente ·{" "}
          {project.unaddressedCommentCount} commentaire(s) à traiter
        </span>
      </div>

      <Link
        to="/dashboard/projects/$projectId"
        params={{ projectId: project.id }}
        className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
      >
        Ouvrir le suivi du PFE
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </article>
  );
}

function ProjectsPage() {
  const projects = Route.useLoaderData();
  return (
    <div>
      <h1 className="text-2xl font-semibold text-foreground">
        Suivi et encadrement des PFE
      </h1>
      <p className="mt-2 text-muted-foreground">
        Jalons, échéances, versions de livrables, rendez-vous et retours de
        l'encadrant.
      </p>

      {projects.length === 0 ? (
        <section className="mt-6 rounded-xl border border-border bg-card p-8 text-center shadow-sm">
          <FolderKanban
            className="mx-auto size-8 text-muted-foreground"
            aria-hidden
          />
          <p className="mt-3 text-sm text-muted-foreground">
            Aucun projet de fin d'études n'est encore accessible pour votre
            compte.
          </p>
        </section>
      ) : (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          {projects.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      )}
    </div>
  );
}
