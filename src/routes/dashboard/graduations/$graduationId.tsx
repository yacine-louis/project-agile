import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { requireAnyPermissionRoute } from "~/auth/requireUser";
import {
  DELIVERABLE_TYPE_LABELS,
  type DownloadableDocumentDTO,
} from "~/projects/project.constants";
import {
  GRADUATION_LIMITS,
  GRADUATION_RESULT_LABELS,
  GRADUATION_STATUS_LABELS,
  JURY_ROLES,
  JURY_ROLE_LABELS,
  type GraduationStatus,
  type GraduationDetailDTO,
  type JuryRole,
} from "~/graduations/graduation.constants";
import {
  downloadGraduationDocumentFn,
  getGraduationFn,
  publishGraduationResultsFn,
  scheduleGraduationFn,
  submitEvaluationFn,
  submitFinalDossierFn,
  unscheduleGraduationFn,
  verifyDossierFn,
} from "~/graduations/graduations.functions";

export const Route = createFileRoute("/dashboard/graduations/$graduationId")({
  loader: async ({ location, params }) => {
    await requireAnyPermissionRoute(location.href, [
      "defenses:submitFinalOwn",
      "defenses:manage",
      "defenses:evaluate",
      "projects:readSupervised",
    ]);
    return getGraduationFn({ data: { graduationId: params.graduationId } });
  },
  head: () => ({
    meta: [{ title: "Dossier de graduation — Gestion des PFE" }],
  }),
  component: GraduationDetailPage,
});

const inputClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
const textareaClass =
  "flex min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
const buttonClass =
  "inline-flex items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50";
const secondaryButtonClass =
  "inline-flex items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-50";

const STATUS_CLASSES: Record<GraduationStatus, string> = {
  draft: "bg-muted text-muted-foreground",
  submitted: "bg-primary/10 text-primary",
  correction_requested: "bg-destructive/10 text-destructive",
  ready: "bg-emerald-500/10 text-emerald-700",
  scheduled: "bg-primary/10 text-primary",
  published: "bg-emerald-500/10 text-emerald-700",
};

function formatDate(iso: string | null, withTime = false): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

function defaultGraduationDate(): string {
  return new Date(Date.now() + 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 16);
}

function utcInputValue(iso: string | null): string {
  return iso ? new Date(iso).toISOString().slice(0, 16) : defaultGraduationDate();
}

function triggerDownload(doc: DownloadableDocumentDTO) {
  const binary = atob(doc.contentBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: doc.mimeType }));
  const link = window.document.createElement("a");
  link.href = url;
  link.download = doc.fileName;
  link.click();
  URL.revokeObjectURL(url);
}

interface JuryRow {
  userId: string;
  role: JuryRole;
}

interface PanelProps {
  detail: GraduationDetailDTO;
  busy: string | null;
  run: (
    key: string,
    action: () => Promise<void>,
    success: string,
  ) => Promise<void>;
}

function initialJuryRows(detail: GraduationDetailDTO): JuryRow[] {
  if (detail.jury.length > 0) {
    return detail.jury.map((member) => ({
      userId: member.userId,
      role: member.role,
    }));
  }
  const candidates = detail.juryCandidates;
  const supervisorId = detail.summary.supervisorId;
  const president = candidates.find((c) => c.id !== supervisorId) ?? candidates[0];
  const supervisor = candidates.find((c) => c.id === supervisorId);
  const examiner =
    candidates.find(
      (c) => c.id !== president?.id && c.id !== supervisorId,
    ) ?? candidates.find((c) => c.id !== president?.id);
  return [
    { userId: president?.id ?? "", role: "president" },
    { userId: supervisor?.id ?? "", role: "supervisor" },
    { userId: examiner?.id ?? "", role: "examiner" },
  ];
}

