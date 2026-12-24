import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ArrowRight,
  ClipboardList,
  Download,
  FolderKanban,
  GraduationCap,
  Loader2,
  RotateCcw,
  Users,
} from "lucide-react";
import { hasPermission } from "~/auth/permissions";
import { requireAnyPermissionRoute } from "~/auth/requireUser";
import {
  DashboardStat,
  GRADUATION_STATUS_CLASSES,
  ProgressBar,
  formatDashboardDate,
  formatDashboardDateTime,
} from "~/components/DashboardWidgets";
import { getStatisticsFn, exportDataFn } from "~/statistics/statistics.functions";
import {
  EMPTY_STATISTICS_FILTERS,
  EXPORT_DATASETS,
  EXPORT_DATASET_DESCRIPTIONS,
  EXPORT_DATASET_LABELS,
  EXPORT_FORMATS,
  EXPORT_FORMAT_LABELS,
  type ExportDataset,
  type ExportFormat,
  type ExportResultDTO,
  type StatisticsDTO,
  type StatisticsFilters,
} from "~/statistics/statistics.constants";
import {
  PROGRESS_STATE_LABELS,
  PROGRESS_STATES,
  type ProgressState,
} from "~/projects/project.constants";
import {
  GRADUATION_RESULT_LABELS,
  GRADUATION_STATUS_LABELS,
} from "~/graduations/graduation.constants";

export const Route = createFileRoute("/dashboard/statistics")({
  loader: async ({ location }) => {
    const user = await requireAnyPermissionRoute(location.href, [
      "statistics:read",
      "statistics:readSupervised",
    ]);
    const statistics = await getStatisticsFn({
      data: EMPTY_STATISTICS_FILTERS,
    });
    return { user, statistics };
  },
  head: () => ({
    meta: [{ title: "Statistiques et exports — Gestion des PFE" }],
  }),
  component: StatisticsPage,
});

const selectClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
const secondaryButtonClass =
  "inline-flex items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-50";

const PROGRESS_STATE_CLASSES: Record<ProgressState, string> = {
  not_started: "bg-muted text-muted-foreground",
  in_progress: "bg-primary/10 text-primary",
  completed: "bg-emerald-500/10 text-emerald-700",
  at_risk: "bg-destructive/10 text-destructive",
};

function formatDate(iso: string | null): string {
  return formatDashboardDate(iso);
}

function formatDateTime(iso: string | null): string {
  return formatDashboardDateTime(iso);
}

