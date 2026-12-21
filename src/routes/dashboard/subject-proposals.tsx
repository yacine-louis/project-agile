import { useMemo, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Check,
  Eye,
  EyeOff,
  Loader2,
  X,
  XCircle,
} from "lucide-react";
import { requirePermissionRoute } from "~/auth/requireUser";
import {
  PublishedBadge,
  SubjectStatusBadge,
} from "~/components/SubjectStatusBadge";
import {
  SUBJECT_LIMITS,
  SUBJECT_STATUSES,
  SUBJECT_STATUS_LABELS,
  type SubjectProposalDTO,
  type SubjectStatus,
} from "~/subjects/subject.constants";
import {
  listSubmittedSubjectsFn,
  setSubjectPublishedFn,
  validateSubjectFn,
} from "~/subjects/subjects.functions";

export const Route = createFileRoute("/dashboard/subject-proposals")({
  loader: async ({ location }) => {
    const user = await requirePermissionRoute(location.href, "subjects:validate");
    const proposals = await listSubmittedSubjectsFn();
    return { user, proposals };
  },
  head: () => ({
    meta: [{ title: "Validation des propositions de sujets — Gestion des PFE" }],
  }),
  component: SubjectProposalsPage,
});

const inputClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
const textareaClass =
  "flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

interface DecisionState {
  id: string;
  decision: "accepted" | "rejected";
  comment: string;
}

