import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ArrowRight,
  ClipboardList,
  FilePlus2,
  FolderKanban,
  GraduationCap,
} from "lucide-react";
import { requireUser } from "~/auth/requireUser";
import { APPLICATION_STATUS_LABELS } from "~/applications/application.constants";
import {
  APPLICATION_STATUS_CLASSES,
  DashboardStat,
  GRADUATION_STATUS_CLASSES,
  ProgressBar,
  SUBJECT_STATUS_CLASSES,
  formatDashboardDate,
  formatDashboardDateTime,
} from "~/components/DashboardWidgets";
import { getSupervisorDashboardFn } from "~/dashboard/dashboard.functions";
import { GRADUATION_STATUS_LABELS } from "~/graduations/graduation.constants";
import {
  PROGRESS_STATE_LABELS,
  type ProgressState,
} from "~/projects/project.constants";
import { SUBJECT_STATUS_LABELS } from "~/subjects/subject.constants";

export const Route = createFileRoute("/dashboard/supervisor")({
  loader: async ({ location }) => {
    const user = await requireUser(location.href, "supervisor");
    const dashboard = await getSupervisorDashboardFn();
    return { user, dashboard };
  },
  head: () => ({
    meta: [{ title: "Tableau de bord encadrant — Gestion des PFE" }],
  }),
  component: Page,
});

const PROGRESS_STATE_CLASSES: Record<ProgressState, string> = {
  not_started: "bg-muted text-muted-foreground",
  in_progress: "bg-primary/10 text-primary",
  completed: "bg-emerald-500/10 text-emerald-700",
  at_risk: "bg-destructive/10 text-destructive",
};

