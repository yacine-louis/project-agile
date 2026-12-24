import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ArrowRight,
  ClipboardCheck,
  ClipboardList,
  FolderKanban,
  GraduationCap,
  ShieldCheck,
  Users,
} from "lucide-react";
import { requirePermissionRoute } from "~/auth/requireUser";
import { ASSIGNMENT_STATUS_LABELS } from "~/assignments/assignment.constants";
import {
  DashboardStat,
  GRADUATION_STATUS_CLASSES,
  formatDashboardDate,
  formatDashboardDateTime,
} from "~/components/DashboardWidgets";
import { upcomingDefenses } from "~/dashboard/dashboard.logic";
import { getManagerDashboardFn } from "~/dashboard/dashboard.functions";
import {
  GRADUATION_RESULT_LABELS,
  GRADUATION_STATUS_LABELS,
} from "~/graduations/graduation.constants";
import { SUBJECT_STATUS_LABELS } from "~/subjects/subject.constants";

export const Route = createFileRoute("/dashboard/responsable")({
  loader: async ({ location }) => {
    const user = await requirePermissionRoute(
      location.href,
      "dashboard:readAll",
    );
    const dashboard = await getManagerDashboardFn();
    return { user, dashboard };
  },
  head: () => ({
    meta: [{ title: "Tableau de bord responsable PFE — Gestion des PFE" }],
  }),
  component: Page,
});

