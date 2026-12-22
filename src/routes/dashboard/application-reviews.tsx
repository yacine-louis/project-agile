import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Check, Loader2, X } from "lucide-react";
import { requirePermissionRoute } from "~/auth/requireUser";
import { ApplicationStatusBadge } from "~/components/ApplicationStatusBadge";
import {
  APPLICATION_LIMITS,
  type ApplicationDTO,
} from "~/applications/application.constants";
import {
  listApplicationsForReviewFn,
  reviewApplicationFn,
} from "~/applications/applications.functions";

export const Route = createFileRoute("/dashboard/application-reviews")({
  loader: async ({ location }) => {
    const user = await requirePermissionRoute(
      location.href,
      "applications:reviewOwnSubject",
    );
    const applications = await listApplicationsForReviewFn();
    return { user, applications };
  },
  head: () => ({
    meta: [{ title: "Candidatures à mes sujets — Gestion des PFE" }],
  }),
  component: ApplicationReviewsPage,
});

const textareaClass =
  "flex min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function ApplicationReviewsPage() {
  const { applications: initialApplications } = Route.useLoaderData();
  const [applications, setApplications] =
    useState<ApplicationDTO[]>(initialApplications);
  const [comments, setComments] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const pending = useMemo(
    () => applications.filter((a) => a.status === "pending"),
    [applications],
  );
  const reviewed = useMemo(
    () => applications.filter((a) => a.status !== "pending"),
    [applications],
  );

  async function handleReview(
    application: ApplicationDTO,
    decision: "accepted" | "rejected",
  ) {
    setError(null);
    setNotice(null);
    setBusy(`review-${application.id}-${decision}`);
    try {
      const comment = (comments[application.id] ?? "").trim();
      const result = await reviewApplicationFn({
        data: {
          applicationId: application.id,
          decision,
          comment: comment || undefined,
        },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setApplications((prev) =>
        prev.map((a) => (a.id === result.application.id ? result.application : a)),
      );
      setComments((prev) => {
        const next = { ...prev };
        delete next[application.id];
        return next;
      });
      setNotice(
        decision === "accepted"
          ? `Candidature acceptée pour le sujet « ${result.application.subjectTitle} ».`
          : `Candidature rejetée pour le sujet « ${result.application.subjectTitle} ».`,
      );
    } catch {
      setError("Une erreur est survenue lors du traitement de la candidature.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold text-foreground">
        Candidatures à mes sujets
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Examinez les candidatures déposées par les équipes sur les sujets que vous
        avez proposés.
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
          className="mt-4 rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-sm text-primary"
        >
          {notice}
        </p>
      )}

      <section className="mt-6">
        <h2 className="text-lg font-semibold text-foreground">
          En attente ({pending.length})
        </h2>
        {pending.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Aucune candidature en attente sur vos sujets.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {pending.map((app) => (
              <li
                key={app.id}
                className="rounded-xl border border-border bg-card p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-foreground">
                      {app.subjectTitle}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Équipe {app.teamName} ·{" "}
                      {app.teamMembers.map((m) => m.name).join(", ")} ·
                      candidature du {formatDate(app.createdAt)}
                    </p>
                  </div>
                  <ApplicationStatusBadge status={app.status} />
                </div>
                {app.message && (
                  <p className="mt-2 rounded-md bg-muted px-3 py-2 text-sm text-foreground">
                    {app.message}
                  </p>
                )}

                <label
                  htmlFor={`comment-${app.id}`}
                  className="mt-3 block text-xs font-medium text-foreground"
                >
                  Commentaire de décision (facultatif)
                </label>
                <textarea
                  id={`comment-${app.id}`}
                  value={comments[app.id] ?? ""}
                  onChange={(e) =>
                    setComments((prev) => ({ ...prev, [app.id]: e.target.value }))
                  }
                  maxLength={APPLICATION_LIMITS.commentMax}
                  rows={2}
                  className={`${textareaClass} mt-1`}
                />

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => handleReview(app, "accepted")}
                    className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                  >
                    {busy === `review-${app.id}-accepted` ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <Check className="size-4" aria-hidden />
                    )}
                    Accepter
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => handleReview(app, "rejected")}
                    className="inline-flex items-center gap-2 rounded-md border border-destructive/40 px-3 py-2 text-sm font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50"
                  >
                    {busy === `review-${app.id}-rejected` ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <X className="size-4" aria-hidden />
                    )}
                    Rejeter
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold text-foreground">
          Traitées ({reviewed.length})
        </h2>
        {reviewed.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Aucune candidature traitée pour le moment.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {reviewed.map((app) => (
              <li
                key={app.id}
                className="rounded-xl border border-border bg-card p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-foreground">
                      {app.subjectTitle}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Équipe {app.teamName} ·{" "}
                      {app.teamMembers.map((m) => m.name).join(", ")}
                    </p>
                  </div>
                  <ApplicationStatusBadge status={app.status} />
                </div>
                {app.decisionAt && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Traitée le {formatDate(app.decisionAt)}
                    {app.decisionByName ? ` par ${app.decisionByName}` : ""}
                    {app.decisionComment ? ` — ${app.decisionComment}` : ""}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
