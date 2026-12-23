import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { requireAnyPermissionRoute } from "~/auth/requireUser";
import {
  DELIVERABLE_TYPE_LABELS,
  type DownloadableDocumentDTO,
} from "~/projects/project.constants";
import {
  GRADUATION_RESULT_LABELS,
  GRADUATION_STATUS_LABELS,
  JURY_ROLE_LABELS,
  type GraduationStatus,
  type GraduationDetailDTO,
} from "~/graduations/graduation.constants";
import {
  downloadGraduationDocumentFn,
  getGraduationFn,
  submitFinalDossierFn,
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

function GraduationDetailPage() {
  const initial = Route.useLoaderData();
  const [detail, setDetail] = useState<GraduationDetailDTO>(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [verificationComment, setVerificationComment] = useState("");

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