function ScheduleForm({ detail, busy, run }: PanelProps) {
  const { summary, juryCandidates } = detail;
  const [scheduledAt, setScheduledAt] = useState(() =>
    utcInputValue(summary.scheduledAt),
  );
  const [durationMinutes, setDurationMinutes] = useState(
    String(summary.durationMinutes || GRADUATION_LIMITS.defaultDurationMinutes),
  );
  const [room, setRoom] = useState(summary.room ?? "");
  const [rows, setRows] = useState<JuryRow[]>(() => initialJuryRows(detail));

  function updateRow(index: number, patch: Partial<JuryRow>) {
    setRows((current) =>
      current.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  }

  function onSubmitSchedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(
      "schedule",
      async () => {
        const result = await scheduleGraduationFn({
          data: {
            graduationId: summary.id,
            scheduledAt,
            durationMinutes: Number(durationMinutes),
            room,
            jury: rows.filter((row) => row.userId !== ""),
          },
        });
        if (!result.ok) throw new Error(result.error);
      },
      "Soutenance planifiée.",
    );
  }

  function onUnschedule() {
    void run(
      "unschedule",
      async () => {
        const result = await unscheduleGraduationFn({
          data: { graduationId: summary.id },
        });
        if (!result.ok) throw new Error(result.error);
      },
      "Planification annulée.",
    );
  }

  return (
    <form
      onSubmit={onSubmitSchedule}
      className="rounded-xl border border-border bg-card p-5 shadow-sm"
    >
      <h2 className="font-medium text-foreground">
        Planification de la soutenance
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Date, durée, salle et composition du jury (≥{" "}
        {GRADUATION_LIMITS.minJuryMembers} membres actifs : 1 président,
        l'encadrant affecté et ≥ 1 examinateur). Conflits de salle, de jury et
        d'équipe vérifiés.
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="block text-xs text-muted-foreground">
          Date et heure (UTC)
          <input
            type="datetime-local"
            required
            value={scheduledAt}
            onChange={(event) => setScheduledAt(event.target.value)}
            className={`mt-1 ${inputClass}`}
          />
        </label>
        <label className="block text-xs text-muted-foreground">
          Durée (minutes)
          <input
            type="number"
            required
            min={GRADUATION_LIMITS.minDurationMinutes}
            max={GRADUATION_LIMITS.maxDurationMinutes}
            value={durationMinutes}
            onChange={(event) => setDurationMinutes(event.target.value)}
            className={`mt-1 ${inputClass}`}
          />
        </label>
        <label className="block text-xs text-muted-foreground">
          Salle
          <input
            required
            maxLength={GRADUATION_LIMITS.roomMax}
            value={room}
            onChange={(event) => setRoom(event.target.value)}
            placeholder="Ex. Salle A201"
            className={`mt-1 ${inputClass}`}
          />
        </label>
      </div>

      <div className="mt-4">
        <p className="text-xs font-medium text-foreground">Composition du jury</p>
        <div className="mt-2 space-y-2">
          {rows.map((row, index) => (
            <div key={index} className="flex flex-wrap gap-2">
              <select
                aria-label={`Membre du jury ${index + 1}`}
                value={row.userId}
                onChange={(event) => updateRow(index, { userId: event.target.value })}
                className={`${inputClass} min-w-48 flex-1`}
              >
                <option value="">Sélectionner un membre</option>
                {juryCandidates.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name} ({candidate.role})
                  </option>
                ))}
              </select>
              <select
                aria-label={`Rôle du membre ${index + 1}`}
                value={row.role}
                onChange={(event) =>
                  updateRow(index, { role: event.target.value as JuryRole })
                }
                className={`${inputClass} w-44`}
              >
                {JURY_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {JURY_ROLE_LABELS[role]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  setRows((current) => current.filter((_, i) => i !== index))
                }
                className={`${secondaryButtonClass} !px-2 !text-xs`}
              >
                Retirer
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() =>
            setRows((current) => [...current, { userId: "", role: "examiner" }])
          }
          className={`mt-2 ${secondaryButtonClass} !px-2 !py-1 !text-xs`}
        >
          + Ajouter un membre
        </button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={busy !== null}
          className={buttonClass}
        >
          {summary.status === "scheduled"
            ? "Mettre à jour la planification"
            : "Planifier la soutenance"}
        </button>
        {summary.status === "scheduled" && (
          <button
            type="button"
            disabled={busy !== null}
            onClick={onUnschedule}
            className={secondaryButtonClass}
          >
            Annuler la planification
          </button>
        )}
      </div>
    </form>
  );
}

function EvaluationForm({ detail, busy, run }: PanelProps) {
  const { summary } = detail;
  const own = detail.evaluations[0] ?? null;
  const [score, setScore] = useState(own ? String(own.score) : "");
  const [appreciation, setAppreciation] = useState(own?.appreciation ?? "");

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(
      "submit-evaluation",
      async () => {
        const result = await submitEvaluationFn({
          data: {
            graduationId: summary.id,
            score: Number(score),
            appreciation,
          },
        });
        if (!result.ok) throw new Error(result.error);
      },
      own ? "Évaluation mise à jour." : "Évaluation enregistrée.",
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className="h-fit rounded-xl border border-border bg-card p-5 shadow-sm"
    >
      <h2 className="font-medium text-foreground">Mon évaluation du jury</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Note sur {GRADUATION_LIMITS.maxScore} et appréciation motivée. Vous
        pouvez modifier votre évaluation jusqu'à la publication des résultats.
      </p>
      <div className="mt-4 space-y-3">
        <label className="block text-xs text-muted-foreground">
          Note (/20)
          <input
            type="number"
            required
            min={GRADUATION_LIMITS.minScore}
            max={GRADUATION_LIMITS.maxScore}
            step="0.25"
            value={score}
            onChange={(event) => setScore(event.target.value)}
            className={`mt-1 ${inputClass}`}
          />
        </label>
        <label className="block text-xs text-muted-foreground">
          Appréciation
          <textarea
            required
            maxLength={GRADUATION_LIMITS.appreciationMax}
            value={appreciation}
            onChange={(event) => setAppreciation(event.target.value)}
            placeholder="Qualité du rapport, de la présentation et des réponses aux questions…"
            className={`mt-1 ${textareaClass}`}
          />
        </label>
        <button
          type="submit"
          disabled={busy === "submit-evaluation"}
          className={buttonClass}
        >
          {own ? "Mettre à jour mon évaluation" : "Enregistrer mon évaluation"}
        </button>
      </div>
    </form>
  );
}

function GraduationDetailPage() {
  const initial = Route.useLoaderData();
  const [detail, setDetail] = useState<GraduationDetailDTO>(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [verificationComment, setVerificationComment] = useState("");
  const [deliberation, setDeliberation] = useState("");

  const { summary, capabilities, dossier, candidateDocuments } = detail;

  async function reload() {
    setDetail(await getGraduationFn({ data: { graduationId: initial.summary.id } }));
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

  function onSubmitDossier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run(
      "submit-dossier",
      async () => {
        const result = await submitFinalDossierFn({
          data: {
            projectId: summary.projectId,
            reportDocumentId: String(data.get("reportDocumentId") ?? ""),
            presentationDocumentId: String(
              data.get("presentationDocumentId") ?? "",
            ),
            repositoryUrl: String(data.get("repositoryUrl") ?? "") || null,
            jiraBoardUrl: String(data.get("jiraBoardUrl") ?? "") || null,
            notes: String(data.get("notes") ?? ""),
          },
        });
        if (!result.ok) throw new Error(result.error);
        setDetail(result.data);
      },
      "Dossier final déposé.",
    );
  }

  function onVerify(decision: "verified" | "correction_requested") {
    void run(
      `verify-${decision}`,
      async () => {
        const result = await verifyDossierFn({
          data: {
            graduationId: summary.id,
            decision,
            comment: verificationComment,
          },
        });
        if (!result.ok) throw new Error(result.error);
        setDetail(result.data);
        setVerificationComment("");
      },
      decision === "verified"
        ? "Dossier vérifié et validé."
        : "Demande de correction enregistrée.",
    );
  }

  function onPublish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(
      "publish-results",
      async () => {
        const result = await publishGraduationResultsFn({
          data: { graduationId: summary.id, deliberation },
        });
        if (!result.ok) throw new Error(result.error);
        setDetail(result.data);
        setDeliberation("");
      },
      "Résultats publiés.",
    );
  }

  function download(documentId: string) {
    return run(
      `download-${documentId}`,
      async () => {
        const result = await downloadGraduationDocumentFn({
          data: { graduationId: summary.id, documentId },
        });
        if (!result) throw new Error("Fichier introuvable ou non autorisé.");
        triggerDownload(result);
      },
      "Téléchargement prêt.",
    );
  }

  const reportOptions = candidateDocuments.filter(
    (doc) => doc.deliverableType === "report",
  );
  const presentationOptions = candidateDocuments.filter(
    (doc) => doc.deliverableType === "presentation",
  );

  return (
    <div>
      <Link
        to="/dashboard/graduations"
        className="text-sm font-medium text-primary hover:underline"
      >
        ← Soutenances
      </Link>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">
            {summary.subjectTitle}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {summary.teamName} · {summary.members.map((m) => m.name).join(", ")} ·
            Encadrant : {summary.supervisorName ?? "Non affecté"}
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-medium ${STATUS_CLASSES[summary.status]}`}
        >
          {GRADUATION_STATUS_LABELS[summary.status]}
        </span>
      </div>
      {summary.scheduledAt && (
        <p className="mt-2 text-sm text-muted-foreground">
          Soutenance : {formatDate(summary.scheduledAt, true)} ·{" "}
          {summary.durationMinutes} min · Salle {summary.room ?? "—"}
        </p>
      )}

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

      <section className="mt-5 rounded-xl border border-border bg-card p-5 shadow-sm">
        <h2 className="font-medium text-foreground">Dossier final</h2>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted-foreground">Rapport final</dt>
            <dd className="mt-1 text-foreground">
              {dossier.reportDocumentLabel ?? "Non sélectionné"}
              {dossier.reportDocumentId && (
                <button
                  type="button"
                  disabled={busy === `download-${dossier.reportDocumentId}`}
                  onClick={() => void download(dossier.reportDocumentId!)}
                  className={`ml-2 ${secondaryButtonClass} !px-2 !py-1 !text-xs`}
                >
                  <Download className="size-3" aria-hidden /> Télécharger
                </button>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">
              Support de présentation
            </dt>
            <dd className="mt-1 text-foreground">
              {dossier.presentationDocumentLabel ?? "Non sélectionné"}
              {dossier.presentationDocumentId && (
                <button
                  type="button"
                  disabled={busy === `download-${dossier.presentationDocumentId}`}
                  onClick={() => void download(dossier.presentationDocumentId!)}
                  className={`ml-2 ${secondaryButtonClass} !px-2 !py-1 !text-xs`}
                >
                  <Download className="size-3" aria-hidden /> Télécharger
                </button>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">
              Dépôt / lien dépôt de code
            </dt>
            <dd className="mt-1 text-foreground">
              {dossier.repositoryUrl ? (
                <a
                  href={dossier.repositoryUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary hover:underline"
                >
                  {dossier.repositoryUrl}
                </a>
              ) : (
                "—"
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Lien tableau Jira</dt>
            <dd className="mt-1 text-foreground">
              {dossier.jiraBoardUrl ? (
                <a
                  href={dossier.jiraBoardUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary hover:underline"
                >
                  {dossier.jiraBoardUrl}
                </a>
              ) : (
                "—"
              )}
            </dd>
          </div>
          {dossier.notes && (
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Notes</dt>
              <dd className="mt-1 text-foreground">{dossier.notes}</dd>
            </div>
          )}
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted-foreground">Suivi du dossier</dt>
            <dd className="mt-1 text-xs text-muted-foreground">
              Déposé par {dossier.submittedByName ?? "—"} le{" "}
              {formatDate(dossier.submittedAt, true)}
              {dossier.verifiedByName &&
                ` · Vérifié par ${dossier.verifiedByName} le ${formatDate(dossier.verifiedAt, true)}`}
            </dd>
          </div>
        </dl>

        {dossier.correctionComment && (
          <p className="mt-3 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            Correction demandée : {dossier.correctionComment}
          </p>
        )}
      </section>

      <section className="mt-5 rounded-xl border border-border bg-card p-5 shadow-sm">
        <h2 className="font-medium text-foreground">
          Livrables acceptés ({candidateDocuments.length})
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Seules les versions validées du Module 4 peuvent composer le dossier
          final.
        </p>
        {candidateDocuments.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            Aucun livrable accepté pour ce PFE.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {candidateDocuments.map((doc) => (
              <li
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
              >
                <span>
                  <span className="font-medium text-foreground">{doc.title}</span>{" "}
                  <span className="text-xs text-muted-foreground">
                    · {DELIVERABLE_TYPE_LABELS[doc.deliverableType]} v{doc.version}
                    {" · "}
                    {doc.fileName}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={busy === `download-${doc.id}`}
                  onClick={() => void download(doc.id)}
                  className={`${secondaryButtonClass} !px-2 !py-1 !text-xs`}
                >
                  <Download className="size-3" aria-hidden /> Télécharger
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        {capabilities.canSubmitDossier && (
          <form
            onSubmit={onSubmitDossier}
            className="rounded-xl border border-border bg-card p-5 shadow-sm"
          >
            <h2 className="font-medium text-foreground">
              Déposer / mettre à jour le dossier final
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Tous les livrables du projet doivent être acceptés avant le dépôt.
            </p>
            <div className="mt-4 space-y-3">
              <label className="block text-xs text-muted-foreground">
                Rapport final accepté
                <select
                  name="reportDocumentId"
                  required
                  className={`mt-1 ${inputClass}`}
                >
                  <option value="">Sélectionner une version</option>
                  {reportOptions.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.title} · v{doc.version} ({doc.fileName})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs text-muted-foreground">
                Support de présentation accepté
                <select
                  name="presentationDocumentId"
                  required
                  className={`mt-1 ${inputClass}`}
                >
                  <option value="">Sélectionner une version</option>
                  {presentationOptions.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.title} · v{doc.version} ({doc.fileName})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs text-muted-foreground">
                Lien du dépôt de code (optionnel)
                <input
                  name="repositoryUrl"
                  type="url"
                  defaultValue={dossier.repositoryUrl ?? ""}
                  className={`mt-1 ${inputClass}`}
                />
              </label>
              <label className="block text-xs text-muted-foreground">
                Lien du tableau Jira (optionnel)
                <input
                  name="jiraBoardUrl"
                  type="url"
                  defaultValue={dossier.jiraBoardUrl ?? ""}
                  className={`mt-1 ${inputClass}`}
                />
              </label>
              <label className="block text-xs text-muted-foreground">
                Notes (optionnel)
                <textarea
                  name="notes"
                  defaultValue={dossier.notes}
                  className={`mt-1 ${textareaClass}`}
                />
              </label>
              <button
                type="submit"
                disabled={busy === "submit-dossier"}
                className={buttonClass}
              >
                Soumettre le dossier
              </button>
            </div>
          </form>
        )}

        {capabilities.canVerifyDossier && (
          <div className="h-fit rounded-xl border border-border bg-card p-5 shadow-sm">
            <h2 className="font-medium text-foreground">Vérification du dossier</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Validez le dossier pour autoriser la planification, ou demandez une
              correction avec un commentaire obligatoire.
            </p>
            <label className="mt-4 block text-xs text-muted-foreground">
              Commentaire (obligatoire pour une correction)
              <textarea
                value={verificationComment}
                onChange={(event) => setVerificationComment(event.target.value)}
                className={`mt-1 ${textareaClass}`}
              />
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => onVerify("verified")}
                className={buttonClass}
              >
                Vérifier et valider
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => onVerify("correction_requested")}
                className={secondaryButtonClass}
              >
                Demander une correction
              </button>
            </div>
          </div>
        )}

        {capabilities.canSchedule && (
          <ScheduleForm
            key={`${summary.status}:${summary.scheduledAt}:${detail.jury.map((m) => m.id).join(",")}`}
            detail={detail}
            busy={busy}
            run={run}
          />
        )}

        {capabilities.canEvaluate && (
          <EvaluationForm
            key={`${summary.id}:${detail.evaluations[0]?.updatedAt ?? "new"}`}
            detail={detail}
            busy={busy}
            run={run}
          />
        )}

        {capabilities.canPublishResults && (
          <form
            onSubmit={onPublish}
            className="rounded-xl border border-border bg-card p-5 shadow-sm"
          >
            <h2 className="font-medium text-foreground">Publication des résultats</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Toutes les évaluations du jury sont enregistrées. La moyenne sur 20
              et le résultat (admis ≥ {GRADUATION_LIMITS.admissionThreshold}/20)
              seront calculés automatiquement.
            </p>
            <label className="mt-4 block text-xs text-muted-foreground">
              Délibération
              <textarea
                required
                maxLength={GRADUATION_LIMITS.deliberationMax}
                value={deliberation}
                onChange={(event) => setDeliberation(event.target.value)}
                className={`mt-1 ${textareaClass}`}
              />
            </label>
            <button
              type="submit"
              disabled={busy === "publish-results"}
              className={`mt-3 ${buttonClass}`}
            >
              Publier les résultats
            </button>
          </form>
        )}

        {detail.jury.length > 0 && (
          <div className="h-fit rounded-xl border border-border bg-card p-5 shadow-sm">
            <h2 className="font-medium text-foreground">Composition du jury</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {detail.jury.map((member) => (
                <li key={member.id} className="flex justify-between gap-2">
                  <span className="text-foreground">{member.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {JURY_ROLE_LABELS[member.role]}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {detail.evaluations.length > 0 && (
        <section className="mt-5 rounded-xl border border-border bg-card p-5 shadow-sm">
          <h2 className="font-medium text-foreground">
            Évaluations enregistrées ({detail.evaluations.length} /{" "}
            {detail.jury.length})
          </h2>
          <ul className="mt-3 divide-y divide-border text-sm">
            {detail.evaluations.map((evaluation) => (
              <li key={evaluation.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <span className="font-medium text-foreground">
                      {evaluation.name}
                    </span>{" "}
                    <span className="text-xs text-muted-foreground">
                      · {JURY_ROLE_LABELS[evaluation.role]}
                    </span>
                  </span>
                  <span className="font-medium text-foreground">
                    {evaluation.score}/20
                  </span>
                </div>
                <p className="mt-1 text-muted-foreground">
                  {evaluation.appreciation}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Enregistrée le {formatDate(evaluation.submittedAt, true)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {summary.result && (
        <section className="mt-5 rounded-xl border border-border bg-card p-5 shadow-sm">
          <h2 className="font-medium text-foreground">Résultat publié</h2>
          <p className="mt-2 text-sm text-foreground">
            {GRADUATION_RESULT_LABELS[summary.result]}
            {summary.averageScore !== null && ` · Moyenne ${summary.averageScore}/20`}
            {detail.publishedByName && ` · Publié par ${detail.publishedByName}`}
          </p>
          {detail.deliberation && (
            <p className="mt-2 text-sm text-muted-foreground">
              Délibération : {detail.deliberation}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