function Page() {
  const { user, dashboard } = Route.useLoaderData();
  const {
    subjects,
    subjectStats,
    applications,
    pendingApplicationCount,
    projects,
    projectStats,
    defenses,
    defenseStats,
  } = dashboard;

  return (
    <div>
      <div>
        <h1 className="text-2xl font-semibold text-foreground">
          Tableau de bord encadrant
        </h1>
        <p className="mt-2 text-muted-foreground">
          Bonjour {user.name}. Suivez vos PFE encadrés, vos sujets et les
          soutenances dont vous êtes responsable ou membre du jury.
        </p>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <DashboardStat
          label="PFE encadrés"
          value={projectStats.total}
          hint={`Avancement moyen : ${projectStats.averageProgressPercent} %`}
          icon={<FolderKanban className="size-4" aria-hidden />}
        />
        <DashboardStat
          label="Jalons en retard"
          value={projectStats.overdueMilestones}
          hint={`${projectStats.atRisk} projet(s) à risque · ${projectStats.completed} terminé(s)`}
          icon={<ClipboardList className="size-4" aria-hidden />}
        />
        <DashboardStat
          label="Mes sujets"
          value={subjectStats.total}
          hint={`${subjectStats.pending} en attente · ${pendingApplicationCount} candidature(s) à traiter`}
          icon={<FilePlus2 className="size-4" aria-hidden />}
        />
        <DashboardStat
          label="Soutenances"
          value={defenseStats.total}
          hint={`${defenseStats.scheduled} planifiée(s) · ${defenseStats.published} publiée(s)`}
          icon={<GraduationCap className="size-4" aria-hidden />}
        />
      </div>

      <section className="mt-6 rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-semibold text-foreground">PFE encadrés</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Avancement, échéances et retours en attente sur vos projets.
            </p>
          </div>
          <Link
            to="/dashboard/projects"
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            Tous les PFE encadrés
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>

        {projects.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            Aucun PFE ne vous est encore affecté.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {projects.map((project) => (
              <article
                key={project.id}
                className="rounded-lg border border-border p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-medium text-foreground">
                      {project.subjectTitle}
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {project.teamName} ·{" "}
                      {project.members.map((member) => member.name).join(", ")}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                      PROGRESS_STATE_CLASSES[project.state]
                    }`}
                  >
                    {PROGRESS_STATE_LABELS[project.state]}
                  </span>
                </div>

                <div className="mt-3">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>
                      {project.completedMilestoneCount} /{" "}
                      {project.milestoneCount} jalon(s)
                    </span>
                    <span>{project.progressPercent} %</span>
                  </div>
                  <ProgressBar percent={project.progressPercent} />
                </div>

                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>
                    Prochaine échéance :{" "}
                    {formatDashboardDate(project.nextDeadline)}
                  </span>
                  <span>{project.overdueMilestoneCount} en retard</span>
                  <span>
                    {project.pendingReviewCount} livrable(s) à valider
                  </span>
                  <span>{project.pendingMeetingCount} rendez-vous</span>
                  <span>
                    {project.unaddressedCommentCount} commentaire(s) à traiter
                  </span>
                </div>

                <Link
                  to="/dashboard/projects/$projectId"
                  params={{ projectId: project.id }}
                  className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                >
                  Ouvrir le suivi
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-foreground">
              Mes propositions de sujets
            </h2>
            <Link
              to="/dashboard/my-subjects"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              Gérer
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
          {subjects.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Vous n'avez encore proposé aucun sujet.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {subjects.slice(0, 5).map((subject) => (
                <li
                  key={subject.id}
                  className="rounded-lg border border-border p-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="font-medium text-foreground">
                      {subject.title}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                          SUBJECT_STATUS_CLASSES[subject.status]
                        }`}
                      >
                        {SUBJECT_STATUS_LABELS[subject.status]}
                      </span>
                      {subject.published && (
                        <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700">
                          Publié
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {subject.domain} · {subject.availablePlaces} place(s)
                    disponible(s)
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-foreground">
              Candidatures à mes sujets
            </h2>
            <Link
              to="/dashboard/application-reviews"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              Examiner
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
          {applications.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Aucune candidature reçue pour vos sujets.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {applications.slice(0, 5).map((application) => (
                <li
                  key={application.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm"
                >
                  <div>
                    <p className="font-medium text-foreground">
                      {application.subjectTitle}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Équipe {application.teamName} ·{" "}
                      {formatDashboardDate(application.createdAt)}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                      APPLICATION_STATUS_CLASSES[application.status]
                    }`}
                  >
                    {APPLICATION_STATUS_LABELS[application.status]}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="mt-6 rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold text-foreground">
            Soutenances encadrées ou jurys
          </h2>
          <Link
            to="/dashboard/graduations"
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            Voir les soutenances
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        {defenses.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Aucune soutenance associée à vos PFE pour le moment.
          </p>
        ) : (
          <ul className="mt-3 grid gap-2.5 lg:grid-cols-2">
            {defenses.map((defense) => (
              <li
                key={defense.id}
                className="rounded-lg border border-border p-3 text-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-foreground">
                      {defense.subjectTitle}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Équipe {defense.teamName}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                      GRADUATION_STATUS_CLASSES[defense.status]
                    }`}
                  >
                    {GRADUATION_STATUS_LABELS[defense.status]}
                  </span>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Soutenance : {formatDashboardDateTime(defense.scheduledAt)}
                  {defense.room ? ` · Salle ${defense.room}` : ""}
                </p>
                <Link
                  to="/dashboard/graduations/$graduationId"
                  params={{ graduationId: defense.id }}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  Ouvrir la soutenance
                  <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          to="/dashboard/my-subjects"
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
        >
          <FilePlus2 className="size-4 text-primary" aria-hidden />
          Mes propositions de sujets
        </Link>
        <Link
          to="/dashboard/application-reviews"
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
        >
          <ClipboardList className="size-4 text-primary" aria-hidden />
          Candidatures à mes sujets
        </Link>
        <Link
          to="/dashboard/projects"
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
        >
          <FolderKanban className="size-4 text-primary" aria-hidden />
          PFE encadrés
        </Link>
        <Link
          to="/dashboard/graduations"
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
        >
          <GraduationCap className="size-4 text-primary" aria-hidden />
          Soutenances
        </Link>
      </div>
    </div>
  );
}
