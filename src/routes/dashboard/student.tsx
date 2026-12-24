import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ArrowRight,
  ClipboardList,
  FolderKanban,
  GraduationCap,
  Library,
  Users,
} from "lucide-react";
import { requireUser } from "~/auth/requireUser";
import { ASSIGNMENT_STATUS_LABELS } from "~/assignments/assignment.constants";
import {
  APPLICATION_STATUS_LABELS,
  type ApplicationStatus,
} from "~/applications/application.constants";
import {
  DashboardStat,
  ProgressBar,
  formatDashboardDate,
  formatDashboardDateTime,
} from "~/components/DashboardWidgets";
import { getStudentDashboardFn } from "~/dashboard/dashboard.functions";
import {
  GRADUATION_RESULT_LABELS,
  GRADUATION_STATUS_LABELS,
} from "~/graduations/graduation.constants";
import {
  PROGRESS_STATE_LABELS,
  type ProgressState,
} from "~/projects/project.constants";
import { TEAM_MEMBER_ROLE_LABELS } from "~/teams/team.constants";

export const Route = createFileRoute("/dashboard/student")({
  loader: async ({ location }) => {
    const user = await requireUser(location.href, "student");
    const dashboard = await getStudentDashboardFn();
    return { user, dashboard };
  },
  head: () => ({
    meta: [{ title: "Tableau de bord étudiant — Gestion des PFE" }],
  }),
  component: Page,
});

const APPLICATION_STATUS_CLASSES: Record<ApplicationStatus, string> = {
  pending: "bg-primary/10 text-primary",
  accepted: "bg-emerald-500/10 text-emerald-700",
  rejected: "bg-destructive/10 text-destructive",
};

const PROGRESS_STATE_CLASSES: Record<ProgressState, string> = {
  not_started: "bg-muted text-muted-foreground",
  in_progress: "bg-primary/10 text-primary",
  completed: "bg-emerald-500/10 text-emerald-700",
  at_risk: "bg-destructive/10 text-destructive",
};