function SubjectProposalsPage() {
  const { proposals: initialProposals } = Route.useLoaderData();
  const [proposals, setProposals] =
    useState<SubjectProposalDTO[]>(initialProposals);
  const [statusFilter, setStatusFilter] = useState<"all" | SubjectStatus>("all");
  const [decision, setDecision] = useState<DecisionState | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const counts = useMemo(() => {
    const result: Record<SubjectStatus, number> = {
      pending: 0,
      accepted: 0,
      rejected: 0,
    };
    for (const proposal of proposals) result[proposal.status] += 1;
    return result;
  }, [proposals]);

  const filtered = useMemo(
    () =>
      statusFilter === "all"
        ? proposals
        : proposals.filter((p) => p.status === statusFilter),
    [proposals, statusFilter],
  );

  function replaceProposal(updated: SubjectProposalDTO) {
    setProposals((prev) =>
      prev.map((p) => (p.id === updated.id ? updated : p)),
    );
  }

  function openDecision(
    proposal: SubjectProposalDTO,
    next: "accepted" | "rejected",
  ) {
    setError(null);
    setNotice(null);
    setDecision({ id: proposal.id, decision: next, comment: "" });
  }

  async function handleDecisionSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!decision) return;
    setError(null);
    setNotice(null);
    setBusyId(decision.id);
    try {
      const result = await validateSubjectFn({
        data: {
          id: decision.id,
          decision: decision.decision,
          comment: decision.comment,
        },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      replaceProposal(result.subject);
      setNotice(
        result.subject.status === "accepted"
          ? "Proposition acceptée. Elle peut désormais être publiée au catalogue."
          : "Proposition rejetée. Elle n'est pas publiée au catalogue.",
      );
      setDecision(null);
    } catch {
      setError("Une erreur est survenue. Veuillez réessayer.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleTogglePublished(proposal: SubjectProposalDTO) {
    setError(null);
    setNotice(null);
    setBusyId(proposal.id);
    try {
      const result = await setSubjectPublishedFn({
        data: { id: proposal.id, published: !proposal.published },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      replaceProposal(result.subject);
      setNotice(
        result.subject.published
          ? "Sujet publié dans le catalogue des étudiants."
          : "Sujet retiré du catalogue des étudiants.",
      );
    } catch {
      setError("Une erreur est survenue. Veuillez réessayer.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold text-foreground">
        Propositions de sujets de PFE
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Consultez les propositions soumises, acceptez ou rejetez celles en
        attente, puis publiez les sujets acceptés au catalogue étudiant.
      </p>

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="mt-4 rounded-md border border-border bg-accent px-3 py-2 text-sm text-accent-foreground"
        >
          {notice}
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setStatusFilter("all")}
          className={`rounded-md border px-3 py-1.5 text-sm font-medium ${
            statusFilter === "all"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-background text-foreground hover:bg-accent"
          }`}
        >
          Toutes ({proposals.length})
        </button>
        {SUBJECT_STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setStatusFilter(status)}
            className={`rounded-md border px-3 py-1.5 text-sm font-medium ${
              statusFilter === status
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background text-foreground hover:bg-accent"
            }`}
          >
            {SUBJECT_STATUS_LABELS[status]}s ({counts[status]})
          </button>
        ))}
      </div>

      <div className="mt-6 space-y-4">
        {filtered.map((proposal) => (
          <article
            key={proposal.id}
            className="rounded-xl border border-border bg-card p-6 shadow-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="max-w-3xl">
                <h2 className="text-lg font-semibold text-foreground">
                  {proposal.title}
                </h2>
                <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">
                  {proposal.description}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <SubjectStatusBadge status={proposal.status} />
                {proposal.status === "accepted" && (
                  <PublishedBadge published={proposal.published} />
                )}
              </div>
            </div>

            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-muted-foreground">Proposé par</dt>
                <dd className="font-medium text-foreground">
                  {proposal.proposerName}
                </dd>
                <dd className="text-xs text-muted-foreground">
                  {proposal.proposerEmail}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Domaine</dt>
                <dd className="font-medium text-foreground">{proposal.domain}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Spécialisation</dt>
                <dd className="font-medium text-foreground">
                  {proposal.specialization}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Encadrant proposé</dt>
                <dd className="font-medium text-foreground">
                  {proposal.supervisorName}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Places disponibles</dt>
                <dd className="font-medium text-foreground">
                  {proposal.availablePlaces}
                </dd>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <dt className="text-muted-foreground">Mots-clés</dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {proposal.keywords.length > 0 ? (
                    proposal.keywords.map((keyword) => (
                      <span
                        key={keyword}
                        className="rounded-full bg-secondary px-2 py-0.5 text-xs text-secondary-foreground"
                      >
                        {keyword}
                      </span>
                    ))
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </dd>
              </div>
            </dl>

            <div className="mt-3 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">
              <span className="text-muted-foreground">
                Informations d&apos;encadrement :{" "}
              </span>
              {proposal.supervisionInfo}
            </div>

            <p className="mt-3 text-xs text-muted-foreground">
              Soumise le {new Date(proposal.createdAt).toLocaleDateString("fr-FR")} ·
              Mise à jour le{" "}
              {new Date(proposal.updatedAt).toLocaleDateString("fr-FR")}
            </p>

            {proposal.status !== "pending" && (
              <div className="mt-3 rounded-md border border-border px-3 py-2 text-sm">
                <p className="text-foreground">
                  <span className="text-muted-foreground">Décision : </span>
                  {proposal.status === "accepted" ? "Acceptée" : "Rejetée"}
                  {proposal.validatorName
                    ? ` par ${proposal.validatorName}`
                    : ""}
                  {proposal.validatedAt
                    ? ` le ${new Date(proposal.validatedAt).toLocaleDateString("fr-FR")}`
                    : ""}
                </p>
                {proposal.decisionComment && (
                  <p className="mt-1 text-muted-foreground">
                    Commentaire : {proposal.decisionComment}
                  </p>
                )}
              </div>
            )}

            {decision?.id === proposal.id && (
              <form
                onSubmit={handleDecisionSubmit}
                className="mt-4 space-y-3 rounded-md border border-border bg-muted/30 p-4"
              >
                <p className="text-sm font-medium text-foreground">
                  {decision.decision === "accepted"
                    ? "Accepter la proposition"
                    : "Rejeter la proposition"}
                </p>
                <div className="space-y-2">
                  <label
                    htmlFor={`comment-${proposal.id}`}
                    className="text-sm text-muted-foreground"
                  >
                    Commentaire de décision (optionnel)
                  </label>
                  <textarea
                    id={`comment-${proposal.id}`}
                    maxLength={SUBJECT_LIMITS.commentMax}
                    value={decision.comment}
                    onChange={(e) =>
                      setDecision({ ...decision, comment: e.target.value })
                    }
                    placeholder="Motif ou remarque à destination de l'enseignant…"
                    className={textareaClass}
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={busyId === proposal.id}
                    className={`inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm font-medium text-primary-foreground disabled:opacity-50 ${
                      decision.decision === "accepted"
                        ? "bg-primary hover:bg-primary/90"
                        : "bg-destructive hover:bg-destructive/90"
                    }`}
                  >
                    {busyId === proposal.id ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : decision.decision === "accepted" ? (
                      <Check className="size-4" aria-hidden />
                    ) : (
                      <XCircle className="size-4" aria-hidden />
                    )}
                    Confirmer{" "}
                    {decision.decision === "accepted"
                      ? "l'acceptation"
                      : "le rejet"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDecision(null)}
                    disabled={busyId === proposal.id}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-medium hover:bg-accent disabled:opacity-50"
                  >
                    <X className="size-4" aria-hidden />
                    Annuler
                  </button>
                </div>
              </form>
            )}

            {proposal.status === "pending" && decision?.id !== proposal.id && (
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => openDecision(proposal, "accepted")}
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                >
                  <Check className="size-3.5" aria-hidden />
                  Accepter
                </button>
                <button
                  type="button"
                  onClick={() => openDecision(proposal, "rejected")}
                  className="inline-flex items-center gap-1.5 rounded-md border border-destructive/40 bg-background px-3 py-1.5 text-sm font-medium text-destructive hover:bg-destructive/10"
                >
                  <XCircle className="size-3.5" aria-hidden />
                  Rejeter
                </button>
              </div>
            )}

            {proposal.status === "accepted" && (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => handleTogglePublished(proposal)}
                  disabled={busyId === proposal.id}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-sm font-medium hover:bg-accent disabled:opacity-50"
                >
                  {busyId === proposal.id ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  ) : proposal.published ? (
                    <EyeOff className="size-3.5" aria-hidden />
                  ) : (
                    <Eye className="size-3.5" aria-hidden />
                  )}
                  {proposal.published
                    ? "Retirer du catalogue"
                    : "Publier au catalogue"}
                </button>
              </div>
            )}
          </article>
        ))}
        {filtered.length === 0 && (
          <p className="rounded-xl border border-dashed border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
            Aucune proposition ne correspond à ce filtre.
          </p>
        )}
      </div>
    </div>
  );
}
