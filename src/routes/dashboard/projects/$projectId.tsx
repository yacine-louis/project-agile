import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Download, Plus, Trash2 } from "lucide-react";
import { requireAnyPermissionRoute } from "~/auth/requireUser";
import {
  DELIVERABLE_TYPE_LABELS,
  DELIVERABLE_TYPES,
  DOCUMENT_REVIEW_STATUS_LABELS,
  MEETING_STATUS_LABELS,
  MILESTONE_STATUS_LABELS,
  MILESTONE_STATUSES,
  PROGRESS_STATE_LABELS,
  type DeliverableType,
  type DocumentReviewStatus,
  type MeetingStatus,
  type MilestoneStatus,
  type ProgressState,
  type ProjectDetailDTO,
  type ProjectDocumentDTO,
} from "~/projects/project.constants";
import {
  addressCommentFn,
  completeMeetingFn,
  createCommentFn,
  createMilestoneFn,
  decideMeetingFn,
  deleteMilestoneFn,
  downloadDocumentFn,
  getProjectFn,
  requestMeetingFn,
  reviewDocumentFn,
  updateMilestoneFn,
  updateMilestoneStatusFn,
  uploadDocumentFn,
} from "~/projects/projects.functions";

export const Route = createFileRoute("/dashboard/projects/$projectId")({
  loader: async ({ location, params }) => {
    await requireAnyPermissionRoute(location.href, [
      "projects:readOwn",
      "projects:readSupervised",
      "projects:readAll",
    ]);
    return getProjectFn({ data: { projectId: params.projectId } });
  },
  head: () => ({
    meta: [{ title: "Suivi d'un PFE — Gestion des PFE" }],
  }),
  component: ProjectDetailPage,
});

const inputClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
const textareaClass =
  "flex min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
const buttonClass =
  "inline-flex items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50";
const secondaryButtonClass =
  "inline-flex items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-50";

const STATE_CLASSES: Record<ProgressState, string> = {
  not_started: "bg-muted text-muted-foreground",
  in_progress: "bg-primary/10 text-primary",
  completed: "bg-emerald-500/10 text-emerald-700",
  at_risk: "bg-destructive/10 text-destructive",
};

const REVIEW_CLASSES: Record<DocumentReviewStatus, string> = {
  pending: "bg-muted text-muted-foreground",
  accepted: "bg-emerald-500/10 text-emerald-700",
  revision_requested: "bg-destructive/10 text-destructive",
};

const MEETING_CLASSES: Record<MeetingStatus, string> = {
  pending: "bg-muted text-muted-foreground",
  accepted: "bg-primary/10 text-primary",
  declined: "bg-destructive/10 text-destructive",
  completed: "bg-emerald-500/10 text-emerald-700",
};

function formatDate(iso: string, withTime = false): string {
  return new Date(iso).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

function formatSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} Ko`
    : `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

function defaultMeetingDate(): string {
  return new Date(Date.now() + 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 16);
}

type Tab = "milestones" | "documents" | "meetings" | "comments";