function BreakdownList({
  title,
  items,
}: {
  title: string;
  items: { label: string; count: number }[];
}) {
  const max = items.reduce((peak, item) => Math.max(peak, item.count), 0);
  return (
    <div>
      <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Aucune donnée.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {items.map((item) => (
            <li key={item.label}>
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate text-foreground">{item.label}</span>
                <span className="text-xs font-medium text-muted-foreground">
                  {item.count}
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{
                    width: `${max > 0 ? Math.round((item.count / max) * 100) : 0}%`,
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function triggerDownload(result: ExportResultDTO) {
  const url = URL.createObjectURL(
    new Blob([result.content], { type: result.mimeType }),
  );
  const link = window.document.createElement("a");
  link.href = url;
  link.download = result.fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function StatisticsPage() {
  const { user, statistics: initial } = Route.useLoaderData();
  const [stats, setStats] = useState<StatisticsDTO>(initial);
  const [filters, setFilters] = useState<StatisticsFilters>(initial.filters);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [exporting, setExporting] = useState<ExportDataset | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const canExport = hasPermission(user.role, "exports:generate");
  const {
    scope,
    filterOptions,
    subjectStats,
    teamStats,
    assignmentStats,
    projectStats,
    defenseStats,
    projects,
    defenses,
  } = stats;

  async function applyFilters(next: StatisticsFilters) {
    setFilters(next);
    setLoading(true);
    setError(null);
    try {
      const result = await getStatisticsFn({ data: next });
      setStats(result);
    } catch {
      setError("Impossible de charger les statistiques pour ces filtres.");
    } finally {
      setLoading(false);
    }
  }

  async function handleReset() {
    await applyFilters(EMPTY_STATISTICS_FILTERS);
  }

  async function handleExport(dataset: ExportDataset) {
    setExportError(null);
    setExportNotice(null);
    setExporting(dataset);
    try {
      const result = await exportDataFn({
        data: { dataset, format, filters },
      });
      triggerDownload(result);
      setExportNotice(
        `${result.rowCount} ligne(s) exportée(s) dans ${result.fileName}.`,
      );
    } catch {
      setExportError(
        "Export refusé ou impossible. Vérifiez vos permissions et réessayez.",
      );
    } finally {
      setExporting(null);
    }
  }

  const orderedDefenses = [...defenses].sort((a, b) => {
    const aScheduled = a.status === "scheduled" ? 0 : 1;
    const bScheduled = b.status === "scheduled" ? 0 : 1;
    if (aScheduled !== bScheduled) return aScheduled - bScheduled;
    if (aScheduled === 0) {
      return (a.scheduledAt ?? "").localeCompare(b.scheduledAt ?? "");
    }
    return (b.submittedAt ?? "").localeCompare(a.submittedAt ?? "");
  });

  const hasActiveFilters = Boolean(
    filters.domain ||
      filters.specialization ||
      filters.supervisorId ||
      filters.state,
  );

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-foreground">
            <ClipboardList className="size-6 text-primary" aria-hidden />
            Statistiques et exports
          </h1>
          <p className="mt-2 text-muted-foreground">
            {scope === "all"
              ? "Vue d'ensemble des sujets, équipes, affectations, PFE en cours et soutenances."
              : "Statistiques de vos propositions de sujets et des PFE que vous encadrez."}
          </p>
        </div>
        {loading && (
          <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Mise à jour…
          </span>
        )}
      </div>

      <section className="mt-6 rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-foreground">Filtres</h2>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => void handleReset()}
              disabled={loading}
              className={secondaryButtonClass}
            >
              <RotateCcw className="size-4" aria-hidden />
              Réinitialiser
            </button>
          )}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">
              Domaine
            </span>
            <select
              className={selectClass}
              value={filters.domain}
              disabled={loading}
              onChange={(event) =>
                void applyFilters({ ...filters, domain: event.target.value })
              }
            >
              <option value="">Tous les domaines</option>
              {filterOptions.domains.map((domain) => (
                <option key={domain} value={domain}>
                  {domain}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">
              Spécialisation
            </span>
            <select
              className={selectClass}
              value={filters.specialization}
              disabled={loading}
              onChange={(event) =>
                void applyFilters({
                  ...filters,
                  specialization: event.target.value,
                })
              }
            >
              <option value="">Toutes les spécialisations</option>
              {filterOptions.specializations.map((specialization) => (
                <option key={specialization} value={specialization}>
                  {specialization}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">
              Encadrant
            </span>
            <select
              className={selectClass}
              value={filters.supervisorId}
              disabled={loading}
              onChange={(event) =>
                void applyFilters({
                  ...filters,
                  supervisorId: event.target.value,
                })
              }
            >
              <option value="">Tous les encadrants</option>
              {filterOptions.supervisors.map((supervisor) => (
                <option key={supervisor.id} value={supervisor.id}>
                  {supervisor.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">
              État d'avancement des PFE
            </span>
            <select
              className={selectClass}
              value={filters.state}
              disabled={loading}
              onChange={(event) =>
                void applyFilters({
                  ...filters,
                  state: event.target.value as ProgressState | "",
                })
              }
            >
              <option value="">Tous les états</option>
              {PROGRESS_STATES.map((state) => (
                <option key={state} value={state}>
                  {PROGRESS_STATE_LABELS[state]}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error && (
          <p className="mt-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </section>

      {/* Subject statistics */}
      <section className="mt-6">
        <h2 className="text-lg font-semibold text-foreground">
          Statistiques des sujets
        </h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <DashboardStat
            label="Sujets"
            value={subjectStats.total}
            hint={`${subjectStats.pending} en attente · ${subjectStats.accepted} accepté(s) · ${subjectStats.rejected} rejeté(s)`}
          />
          <DashboardStat
            label="Sujets publiés"
            value={subjectStats.published}
            hint={`${subjectStats.accepted - subjectStats.published} accepté(s) non publié(s)`}
          />
          <DashboardStat
            label="Places disponibles"
            value={subjectStats.totalPlaces}
            hint="Somme des places des sujets filtrés"
          />
          <DashboardStat
            label="À valider"
            value={subjectStats.pending}
            hint="Propositions en attente de décision"
          />
        </div>
        <div className="mt-4 grid gap-6 rounded-xl border border-border bg-card p-5 shadow-sm md:grid-cols-2">
          <BreakdownList
            title="Répartition par domaine"
            items={subjectStats.byDomain}
          />
          <BreakdownList
            title="Répartition par spécialisation"
            items={subjectStats.bySpecialization}
          />
        </div>
      </section>

      {/* Team and assignment statistics */}
      <section className="mt-8">
        <h2 className="text-lg font-semibold text-foreground">
          Équipes et affectations
        </h2>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <DashboardStat
            label={scope === "all" ? "Équipes" : "Équipes encadrées"}
            value={teamStats.total}
            hint={`${teamStats.complete} complète(s) · ${teamStats.incomplete} incomplète(s)`}
            icon={<Users className="size-4" aria-hidden />}
          />
          <DashboardStat
            label="Étudiants impliqués"
            value={teamStats.studentCount}
            hint={`${teamStats.assigned} équipe(s) affectée(s) · ${teamStats.unassigned} non affectée(s)`}
          />
          <DashboardStat
            label="Affectations"
            value={assignmentStats.total}
            hint={`${assignmentStats.active} complète(s) · ${assignmentStats.awaitingSupervisor} sans encadrant`}
            icon={<ClipboardList className="size-4" aria-hidden />}
          />
          <DashboardStat
            label={
              scope === "all"
                ? "Invitations en attente"
                : "PFE avec encadrant"
            }
            value={
              scope === "all"
                ? teamStats.pendingInvitations
                : assignmentStats.active
            }
            hint={
              scope === "all"
                ? "Invitations d'équipe non encore acceptées"
                : "Projets dont vous êtes l'encadrant"
            }
          />
        </div>

        {assignmentStats.supervisorWorkload.length > 0 && (
          <div className="mt-4 rounded-xl border border-border bg-card p-5 shadow-sm">
            <h3 className="font-semibold text-foreground">
              Charge par encadrant
            </h3>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {assignmentStats.supervisorWorkload.map((item) => (
                <li
                  key={item.supervisorId ?? "unassigned"}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
                >
                  <span className="truncate text-foreground">
                    {item.supervisorName}
                  </span>
                  <span className="whitespace-nowrap text-xs text-muted-foreground">
                    {item.count} affectation(s) · {item.activeCount} active(s)
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Ongoing PFE monitoring */}
      <section className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-foreground">
            Suivi des PFE en cours
          </h2>
          <Link
            to="/dashboard/projects"
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            Ouvrir le suivi des PFE
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <DashboardStat
            label="PFE suivis"
            value={projectStats.total}
            hint={`Avancement moyen : ${projectStats.averageProgressPercent} %`}
            icon={<FolderKanban className="size-4" aria-hidden />}
          />
          <DashboardStat
            label="PFE à risque"
            value={projectStats.atRisk}
            hint={`${projectStats.inProgress} en cours · ${projectStats.completed} terminé(s) · ${projectStats.notStarted} non démarré(s)`}
          />
          <DashboardStat
            label="Jalons en retard"
            value={projectStats.overdueMilestones}
            hint={`${projectStats.pendingReviews} livrable(s) à valider`}
          />
          <DashboardStat
            label="Actions en attente"
            value={
              projectStats.pendingMeetings + projectStats.unaddressedComments
            }
            hint={`${projectStats.pendingMeetings} rendez-vous · ${projectStats.unaddressedComments} commentaire(s)`}
          />
        </div>

        <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-card shadow-sm">
          {projects.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">
              Aucun PFE ne correspond aux filtres sélectionnés.
            </p>
          ) : (
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Sujet / Équipe</th>
                  <th className="px-4 py-3 font-medium">Encadrant</th>
                  <th className="px-4 py-3 font-medium">État</th>
                  <th className="px-4 py-3 font-medium">Avancement</th>
                  <th className="px-4 py-3 font-medium">Échéance</th>
                  <th className="px-4 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {projects.map((project) => (
                  <tr key={project.id} className="align-top">
                    <td className="px-4 py-3">
                      <Link
                        to="/dashboard/projects/$projectId"
                        params={{ projectId: project.id }}
                        className="font-medium text-primary hover:underline"
                      >
                        {project.subjectTitle}
                      </Link>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {project.teamName} ·{" "}
                        {project.members.map((member) => member.name).join(", ")}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {project.supervisorName ?? "Non affecté"}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                          PROGRESS_STATE_CLASSES[project.state]
                        }`}
                      >
                        {PROGRESS_STATE_LABELS[project.state]}
                      </span>
                    </td>
                    <td className="w-44 px-4 py-3">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>
                          {project.completedMilestoneCount}/
                          {project.milestoneCount} jalon(s)
                        </span>
                        <span>{project.progressPercent} %</span>
                      </div>
                      <ProgressBar percent={project.progressPercent} />
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatDate(project.nextDeadline)}
                      {project.overdueMilestoneCount > 0 && (
                        <p className="text-destructive">
                          {project.overdueMilestoneCount} en retard
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {project.pendingReviewCount} livrable(s)
                      <br />
                      {project.pendingMeetingCount} rendez-vous
                      <br />
                      {project.unaddressedCommentCount} commentaire(s)
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Defense monitoring */}
      <section className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-foreground">
            Suivi des soutenances
          </h2>
          <Link
            to="/dashboard/graduations"
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            Gérer les soutenances
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <DashboardStat
            label="Dossiers de soutenance"
            value={defenseStats.total}
            hint={`${defenseStats.published} résultat(s) publié(s)`}
            icon={<GraduationCap className="size-4" aria-hidden />}
          />
          <DashboardStat
            label="Soutenances planifiées"
            value={defenseStats.scheduled}
            hint={`${defenseStats.ready} dossier(s) vérifié(s) en attente de date`}
          />
          <DashboardStat
            label="Dossiers à vérifier"
            value={defenseStats.submitted + defenseStats.correctionRequested}
            hint={`${defenseStats.submitted} soumis · ${defenseStats.correctionRequested} correction demandée`}
          />
          <DashboardStat
            label="Résultats publiés"
            value={defenseStats.published}
            hint={`${defenseStats.draft} dossier(s) non déposé(s)`}
          />
        </div>

        <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-card shadow-sm">
          {orderedDefenses.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">
              Aucune soutenance ne correspond aux filtres sélectionnés.
            </p>
          ) : (
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Sujet / Équipe</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 font-medium">Soutenance</th>
                  <th className="px-4 py-3 font-medium">Jury</th>
                  <th className="px-4 py-3 font-medium">Résultat</th>
                  <th className="px-4 py-3 font-medium" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {orderedDefenses.map((defense) => (
                  <tr key={defense.id} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">
                        {defense.subjectTitle}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {defense.teamName}
                        {defense.supervisorName
                          ? ` · Encadrant : ${defense.supervisorName}`
                          : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                          GRADUATION_STATUS_CLASSES[defense.status]
                        }`}
                      >
                        {GRADUATION_STATUS_LABELS[defense.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatDateTime(defense.scheduledAt)}
                      {defense.room && (
                        <p className="text-foreground">{defense.room}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {defense.juryCount} membre(s)
                      <br />
                      {defense.evaluationCount} évaluation(s)
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {defense.result ? (
                        <span className="font-medium text-foreground">
                          {GRADUATION_RESULT_LABELS[defense.result]}
                          {defense.averageScore !== null &&
                            ` (${defense.averageScore}/20)`}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          Non publié
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        to="/dashboard/graduations/$graduationId"
                        params={{ graduationId: defense.id }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        Ouvrir
                        <ArrowRight className="size-3.5" aria-hidden />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Authorized exports */}
      {canExport && (
        <section className="mt-8 rounded-xl border border-border bg-card p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-semibold text-foreground">
                <Download className="size-4 text-primary" aria-hidden />
                Exports autorisés
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Les exports respectent les filtres actifs et les permissions
                d'accès. Les résultats non publiés ne sont jamais exportés.
              </p>
            </div>
            <label className="text-sm">
              <span className="mb-1 block text-xs font-medium text-muted-foreground">
                Format
              </span>
              <select
                className={selectClass}
                value={format}
                disabled={exporting !== null}
                onChange={(event) =>
                  setFormat(event.target.value as ExportFormat)
                }
              >
                {EXPORT_FORMATS.map((item) => (
                  <option key={item} value={item}>
                    {EXPORT_FORMAT_LABELS[item]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {EXPORT_DATASETS.map((dataset) => (
              <button
                key={dataset}
                type="button"
                onClick={() => void handleExport(dataset)}
                disabled={exporting !== null}
                className="flex items-start justify-between gap-3 rounded-lg border border-border bg-background p-4 text-left transition-colors hover:bg-accent disabled:opacity-50"
              >
                <span>
                  <span className="block text-sm font-medium text-foreground">
                    {EXPORT_DATASET_LABELS[dataset]}
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {EXPORT_DATASET_DESCRIPTIONS[dataset]}
                  </span>
                </span>
                {exporting === dataset ? (
                  <Loader2
                    className="mt-0.5 size-4 shrink-0 animate-spin text-primary"
                    aria-hidden
                  />
                ) : (
                  <Download
                    className="mt-0.5 size-4 shrink-0 text-primary"
                    aria-hidden
                  />
                )}
              </button>
            ))}
          </div>

          {exportNotice && (
            <p className="mt-3 rounded-md bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700">
              {exportNotice}
            </p>
          )}
          {exportError && (
            <p className="mt-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {exportError}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
