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
  SUBJECT_STATUS_CLASSES,
  formatDashboardDate,
  formatDashboardDateTime,
} from "~/components/DashboardWidgets";
import { getTeacherDashboardFn } from "~/dashboard/dashboard.functions";
import { GRADUATION_STATUS_LABELS } from "~/graduations/graduation.constants";
import { SUBJECT_STATUS_LABELS } from "~/subjects/subject.constants";

export const Route = createFileRoute("/dashboard/teacher")({
  loader: async ({ location }) => {
    const user = await requireUser(location.href, "teacher");
    const dashboard = await getTeacherDashboardFn();
    return { user, dashboard };
  },
  head: () => ({
    meta: [{ title: "Tableau de bord enseignant — Gestion des PFE" }],
  }),
  component: Page,
});

function Page() {
  const { user, dashboard } = Route.useLoaderData();
  const {
    subjects,
    subjectStats,
    applications,
    pendingApplicationCount,
    defenses,
    defenseStats,
  } = dashboard;

  return (
    <div>
      <div>
        <h1 className="text-2xl font-semibold text-foreground">
          Tableau de bord enseignant
        </h1>
        <p className="mt-2 text-muted-foreground">
          Bonjour {user.name}. Suivez vos propositions de sujets, les
          candidatures reçues et vos jurys de soutenance.
        </p>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <DashboardStat
          label="Mes sujets"
          value={subjectStats.total}
          hint={`${subjectStats.published} publié(s) au catalogue`}
          icon={<FilePlus2 className="size-4" aria-hidden />}
        />
        <DashboardStat
          label="En attente de validation"
          value={subjectStats.pending}
          hint={`${subjectStats.accepted} accepté(s) · ${subjectStats.rejected} rejeté(s)`}
          icon={<ClipboardList className="size-4" aria-hidden />}
        />
        <DashboardStat
          label="Candidatures à traiter"
          value={pendingApplicationCount}
          hint={`${applications.length} candidature(s) reçue(s) au total`}
          icon={<ClipboardList className="size-4" aria-hidden />}
        />
        <DashboardStat
          label="Jurys de soutenance"
          value={defenseStats.total}
          hint={`${defenseStats.scheduled} soutenance(s) planifiée(s)`}
          icon={<GraduationCap className="size-4" aria-hidden />}
        />
      </div>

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
                    {subject.domain} · {subject.specialization} ·{" "}
                    {subject.availablePlaces} place(s) disponible(s) · modifié
                    le {formatDashboardDate(subject.updatedAt)}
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
            Jurys de soutenance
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
            Vous n'êtes membre d'aucun jury de soutenance pour le moment.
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
          to="/dashboard/graduations"
          className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm hover:bg-accent"
        >
          <GraduationCap className="size-4 text-primary" aria-hidden />
          Jurys de soutenance
        </Link>
        <span className="inline-flex items-center gap-2 rounded-md border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
          <FolderKanban className="size-4" aria-hidden />
          Les PFE encadrés sont réservés au rôle encadrant.
        </span>
      </div>
    </div>
  );
}