function ProjectDetailPage() {
  const initial = Route.useLoaderData();
  const [detail, setDetail] = useState<ProjectDetailDTO>(initial);
  const [tab, setTab] = useState<Tab>("milestones");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reviewComments, setReviewComments] = useState<Record<string, string>>({});
  const [meetingNotes, setMeetingNotes] = useState<Record<string, string>>({});

  const { summary, capabilities } = detail;

  async function reload() {
    setDetail(await getProjectFn({ data: { projectId: initial.summary.id } }));
  }

  async function run(key: string, action: () => Promise<void>, success: string) {
    setError(null);
    setNotice(null);
    setBusy(key);
    try {
      await action();
      await reload();
      setNotice(success);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <Link
        to="/dashboard/projects"
        className="text-sm font-medium text-primary hover:underline"
      >
        ← Suivi des PFE
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">
            {summary.subjectTitle}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {summary.teamName} ·{" "}
            {summary.members.map((m) => m.name).join(", ")} · Encadrant :{" "}
            {summary.supervisorName ?? "Non affecté"}
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-medium ${STATE_CLASSES[summary.state]}`}
        >
          {PROGRESS_STATE_LABELS[summary.state]}
        </span>
      </div>

      <section className="mt-5 rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium text-foreground">
            Avancement global ({summary.completedMilestoneCount} /{" "}
            {summary.milestoneCount} jalons)
          </span>
          <span className="text-muted-foreground">{summary.progressPercent} %</span>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${summary.progressPercent}%` }}
          />
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Prochaine échéance :{" "}
          {summary.nextDeadline ? formatDate(summary.nextDeadline, true) : "—"}
          {summary.overdueMilestoneCount > 0 &&
            ` · ${summary.overdueMilestoneCount} jalon(s) en retard`}
          {" · "}
          {summary.pendingReviewCount} livrable(s) à évaluer
          {" · "}
          {summary.pendingMeetingCount} rendez-vous en attente
          {" · "}
          {summary.unaddressedCommentCount} retour(s) à traiter
        </p>
      </section>

      {error && (
        <p className="mt-4 rounded-md border border-destructive/30 bg-destructive/10 px-4 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p className="mt-4 rounded-md border border-primary/30 bg-primary/10 px-4 py-2 text-sm text-primary">
          {notice}
        </p>
      )}

      <nav className="mt-6 flex flex-wrap gap-2 border-b border-border pb-2">
        {(
          [
            ["milestones", "Jalons et avancement"],
            ["documents", `Livrables (${detail.documents.length})`],
            ["meetings", `Rendez-vous (${detail.meetings.length})`],
            ["comments", `Commentaires (${detail.comments.length})`],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-md px-3 py-2 text-sm font-medium ${
              tab === key
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {tab === "milestones" && (
        <MilestonesPanel detail={detail} busy={busy} run={run} />
      )}
      {tab === "documents" && (
        <DocumentsPanel
          detail={detail}
          busy={busy}
          run={run}
          reviewComments={reviewComments}
          setReviewComments={setReviewComments}
        />
      )}
      {tab === "meetings" && (
        <MeetingsPanel
          detail={detail}
          busy={busy}
          run={run}
          meetingNotes={meetingNotes}
          setMeetingNotes={setMeetingNotes}
        />
      )}
      {tab === "comments" && (
        <CommentsPanel detail={detail} busy={busy} run={run} />
      )}
    </div>
  );
}

type RunFn = (key: string, action: () => Promise<void>, success: string) => Promise<void>;

function MilestonesPanel({
  detail,
  busy,
  run,
}: {
  detail: ProjectDetailDTO;
  busy: string | null;
  run: RunFn;
}) {
  const projectId = detail.summary.id;
  const { capabilities, milestones } = detail;

  function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    void run(
      "create-milestone",
      async () => {
        const result = await createMilestoneFn({
          data: {
            projectId,
            title: String(data.get("title") ?? ""),
            description: String(data.get("description") ?? ""),
            dueDate: String(data.get("dueDate") ?? ""),
          },
        });
        if (!result.ok) throw new Error(result.error);
        form.reset();
      },
      "Jalon ajouté.",
    );
  }

  return (
    <section className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-3">
        {milestones.length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
            Aucun jalon défini pour ce PFE.
          </p>
        ) : (
          milestones.map((milestone) => (
            <article
              key={milestone.id}
              className="rounded-xl border border-border bg-card p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-medium text-foreground">
                    {milestone.title}
                  </h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Échéance : {formatDate(milestone.dueAt, true)}
                    {milestone.isOverdue && (
                      <span className="ml-2 font-medium text-destructive">
                        En retard
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {capabilities.canUpdateProgress && (
                    <select
                      aria-label={`Statut de ${milestone.title}`}
                      className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                      value={milestone.status}
                      disabled={busy === `status-${milestone.id}`}
                      onChange={(event) => {
                        const status = event.target.value as MilestoneStatus;
                        void run(
                          `status-${milestone.id}`,
                          async () => {
                            const result = await updateMilestoneStatusFn({
                              data: { projectId, milestoneId: milestone.id, status },
                            });
                            if (!result.ok) throw new Error(result.error);
                          },
                          "Avancement mis à jour.",
                        );
                      }}
                    >
                      {MILESTONE_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {MILESTONE_STATUS_LABELS[status]}
                        </option>
                      ))}
                    </select>
                  )}
                  {capabilities.canManageMilestones && (
                    <button
                      type="button"
                      title="Supprimer le jalon"
                      disabled={busy === `delete-${milestone.id}`}
                      onClick={() =>
                        void run(
                          `delete-${milestone.id}`,
                          async () => {
                            const result = await deleteMilestoneFn({
                              data: { projectId, milestoneId: milestone.id },
                            });
                            if (!result.ok) throw new Error(result.error);
                          },
                          "Jalon supprimé.",
                        )
                      }
                      className="rounded-md border border-border p-1.5 text-muted-foreground hover:text-destructive disabled:opacity-50"
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  )}
                </div>
              </div>
              {milestone.description && (
                <p className="mt-2 text-sm text-muted-foreground">
                  {milestone.description}
                </p>
              )}
              {capabilities.canManageMilestones && (
                <form
                  className="mt-3 flex flex-wrap items-end gap-2 border-t border-border pt-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = event.currentTarget;
                    const data = new FormData(form);
                    void run(
                      `edit-${milestone.id}`,
                      async () => {
                        const result = await updateMilestoneFn({
                          data: {
                            projectId,
                            milestoneId: milestone.id,
                            title: String(data.get("title") ?? ""),
                            dueDate: String(data.get("dueDate") ?? ""),
                          },
                        });
                        if (!result.ok) throw new Error(result.error);
                      },
                      "Jalon mis à jour.",
                    );
                  }}
                >
                  <label className="flex-1 text-xs text-muted-foreground">
                    Titre
                    <input
                      name="title"
                      defaultValue={milestone.title}
                      required
                      className={`mt-1 ${inputClass}`}
                    />
                  </label>
                  <label className="text-xs text-muted-foreground">
                    Échéance
                    <input
                      name="dueDate"
                      type="date"
                      defaultValue={milestone.dueAt.slice(0, 10)}
                      required
                      className={`mt-1 ${inputClass}`}
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={busy === `edit-${milestone.id}`}
                    className={secondaryButtonClass}
                  >
                    Enregistrer
                  </button>
                </form>
              )}
            </article>
          ))
        )}
      </div>

      {capabilities.canManageMilestones && (
        <form
          onSubmit={onCreate}
          className="h-fit rounded-xl border border-border bg-card p-5 shadow-sm"
        >
          <h3 className="flex items-center gap-2 font-medium text-foreground">
            <Plus className="size-4 text-primary" aria-hidden />
            Ajouter un jalon
          </h3>
          <div className="mt-4 space-y-3">
            <label className="block text-xs text-muted-foreground">
              Titre
              <input name="title" required className={`mt-1 ${inputClass}`} />
            </label>
            <label className="block text-xs text-muted-foreground">
              Description
              <textarea name="description" className={`mt-1 ${textareaClass}`} />
            </label>
            <label className="block text-xs text-muted-foreground">
              Échéance
              <input
                name="dueDate"
                type="date"
                required
                className={`mt-1 ${inputClass}`}
              />
            </label>
            <button
              type="submit"
              disabled={busy === "create-milestone"}
              className={buttonClass}
            >
              Créer le jalon
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function DocumentsPanel({
  detail,
  busy,
  run,
  reviewComments,
  setReviewComments,
}: {
  detail: ProjectDetailDTO;
  busy: string | null;
  run: RunFn;
  reviewComments: Record<string, string>;
  setReviewComments: (value: Record<string, string>) => void;
}) {
  const projectId = detail.summary.id;
  const { capabilities, documents, milestones } = detail;

  function download(doc: ProjectDocumentDTO) {
    return run(
      `download-${doc.id}`,
      async () => {
        const result = await downloadDocumentFn({
          data: { projectId, documentId: doc.id },
        });
        if (!result) throw new Error("Fichier introuvable.");
        const binary = atob(result.contentBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        const url = URL.createObjectURL(
          new Blob([bytes], { type: result.mimeType }),
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = result.fileName;
        link.click();
        URL.revokeObjectURL(url);
      },
      "Téléchargement prêt.",
    );
  }

  return (
    <section className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-3">
        {documents.length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
            Aucun livrable déposé pour ce PFE.
          </p>
        ) : (
          documents.map((doc) => (
            <article
              key={doc.id}
              className="rounded-xl border border-border bg-card p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-medium text-foreground">
                    {doc.title}{" "}
                    <span className="text-xs text-muted-foreground">
                      · {DELIVERABLE_TYPE_LABELS[doc.deliverableType]} v{doc.version}
                    </span>
                  </h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {doc.fileName} ({formatSize(doc.fileSize)}) · déposé par{" "}
                    {doc.uploadedByName} le {formatDate(doc.createdAt, true)}
                    {doc.milestoneTitle && ` · Jalon : ${doc.milestoneTitle}`}
                  </p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-medium ${REVIEW_CLASSES[doc.reviewStatus]}`}
                >
                  {DOCUMENT_REVIEW_STATUS_LABELS[doc.reviewStatus]}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy === `download-${doc.id}`}
                  onClick={() => void download(doc)}
                  className={secondaryButtonClass}
                >
                  <Download className="size-4" aria-hidden />
                  Télécharger
                </button>
                {doc.reviewedByName && (
                  <span className="text-xs text-muted-foreground">
                    Évalué par {doc.reviewedByName}
                    {doc.reviewedAt && ` le ${formatDate(doc.reviewedAt, true)}`}
                  </span>
                )}
              </div>

              {doc.reviewComment && (
                <p className="mt-2 rounded-md bg-muted px-3 py-2 text-sm text-foreground">
                  Retour : {doc.reviewComment}
                </p>
              )}

              {capabilities.canReviewDocuments && doc.reviewStatus === "pending" && (
                <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-border pt-3">
                  <label className="flex-1 text-xs text-muted-foreground">
                    Commentaire (obligatoire pour une révision)
                    <textarea
                      value={reviewComments[doc.id] ?? ""}
                      onChange={(event) =>
                        setReviewComments({
                          ...reviewComments,
                          [doc.id]: event.target.value,
                        })
                      }
                      className={`mt-1 ${textareaClass}`}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={busy === `review-${doc.id}`}
                    onClick={() =>
                      void run(
                        `review-${doc.id}`,
                        async () => {
                          const result = await reviewDocumentFn({
                            data: {
                              projectId,
                              documentId: doc.id,
                              decision: "accepted",
                              comment: reviewComments[doc.id] ?? "",
                            },
                          });
                          if (!result.ok) throw new Error(result.error);
                        },
                        "Livrable accepté.",
                      )
                    }
                    className={buttonClass}
                  >
                    Accepter
                  </button>
                  <button
                    type="button"
                    disabled={busy === `review-${doc.id}`}
                    onClick={() =>
                      void run(
                        `review-${doc.id}`,
                        async () => {
                          const result = await reviewDocumentFn({
                            data: {
                              projectId,
                              documentId: doc.id,
                              decision: "revision_requested",
                              comment: reviewComments[doc.id] ?? "",
                            },
                          });
                          if (!result.ok) throw new Error(result.error);
                        },
                        "Révision demandée.",
                      )
                    }
                    className={secondaryButtonClass}
                  >
                    Demander une révision
                  </button>
                </div>
              )}
            </article>
          ))
        )}
      </div>

      {capabilities.canUploadDocuments && (
        <form
          className="h-fit rounded-xl border border-border bg-card p-5 shadow-sm"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const formData = new FormData(form);
            void run(
              "upload-document",
              async () => {
                const result = await uploadDocumentFn({ data: formData });
                if (!result.ok) throw new Error(result.error);
                form.reset();
              },
              "Nouvelle version déposée.",
            );
          }}
        >
          <input type="hidden" name="projectId" value={projectId} />
          <h3 className="font-medium text-foreground">Déposer un livrable</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Chaque dépôt crée une nouvelle version (5 Mo max, PDF, Office,
            texte, images ou ZIP).
          </p>
          <div className="mt-4 space-y-3">
            <label className="block text-xs text-muted-foreground">
              Type de livrable
              <select name="deliverableType" className={`mt-1 ${inputClass}`}>
                {DELIVERABLE_TYPES.map((type: DeliverableType) => (
                  <option key={type} value={type}>
                    {DELIVERABLE_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs text-muted-foreground">
              Titre
              <input name="title" required className={`mt-1 ${inputClass}`} />
            </label>
            <label className="block text-xs text-muted-foreground">
              Jalon associé (optionnel)
              <select name="milestoneId" className={`mt-1 ${inputClass}`}>
                <option value="">Aucun</option>
                {milestones.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs text-muted-foreground">
              Fichier
              <input
                name="file"
                type="file"
                required
                className={`mt-1 ${inputClass}`}
              />
            </label>
            <button
              type="submit"
              disabled={busy === "upload-document"}
              className={buttonClass}
            >
              Déposer la version
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function MeetingsPanel({
  detail,
  busy,
  run,
  meetingNotes,
  setMeetingNotes,
}: {
  detail: ProjectDetailDTO;
  busy: string | null;
  run: RunFn;
  meetingNotes: Record<string, string>;
  setMeetingNotes: (value: Record<string, string>) => void;
}) {
  const projectId = detail.summary.id;
  const { capabilities, meetings } = detail;

  return (
    <section className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-3">
        {meetings.length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
            Aucune demande de rendez-vous.
          </p>
        ) : (
          meetings.map((meeting) => (
            <article
              key={meeting.id}
              className="rounded-xl border border-border bg-card p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-medium text-foreground">
                    {formatDate(meeting.proposedAt, true)}
                  </h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Demandé par {meeting.requestedByName} le{" "}
                    {formatDate(meeting.requestedAt, true)}
                    {meeting.location && ` · ${meeting.location}`}
                  </p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-medium ${MEETING_CLASSES[meeting.status]}`}
                >
                  {MEETING_STATUS_LABELS[meeting.status]}
                </span>
              </div>
              <p className="mt-2 text-sm text-foreground">{meeting.agenda}</p>
              {meeting.responseNote && (
                <p className="mt-2 rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
                  Réponse : {meeting.responseNote}
                </p>
              )}
              {capabilities.canManageMeetings && meeting.status !== "completed" && (
                <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-border pt-3">
                  {meeting.status === "pending" && (
                    <label className="flex-1 text-xs text-muted-foreground">
                      Note de réponse
                      <input
                        value={meetingNotes[meeting.id] ?? ""}
                        onChange={(event) =>
                          setMeetingNotes({
                            ...meetingNotes,
                            [meeting.id]: event.target.value,
                          })
                        }
                        className={`mt-1 ${inputClass}`}
                      />
                    </label>
                  )}
                  {meeting.status === "pending" && (
                    <>
                      <button
                        type="button"
                        disabled={busy === `meeting-${meeting.id}`}
                        onClick={() =>
                          void run(
                            `meeting-${meeting.id}`,
                            async () => {
                              const result = await decideMeetingFn({
                                data: {
                                  projectId,
                                  meetingId: meeting.id,
                                  decision: "accepted",
                                  responseNote: meetingNotes[meeting.id] ?? "",
                                },
                              });
                              if (!result.ok) throw new Error(result.error);
                            },
                            "Rendez-vous confirmé.",
                          )
                        }
                        className={buttonClass}
                      >
                        Accepter
                      </button>
                      <button
                        type="button"
                        disabled={busy === `meeting-${meeting.id}`}
                        onClick={() =>
                          void run(
                            `meeting-${meeting.id}`,
                            async () => {
                              const result = await decideMeetingFn({
                                data: {
                                  projectId,
                                  meetingId: meeting.id,
                                  decision: "declined",
                                  responseNote: meetingNotes[meeting.id] ?? "",
                                },
                              });
                              if (!result.ok) throw new Error(result.error);
                            },
                            "Demande refusée.",
                          )
                        }
                        className={secondaryButtonClass}
                      >
                        Refuser
                      </button>
                    </>
                  )}
                  {meeting.status === "accepted" && (
                    <button
                      type="button"
                      disabled={busy === `meeting-${meeting.id}`}
                      onClick={() =>
                        void run(
                          `meeting-${meeting.id}`,
                          async () => {
                            const result = await completeMeetingFn({
                              data: { projectId, meetingId: meeting.id },
                            });
                            if (!result.ok) throw new Error(result.error);
                          },
                          "Rendez-vous marqué comme terminé.",
                        )
                      }
                      className={secondaryButtonClass}
                    >
                      Marquer terminé
                    </button>
                  )}
                </div>
              )}
            </article>
          ))
        )}
      </div>

      {capabilities.canRequestMeeting && (
        <form
          className="h-fit rounded-xl border border-border bg-card p-5 shadow-sm"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            void run(
              "request-meeting",
              async () => {
                const result = await requestMeetingFn({
                  data: {
                    projectId,
                    proposedAt: String(data.get("proposedAt") ?? ""),
                    agenda: String(data.get("agenda") ?? ""),
                    location: String(data.get("location") ?? ""),
                  },
                });
                if (!result.ok) throw new Error(result.error);
                form.reset();
              },
              "Demande de rendez-vous envoyée.",
            );
          }}
        >
          <h3 className="font-medium text-foreground">
            Demander un rendez-vous
          </h3>
          <div className="mt-4 space-y-3">
            <label className="block text-xs text-muted-foreground">
              Date et heure proposées (UTC)
              <input
                name="proposedAt"
                type="datetime-local"
                defaultValue={defaultMeetingDate()}
                required
                className={`mt-1 ${inputClass}`}
              />
            </label>
            <label className="block text-xs text-muted-foreground">
              Ordre du jour
              <textarea
                name="agenda"
                required
                className={`mt-1 ${textareaClass}`}
              />
            </label>
            <label className="block text-xs text-muted-foreground">
              Lieu (optionnel)
              <input name="location" className={`mt-1 ${inputClass}`} />
            </label>
            <button
              type="submit"
              disabled={busy === "request-meeting"}
              className={buttonClass}
            >
              Envoyer la demande
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function CommentsPanel({
  detail,
  busy,
  run,
}: {
  detail: ProjectDetailDTO;
  busy: string | null;
  run: RunFn;
}) {
  const projectId = detail.summary.id;
  const { capabilities, comments, documents } = detail;

  return (
    <section className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-3">
        {comments.length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
            Aucun commentaire pour le moment.
          </p>
        ) : (
          comments.map((comment) => (
            <article
              key={comment.id}
              className="rounded-xl border border-border bg-card p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-medium text-foreground">
                    {comment.authorName}
                    {comment.documentLabel && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        · {comment.documentLabel}
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(comment.createdAt, true)}
                  </p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    comment.addressed
                      ? "bg-emerald-500/10 text-emerald-700"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {comment.addressed ? "Pris en compte" : "À traiter"}
                </span>
              </div>
              <p className="mt-2 text-sm text-foreground">{comment.body}</p>
              {comment.addressed && comment.addressedByName && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Marqué par {comment.addressedByName}
                  {comment.addressedAt &&
                    ` le ${formatDate(comment.addressedAt, true)}`}
                </p>
              )}
              {capabilities.canAddressComments && !comment.addressed && (
                <button
                  type="button"
                  disabled={busy === `address-${comment.id}`}
                  onClick={() =>
                    void run(
                      `address-${comment.id}`,
                      async () => {
                        const result = await addressCommentFn({
                          data: { projectId, commentId: comment.id },
                        });
                        if (!result.ok) throw new Error(result.error);
                      },
                      "Retour marqué comme pris en compte.",
                    )
                  }
                  className={`mt-3 ${secondaryButtonClass}`}
                >
                  Marquer comme pris en compte
                </button>
              )}
            </article>
          ))
        )}
      </div>

      {capabilities.canComment && (
        <form
          className="h-fit rounded-xl border border-border bg-card p-5 shadow-sm"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            void run(
              "create-comment",
              async () => {
                const result = await createCommentFn({
                  data: {
                    projectId,
                    body: String(data.get("body") ?? ""),
                    documentId: String(data.get("documentId") ?? "") || null,
                  },
                });
                if (!result.ok) throw new Error(result.error);
                form.reset();
              },
              "Commentaire publié.",
            );
          }}
        >
          <h3 className="font-medium text-foreground">Publier un retour</h3>
          <div className="mt-4 space-y-3">
            <label className="block text-xs text-muted-foreground">
              Livrable concerné (optionnel)
              <select name="documentId" className={`mt-1 ${inputClass}`}>
                <option value="">Commentaire général</option>
                {documents.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.title} — {DELIVERABLE_TYPE_LABELS[doc.deliverableType]} v
                    {doc.version}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs text-muted-foreground">
              Commentaire
              <textarea
                name="body"
                required
                className={`mt-1 ${textareaClass}`}
              />
            </label>
            <button
              type="submit"
              disabled={busy === "create-comment"}
              className={buttonClass}
            >
              Publier
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