function Page() {
  const { user, dashboard } = Route.useLoaderData();
  const {
    assignments,
    assignmentStats,
    defenses,
    defenseStats,
    pendingSubjects,
  } = dashboard;
  const upcoming = upcomingDefenses(defenses);
  const upcomingIds = new Set(upcoming.map((defense) => defense.id));
  const otherDefenses = defenses
    .filter((defense) => !upcomingIds.has(defense.id))
    .slice(0, 4);

  return (
    <div>
      <div>
        <h1 className="text-2xl font-semibold text-foreground">
          Tableau de bord responsable PFE
        </h1>
        <p className="mt-2 text-muted-foreground">
          Bonjour {user.name}. Vue d'ensemble des affectations, des soutenances
          et des propositions en attente.
        </p>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <DashboardStat
          label="Affectations"
          value={assignmentStats.total}
          hint={`${assignmentStats.active} encadrée(s) · ${assignmentStats.awaitingSupervisor} sans encadrant`}
          icon={<ClipboardList className="size-4" aria-hidden />}
        />
        <DashboardStat
          label="Sans encadrant"
          value={assignmentStats.awaitingSupervisor}
          hint={`${assignmentStats.active} affectation(s) active(s)`}
          icon={<Users className="size-4" aria-hidden />}
        />
        <DashboardStat
          label="Soutenances planifiées"
          value={defenseStats.scheduled}
          hint={`${defenseStats.total} dossier(s) · ${defenseStats.published} résultat(s) publié(s)`}
          icon={<GraduationCap className="size-4" aria-hidden />}
        />
        <DashboardStat
          label="Propositions à valider"
          value={pendingSubjects.length}
          hint={`${defenseStats.submitted} dossier(s) à vérifier`}
          icon={<ClipboardCheck className="size-4" aria-hidden />}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-foreground">
              Affectations des équipes
            </h2>
            <Link
              to="/dashboard/assignments"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              Gérer
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
          {assignments.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Aucune affectation enregistrée pour le moment.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {assignments.slice(0, 6).map((assignment) => (
                <li
                  key={assignment.id}
                  className="rounded-lg border border-border p-3 text-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-foreground">
                        {assignment.subjectTitle}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Équipe {assignment.teamName} ·{" "}
                        {assignment.members
                          .map((member) => member.name)
                          .join(", ")}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                        assignment.status === "active"
                          ? "bg-emerald-500/10 text-emerald-700"
                          : "bg-primary/10 text-primary"
                      }`}
                    >
                      {ASSIGNMENT_STATUS_LABELS[assignment.status]}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Encadrant :{" "}
                    <span className="text-foreground">
                      {assignment.supervisorName ?? "À affecter"}
                    </span>{" "}
                    · Affecté le {formatDashboardDate(assignment.assignedAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {assignments.length > 6 && (
            <p className="mt-3 text-xs text-muted-foreground">
              {assignments.length - 6} autre(s) affectation(s) sur la page
              dédiée.
            </p>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-foreground">
              Soutenances et jurys
            </h2>
            <Link
              to="/dashboard/graduations"
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              Gérer
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>

          {upcoming.length > 0 && (
            <div className="mt-3">
              <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                À venir
              </h3>
              <ul className="mt-2 space-y-2.5">
                {upcoming.slice(0, 3).map((defense) => (
                  <li
                    key={defense.id}
                    className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm"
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
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      {formatDashboardDateTime(defense.scheduledAt)}
                      {defense.room ? ` · Salle ${defense.room}` : ""} · Jury :{" "}
                      {defense.juryCount} membre(s)
                    </p>
                    <Link
                      to="/dashboard/graduations/$graduationId"
                      params={{ graduationId: defense.id }}
                      className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      Ouvrir
                      <ArrowRight className="size-3.5" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {defenses.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Aucun dossier de soutenance pour le moment.
            </p>
          ) : otherDefenses.length > 0 ? (
            <div className="mt-3">
              <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Dossiers récents
              </h3>
              <ul className="mt-2 space-y-2.5">
                {otherDefenses.map((defense) => (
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
                          Équipe {defense.teamName} · Jury : {defense.juryCount}{" "}
                          membre(s)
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
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      Dossier déposé :{" "}
                      {formatDashboardDateTime(defense.submittedAt)}
                      {defense.result && (
                        <>
                          {" "}
                          · Résultat :{" "}
                          {GRADUATION_RESULT_LABELS[defense.result]}
                          {defense.averageScore !== null &&
                            ` (${defense.averageScore}/20)`}
                        </>
                      )}
                    </p>
                    <Link
                      to="/dashboard/graduations/$graduationId"
                      params={{ graduationId: defense.id }}
                      className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      Ouvrir
                      <ArrowRight className="size-3.5" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      </div>

      <section className="mt-6 rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold text-foreground">
            Propositions de sujets à valider
          </h2>
          <Link
            to="/dashboard/subject-proposals"
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            Valider
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        {pendingSubjects.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Aucune proposition en attente de validation.
          </p>
        ) : (
          <ul className="mt-3 grid gap-2.5 lg:grid-cols-2">
            {pendingSubjects.slice(0, 6).map((subject) => (
              <li
                key={subject.id}
                className="rounded-lg border border-border p-3 text-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-foreground">
                      {subject.title}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {subject.proposerName} · {subject.domain} ·{" "}
                      {subject.specialization}
                    </p>
                  </div>
                  <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                    {SUBJECT_STATUS_LABELS[subject.status]}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Soumis le {formatDashboardDate(subject.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          to="/dashboard/users"
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
        >
          <Users className="size-4 text-primary" aria-hidden />
          Gérer les comptes utilisateurs
        </Link>
        <Link
          to="/dashboard/access-control"
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
        >
          <ShieldCheck className="size-4 text-primary" aria-hidden />
          Rôles et permissions
        </Link>
        <Link
          to="/dashboard/subject-proposals"
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
        >
          <ClipboardCheck className="size-4 text-primary" aria-hidden />
          Validation des sujets
        </Link>
        <Link
          to="/dashboard/assignments"
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
        >
          <ClipboardList className="size-4 text-primary" aria-hidden />
          Candidatures et affectations
        </Link>
        <Link
          to="/dashboard/projects"
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
        >
          <FolderKanban className="size-4 text-primary" aria-hidden />
          Suivi des PFE
        </Link>
        <Link
          to="/dashboard/graduations"
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
        >
          <GraduationCap className="size-4 text-primary" aria-hidden />
          Gestion des soutenances
        </Link>
        <Link
          to="/dashboard/statistics"
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
        >
          <ClipboardCheck className="size-4 text-primary" aria-hidden />
          Statistiques et exports
        </Link>
      </div>
    </div>
  );
}