function Page() {
  const { user, dashboard } = Route.useLoaderData();
  const {
    team,
    pendingInvitationCount,
    assignment,
    project,
    applications,
    graduation,
  } = dashboard;

  return (
    <div>
      <div>
        <h1 className="text-2xl font-semibold text-foreground">
          Tableau de bord étudiant
        </h1>
        <p className="mt-2 text-muted-foreground">
          Bonjour {user.name}. Retrouvez ici votre équipe, votre PFE et son
          avancement.
        </p>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <DashboardStat
          label="Mon équipe"
          value={team ? team.name : "Aucune"}
          hint={
            team
              ? `${team.memberCount}/${team.maxMembers} membre(s)`
              : "Créez votre binôme pour candidater"
          }
          icon={<Users className="size-4" aria-hidden />}
        />
        <DashboardStat
          label="Mon PFE"
          value={assignment ? assignment.subjectTitle : "Non affecté"}
          hint={
            assignment
              ? `${ASSIGNMENT_STATUS_LABELS[assignment.status]}${
                  assignment.supervisorName
                    ? ` · Encadrant : ${assignment.supervisorName}`
                    : " · Encadrant à affecter"
                }`
              : `${applications.length} candidature(s) déposée(s)`
          }
          icon={<FolderKanban className="size-4" aria-hidden />}
        />
        <DashboardStat
          label="Avancement"
          value={project ? `${project.progressPercent} %` : "—"}
          hint={
            project
              ? `${project.completedMilestoneCount}/${project.milestoneCount} jalon(s) terminé(s)`
              : "Aucun projet affecté pour le moment"
          }
          icon={<ClipboardList className="size-4" aria-hidden />}
        />
        <DashboardStat
          label="Soutenance"
          value={
            graduation
              ? GRADUATION_STATUS_LABELS[graduation.status]
              : "Non planifiée"
          }
          hint={
            graduation?.scheduledAt
              ? formatDashboardDateTime(graduation.scheduledAt)
              : "Déposez votre dossier final au moment venu"
          }
          icon={<GraduationCap className="size-4" aria-hidden />}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-border bg-card p-5 shadow-sm lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold text-foreground">
                Mon projet de fin d'études
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Informations de l'affectation et progression du PFE.
              </p>
            </div>
            <Link
              to="/dashboard/projects"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
            >
              Suivi de mon PFE
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>

          {!team ? (
            <div className="mt-4 rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
              Vous n'appartenez encore à aucune équipe.{" "}
              <Link
                to="/dashboard/my-team"
                className="font-medium text-primary hover:underline"
              >
                Créer mon équipe
              </Link>
            </div>
          ) : !assignment ? (
            <div className="mt-4 rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
              Votre équipe « {team.name} » n'est pas encore affectée à un sujet.
              Consultez le{" "}
              <Link
                to="/dashboard/catalogue"
                className="font-medium text-primary hover:underline"
              >
                catalogue des sujets
              </Link>{" "}
              pour candidater.
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="grid gap-3 text-sm sm:grid-cols-2">
                <p className="text-muted-foreground">
                  Sujet :{" "}
                  <span className="font-medium text-foreground">
                    {assignment.subjectTitle}
                  </span>
                </p>
                <p className="text-muted-foreground">
                  Domaine :{" "}
                  <span className="text-foreground">
                    {assignment.subjectDomain} ·{" "}
                    {assignment.subjectSpecialization}
                  </span>
                </p>
                <p className="text-muted-foreground">
                  Encadrant :{" "}
                  <span className="text-foreground">
                    {assignment.supervisorName ?? "À affecter"}
                  </span>
                </p>
                <p className="text-muted-foreground">
                  Équipe :{" "}
                  <span className="text-foreground">{assignment.teamName}</span>
                </p>
              </div>

              {project ? (
                <div className="rounded-lg border border-border bg-background/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                        PROGRESS_STATE_CLASSES[project.state]
                      }`}
                    >
                      {PROGRESS_STATE_LABELS[project.state]}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Prochaine échéance :{" "}
                      {formatDashboardDate(project.nextDeadline)}
                    </span>
                  </div>
                  <div className="mt-3">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>
                        {project.completedMilestoneCount} /{" "}
                        {project.milestoneCount} jalon(s) terminé(s)
                      </span>
                      <span>{project.progressPercent} %</span>
                    </div>
                    <ProgressBar percent={project.progressPercent} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span>
                      {project.overdueMilestoneCount} jalon(s) en retard
                    </span>
                    <span>
                      {project.pendingReviewCount} livrable(s) en attente de
                      validation
                    </span>
                    <span>
                      {project.pendingMeetingCount} rendez-vous en attente
                    </span>
                    <span>
                      {project.unaddressedCommentCount} retour(s) à traiter
                    </span>
                  </div>
                  <Link
                    to="/dashboard/projects/$projectId"
                    params={{ projectId: project.id }}
                    className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                  >
                    Ouvrir le détail du projet
                    <ArrowRight className="size-4" aria-hidden />
                  </Link>
                </div>
              ) : null}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-foreground">Mon équipe</h2>
            <Link
              to="/dashboard/my-team"
              className="text-sm font-medium text-primary hover:underline"
            >
              Gérer
            </Link>
          </div>
          {!team ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Aucune équipe créée.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              <p className="text-sm font-medium text-foreground">{team.name}</p>
              <ul className="space-y-1.5 text-sm text-muted-foreground">
                {team.members.map((member) => (
                  <li key={member.userId} className="flex justify-between gap-2">
                    <span className="text-foreground">{member.name}</span>
                    <span className="text-xs">
                      {TEAM_MEMBER_ROLE_LABELS[member.role]}
                    </span>
                  </li>
                ))}
              </ul>
              {pendingInvitationCount > 0 && (
                <p className="rounded-md bg-primary/10 px-3 py-2 text-xs text-primary">
                  {pendingInvitationCount} invitation(s) reçue(s) en attente de
                  réponse.
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-foreground">Mes candidatures</h2>
            <Link
              to="/dashboard/applications"
              className="text-sm font-medium text-primary hover:underline"
            >
              Tout voir
            </Link>
          </div>
          {applications.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Aucune candidature envoyée pour le moment.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {applications.slice(0, 4).map((application) => (
                <li
                  key={application.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm"
                >
                  <div>
                    <p className="font-medium text-foreground">
                      {application.subjectTitle}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {application.teamName} ·{" "}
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

        <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-foreground">Ma soutenance</h2>
            <Link
              to="/dashboard/graduations"
              className="text-sm font-medium text-primary hover:underline"
            >
              Ouvrir
            </Link>
          </div>
          {!graduation ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Votre dossier de soutenance apparaîtra ici dès que votre PFE sera
              affecté.
            </p>
          ) : (
            <div className="mt-3 space-y-2 text-sm">
              <p className="text-muted-foreground">
                Statut :{" "}
                <span className="font-medium text-foreground">
                  {GRADUATION_STATUS_LABELS[graduation.status]}
                </span>
              </p>
              <p className="text-muted-foreground">
                Date de soutenance :{" "}
                <span className="text-foreground">
                  {formatDashboardDateTime(graduation.scheduledAt)}
                </span>
              </p>
              {graduation.room && (
                <p className="text-muted-foreground">
                  Salle :{" "}
                  <span className="text-foreground">{graduation.room}</span>
                </p>
              )}
              {graduation.result && (
                <p className="text-muted-foreground">
                  Résultat :{" "}
                  <span className="font-medium text-foreground">
                    {GRADUATION_RESULT_LABELS[graduation.result]}
                    {graduation.averageScore !== null &&
                      ` (${graduation.averageScore}/20)`}
                  </span>
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          to="/dashboard/catalogue"
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
        >
          <Library className="size-4 text-primary" aria-hidden />
          Catalogue des sujets
        </Link>
        <Link
          to="/dashboard/applications"
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
        >
          <ClipboardList className="size-4 text-primary" aria-hidden />
          Mes candidatures
        </Link>
        <Link
          to="/dashboard/graduations"
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
        >
          <GraduationCap className="size-4 text-primary" aria-hidden />
          Ma soutenance
        </Link>
      </div>
    </div>
  );
}
