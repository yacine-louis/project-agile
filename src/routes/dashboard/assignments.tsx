import { useMemo, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  Check,
  ClipboardList,
  Loader2,
  UserCheck,
  UserMinus,
  X,
} from "lucide-react";
import { requirePermissionRoute } from "~/auth/requireUser";
import { ApplicationStatusBadge } from "~/components/ApplicationStatusBadge";
import { AssignmentStatusBadge } from "~/components/AssignmentStatusBadge";
import {
  APPLICATION_LIMITS,
  type ApplicationDTO,
} from "~/applications/application.constants";
import {
  listApplicationsForReviewFn,
  reviewApplicationFn,
} from "~/applications/applications.functions";
import {
  assignSupervisorFn,
  listAssignmentsFn,
  listSupervisorCandidatesFn,
  removeSupervisorFn,
} from "~/assignments/assignments.functions";
import type {
  AssignmentDTO,
  SupervisorCandidateDTO,
} from "~/assignments/assignment.constants";

export const Route = createFileRoute("/dashboard/assignments")({
  loader: async ({ location }) => {
    const user = await requirePermissionRoute(
      location.href,
      "assignments:manage",
    );
    const [applications, assignments, supervisors] = await Promise.all([
      listApplicationsForReviewFn(),
      listAssignmentsFn(),
      listSupervisorCandidatesFn(),
    ]);
    return { user, applications, assignments, supervisors };
  },
  head: () => ({
    meta: [{ title: "Candidatures et affectations — Gestion des PFE" }],
  }),
  component: AssignmentsPage,
});

const textareaClass =
  "flex min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
const selectClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

type Tab = "pending" | "reviewed" | "assignments";

function AssignmentsPage() {
  const {
    applications: initialApplications,
    assignments: initialAssignments,
    supervisors,
  } = Route.useLoaderData();

  const [applications, setApplications] =
    useState<ApplicationDTO[]>(initialApplications);
  const [assignments, setAssignments] =
    useState<AssignmentDTO[]>(initialAssignments);
  const [tab, setTab] = useState<Tab>("pending");
  const [comments, setComments] = useState<Record<string, string>>({});
  const [supervisorChoices, setSupervisorChoices] = useState<
    Record<string, string>
  >({});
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
      if (decision === "accepted") {
        // Accepting allocates the subject and creates an assignment:
        // refresh the assignments list from the server.
        const refreshed = await listAssignmentsFn();
        setAssignments(refreshed);
        setNotice(
          `Candidature acceptée : le sujet « ${result.application.subjectTitle} » est affecté à l'équipe ${result.application.teamName}. Vous pouvez maintenant lui affecter un encadrant.`,
        );
        setTab("assignments");
      } else {
        setNotice(
          `Candidature rejetée pour le sujet « ${result.application.subjectTitle} ».`,
        );
      }
    } catch {
      setError("Une erreur est survenue lors du traitement de la candidature.");
    } finally {
      setBusy(null);
    }
  }

  async function handleAssignSupervisor(assignment: AssignmentDTO) {
    const supervisorId = supervisorChoices[assignment.id];
    if (!supervisorId) {
      setError("Veuillez sélectionner un encadrant avant de valider.");
      return;
    }
    setError(null);
    setNotice(null);
    setBusy(`supervisor-${assignment.id}`);
    try {
      const result = await assignSupervisorFn({
        data: { assignmentId: assignment.id, supervisorId },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setAssignments((prev) =>
        prev.map((a) => (a.id === result.assignment.id ? result.assignment : a)),
      );
      setSupervisorChoices((prev) => {
        const next = { ...prev };
        delete next[assignment.id];
        return next;
      });
      setNotice(
        `Encadrant ${result.assignment.supervisorName} affecté au projet de l'équipe ${result.assignment.teamName}.`,
      );
    } catch {
      setError("Une erreur est survenue lors de l'affectation de l'encadrant.");
    } finally {
      setBusy(null);
    }
  }

  async function handleRemoveSupervisor(assignment: AssignmentDTO) {
    setError(null);
    setNotice(null);
    setBusy(`remove-${assignment.id}`);
    try {
      const result = await removeSupervisorFn({
        data: { assignmentId: assignment.id },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setAssignments((prev) =>
        prev.map((a) => (a.id === result.assignment.id ? result.assignment : a)),
      );
      setNotice(
        `Encadrant retiré du projet de l'équipe ${result.assignment.teamName}. L'affectation est de nouveau en attente d'un encadrant.`,
      );
    } catch {
      setError("Une erreur est survenue lors du retrait de l'encadrant.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold text-foreground">
        Candidatures et affectations
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Examinez les candidatures des équipes, affectez les sujets aux binômes et
        désignez les encadrants.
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

      <div className="mt-6 flex flex-wrap gap-2">
        {(
          [
            ["pending", `À traiter (${pending.length})`],
            ["reviewed", `Traitées (${reviewed.length})`],
            ["assignments", `Affectations (${assignments.length})`],
          ] as [Tab, string][]
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setTab(value)}
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              tab === value
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:bg-accent"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "pending" && (
        <section className="mt-4">
          {pending.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
              Aucune candidature en attente de traitement.
            </p>
          ) : (
            <ul className="space-y-3">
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
                        {app.subjectDomain} · {app.subjectSpecialization} ·{" "}
                        {app.subjectAvailablePlaces} place
                        {app.subjectAvailablePlaces > 1 ? "s" : ""} disponible
                        {app.subjectAvailablePlaces > 1 ? "s" : ""}
                      </p>
                    </div>
                    <ApplicationStatusBadge status={app.status} />
                  </div>

                  <div className="mt-3 grid gap-2 text-sm text-muted-foreground md:grid-cols-2">
                    <p>
                      Équipe :{" "}
                      <span className="font-medium text-foreground">
                        {app.teamName}
                      </span>
                    </p>
                    <p>
                      Membres :{" "}
                      <span className="text-foreground">
                        {app.teamMembers.map((m) => m.name).join(", ")}
                      </span>
                    </p>
                    <p>
                      Candidature déposée le {formatDate(app.createdAt)} par{" "}
                      <span className="text-foreground">{app.submittedByName}</span>
                    </p>
                    <p>
                      Encadrant proposé au catalogue :{" "}
                      <span className="text-foreground">
                        {app.subjectSupervisorName}
                      </span>
                    </p>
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
                      setComments((prev) => ({
                        ...prev,
                        [app.id]: e.target.value,
                      }))
                    }
                    maxLength={APPLICATION_LIMITS.commentMax}
                    rows={2}
                    placeholder="Motif du refus ou consignes pour l'équipe…"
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
                      Accepter et affecter le sujet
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
      )}

      {tab === "reviewed" && (
        <section className="mt-4">
          {reviewed.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
              Aucune candidature traitée pour le moment.
            </p>
          ) : (
            <ul className="space-y-3">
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
      )}

      {tab === "assignments" && (
        <section className="mt-4">
          {assignments.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
              Aucune affectation pour le moment. Acceptez une candidature pour
              affecter un sujet à une équipe.
            </p>
          ) : (
            <ul className="space-y-3">
              {assignments.map((assignment) => {
                const awaiting = assignment.status === "awaiting_supervisor";
                return (
                  <li
                    key={assignment.id}
                    className="rounded-xl border border-border bg-card p-4 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-medium text-foreground">
                          {assignment.subjectTitle}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {assignment.subjectDomain} ·{" "}
                          {assignment.subjectSpecialization}
                        </p>
                      </div>
                      <AssignmentStatusBadge status={assignment.status} />
                    </div>

                    <div className="mt-3 grid gap-2 text-sm text-muted-foreground md:grid-cols-2">
                      <p>
                        Équipe :{" "}
                        <span className="font-medium text-foreground">
                          {assignment.teamName}
                        </span>
                      </p>
                      <p>
                        Membres :{" "}
                        <span className="text-foreground">
                          {assignment.members.map((m) => m.name).join(", ")}
                        </span>
                      </p>
                      <p>
                        Affectée le {formatDate(assignment.assignedAt)} par{" "}
                        <span className="text-foreground">
                          {assignment.assignedByName}
                        </span>
                      </p>
                      <p>
                        Encadrant :{" "}
                        {assignment.supervisorName ? (
                          <span className="text-foreground">
                            {assignment.supervisorName}
                            {assignment.supervisorEmail
                              ? ` (${assignment.supervisorEmail})`
                              : ""}
                          </span>
                        ) : (
                          "aucun"
                        )}
                      </p>
                    </div>

                    {awaiting ? (
                      <div className="mt-3 flex flex-wrap items-end gap-2">
                        <div className="min-w-56 flex-1">
                          <label
                            htmlFor={`supervisor-${assignment.id}`}
                            className="block text-xs font-medium text-foreground"
                          >
                            Choisir un encadrant
                          </label>
                          <select
                            id={`supervisor-${assignment.id}`}
                            value={supervisorChoices[assignment.id] ?? ""}
                            onChange={(e) =>
                              setSupervisorChoices((prev) => ({
                                ...prev,
                                [assignment.id]: e.target.value,
                              }))
                            }
                            className={`${selectClass} mt-1`}
                          >
                            <option value="">— Sélectionner —</option>
                            {supervisors.map((sup: SupervisorCandidateDTO) => (
                              <option key={sup.id} value={sup.id}>
                                {sup.name}
                                {sup.department ? ` — ${sup.department}` : ""}
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => handleAssignSupervisor(assignment)}
                          className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                        >
                          {busy === `supervisor-${assignment.id}` ? (
                            <Loader2 className="size-4 animate-spin" aria-hidden />
                          ) : (
                            <UserCheck className="size-4" aria-hidden />
                          )}
                          Affecter l'encadrant
                        </button>
                      </div>
                    ) : (
                      <div className="mt-3">
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => handleRemoveSupervisor(assignment)}
                          className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-50"
                        >
                          {busy === `remove-${assignment.id}` ? (
                            <Loader2 className="size-4 animate-spin" aria-hidden />
                          ) : (
                            <UserMinus className="size-4" aria-hidden />
                          )}
                          Retirer l'encadrant
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
            <ClipboardList className="size-4" aria-hidden />
            Une affectation ne peut recevoir qu'un seul encadrant à la fois.
            Retirez l'encadrant actuel avant d'en désigner un autre.
          </p>
        </section>
      )}

      <p className="mt-8 text-sm text-muted-foreground">
        <Link
          to="/dashboard/subject-proposals"
          className="font-medium text-primary hover:underline"
        >
          Validation des propositions de sujets
        </Link>{" "}
        ·{" "}
        <Link
          to="/dashboard/catalogue"
          className="font-medium text-primary hover:underline"
        >
          Catalogue des sujets
        </Link>
      </p>
    </div>
  );
}
