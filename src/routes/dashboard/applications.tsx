import { useMemo, useState, type FormEvent } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  CheckCircle2,
  ClipboardList,
  Loader2,
  Send,
  UserRound,
  Users,
} from "lucide-react";
import { requirePermissionRoute } from "~/auth/requireUser";
import { ApplicationStatusBadge } from "~/components/ApplicationStatusBadge";
import { AssignmentStatusBadge } from "~/components/AssignmentStatusBadge";
import {
  APPLICATION_LIMITS,
  APPLICATION_STATUS_LABELS,
  APPLICATION_STATUSES,
  type ApplicationDTO,
  type ApplicationStatus,
} from "~/applications/application.constants";
import {
  listOwnApplicationsFn,
  submitApplicationFn,
} from "~/applications/applications.functions";
import { getOwnAssignmentFn } from "~/assignments/assignments.functions";
import type { AssignmentDTO } from "~/assignments/assignment.constants";
import type { PublishedSubjectDTO } from "~/subjects/subject.constants";
import { listPublishedSubjectsFn } from "~/subjects/subjects.functions";
import { getTeamOverviewFn } from "~/teams/teams.functions";
import type { TeamOverview } from "~/teams/team.constants";
import { checkTeamEligibleForApplication } from "~/teams/teams.logic";

export const Route = createFileRoute("/dashboard/applications")({
  loader: async ({ location }) => {
    const user = await requirePermissionRoute(
      location.href,
      "applications:readOwn",
    );
    const [applications, assignment, catalog, teamOverview] = await Promise.all([
      listOwnApplicationsFn(),
      getOwnAssignmentFn(),
      listPublishedSubjectsFn(),
      getTeamOverviewFn(),
    ]);
    return { user, applications, assignment, catalog, teamOverview };
  },
  head: () => ({
    meta: [{ title: "Mes candidatures — Gestion des PFE" }],
  }),
  component: ApplicationsPage,
});

const inputClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
const textareaClass =
  "flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

type StatusFilter = ApplicationStatus | "all";

function ApplicationsPage() {
  const {
    applications: initialApplications,
    assignment: initialAssignment,
    catalog,
    teamOverview,
  } = Route.useLoaderData();

  const [applications, setApplications] =
    useState<ApplicationDTO[]>(initialApplications);
  const [assignment, setAssignment] = useState<AssignmentDTO | null>(
    initialAssignment,
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [applyingTo, setApplyingTo] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const team = teamOverview.team;
  const teamEligibility = checkTeamEligibleForApplication(
    team ? team.memberCount : null,
  );
  const canApply = teamEligibility.ok && !assignment;

  const appliedSubjectIds = useMemo(
    () => new Set(applications.map((a) => a.subjectId)),
    [applications],
  );

  const filteredApplications = useMemo(
    () =>
      statusFilter === "all"
        ? applications
        : applications.filter((a) => a.status === statusFilter),
    [applications, statusFilter],
  );

  const counts = useMemo(() => {
    const base: Record<StatusFilter, number> = {
      all: applications.length,
      pending: 0,
      accepted: 0,
      rejected: 0,
    };
    for (const app of applications) base[app.status] += 1;
    return base;
  }, [applications]);

  async function handleApply(
    event: FormEvent<HTMLFormElement>,
    subject: PublishedSubjectDTO,
  ) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(`apply-${subject.id}`);
    try {
      const result = await submitApplicationFn({
        data: { subjectId: subject.id, message: message.trim() || undefined },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setApplications((prev) => [result.application, ...prev]);
      setApplyingTo(null);
      setMessage("");
      setNotice(
        `Votre candidature pour « ${result.application.subjectTitle} » a été envoyée. Elle est en attente de traitement.`,
      );
    } catch {
      setError("Une erreur est survenue lors de l'envoi de la candidature.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold text-foreground">Mes candidatures</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Candidatez aux sujets publiés au catalogue avec votre binôme, puis suivez
        l'avancement de vos candidatures et de votre affectation.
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

      {/* Eligibility / team state */}
      {!team && (
        <div className="mt-6 rounded-xl border border-border bg-card p-4 shadow-sm">
          <p className="text-sm text-foreground">
            Vous n'appartenez à aucune équipe pour le moment. Créez votre binôme
            avant de candidater à un sujet.
          </p>
          <Link
            to="/dashboard/my-team"
            className="mt-3 inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            <Users className="size-4" aria-hidden />
            Créer mon équipe
          </Link>
        </div>
      )}
      {team && !team.isComplete && (
        <div className="mt-6 rounded-xl border border-border bg-card p-4 shadow-sm">
          <p className="text-sm text-foreground">
            Votre équipe « {team.name} » est incomplète (
            {team.memberCount}/{team.maxMembers} membres). Un binôme complet est
            requis pour candidater.
          </p>
          <Link
            to="/dashboard/my-team"
            className="mt-3 inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm font-medium text-foreground hover:bg-accent"
          >
            <Users className="size-4 text-primary" aria-hidden />
            Compléter mon équipe
          </Link>
        </div>
      )}
      {team && team.isComplete && !assignment && (
        <p className="mt-4 text-sm text-muted-foreground">
          Équipe : <span className="font-medium text-foreground">{team.name}</span>{" "}
          — binôme complet, vous pouvez candidater à un sujet.
        </p>
      )}

      {/* Own assignment */}
      {assignment && (
        <section className="mt-6 rounded-xl border border-primary/30 bg-primary/5 p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
              <CheckCircle2 className="size-5 text-primary" aria-hidden />
              Mon affectation
            </h2>
            <AssignmentStatusBadge status={assignment.status} />
          </div>
          <p className="mt-2 text-sm text-foreground">
            Sujet affecté :{" "}
            <span className="font-medium">{assignment.subjectTitle}</span>
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {assignment.subjectDomain} · {assignment.subjectSpecialization}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Équipe : {assignment.teamName} (
            {assignment.members.map((m) => m.name).join(", ")})
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Encadrant :{" "}
            {assignment.supervisorName ? (
              <span className="text-foreground">
                {assignment.supervisorName}
                {assignment.supervisorEmail
                  ? ` (${assignment.supervisorEmail})`
                  : ""}
              </span>
            ) : (
              "en cours d'affectation par le responsable PFE"
            )}
          </p>
        </section>
      )}

      {/* My applications */}
      <section className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <ClipboardList className="size-5 text-primary" aria-hidden />
            Suivi de mes candidatures
          </h2>
          <div className="flex flex-wrap gap-2">
            {(["all", ...APPLICATION_STATUSES] as StatusFilter[]).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  statusFilter === status
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:bg-accent"
                }`}
              >
                {status === "all"
                  ? "Toutes"
                  : APPLICATION_STATUS_LABELS[status]}{" "}
                ({counts[status]})
              </button>
            ))}
          </div>
        </div>

        {filteredApplications.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            {applications.length === 0
              ? "Vous n'avez encore envoyé aucune candidature."
              : "Aucune candidature ne correspond à ce filtre."}
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {filteredApplications.map((app) => (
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
                      {app.subjectDomain} · {app.subjectSpecialization} ·
                      candidature du {formatDate(app.createdAt)}
                    </p>
                  </div>
                  <ApplicationStatusBadge status={app.status} />
                </div>
                {app.message && (
                  <p className="mt-2 text-sm text-muted-foreground">
                    Message : {app.message}
                  </p>
                )}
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

      {/* Catalogue */}
      <section className="mt-10">
        <h2 className="text-lg font-semibold text-foreground">
          Sujets publiés au catalogue
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {catalog.subjects.length} sujet
          {catalog.subjects.length > 1 ? "s" : ""} disponible
          {catalog.subjects.length > 1 ? "s" : ""}. Vous ne pouvez candidater
          qu'une seule fois par sujet.
        </p>

        {catalog.subjects.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Aucun sujet n'est publié pour le moment.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {catalog.subjects.map((subject) => {
              const alreadyApplied = appliedSubjectIds.has(subject.id);
              const isApplying = applyingTo === subject.id;
              const disabled = !canApply || alreadyApplied;
              return (
                <li
                  key={subject.id}
                  className="rounded-xl border border-border bg-card p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="max-w-2xl">
                      <p className="font-medium text-foreground">
                        {subject.title}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {subject.domain} · {subject.specialization} ·{" "}
                        {subject.supervisorName} ·{" "}
                        {subject.availablePlaces} place
                        {subject.availablePlaces > 1 ? "s" : ""} disponible
                        {subject.availablePlaces > 1 ? "s" : ""}
                      </p>
                      <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                        {subject.description}
                      </p>
                    </div>
                    <div className="shrink-0">
                      {alreadyApplied ? (
                        <span className="text-xs font-medium text-muted-foreground">
                          Déjà candidaté
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            setApplyingTo(isApplying ? null : subject.id);
                            setMessage("");
                            setError(null);
                            setNotice(null);
                          }}
                          className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Send className="size-4" aria-hidden />
                          Candidater
                        </button>
                      )}
                    </div>
                  </div>

                  {isApplying && (
                    <form
                      onSubmit={(event) => handleApply(event, subject)}
                      className="mt-4 border-t border-border pt-4"
                    >
                      <label
                        htmlFor={`message-${subject.id}`}
                        className="block text-sm font-medium text-foreground"
                      >
                        Message au responsable (facultatif)
                      </label>
                      <textarea
                        id={`message-${subject.id}`}
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        maxLength={APPLICATION_LIMITS.messageMax}
                        rows={3}
                        placeholder="Motivation, compétences de l'équipe…"
                        className={`${textareaClass} mt-1`}
                      />
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={busy === `apply-${subject.id}`}
                          className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                        >
                          {busy === `apply-${subject.id}` ? (
                            <Loader2 className="size-4 animate-spin" aria-hidden />
                          ) : (
                            <Send className="size-4" aria-hidden />
                          )}
                          Envoyer ma candidature
                        </button>
                        <button
                          type="button"
                          onClick={() => setApplyingTo(null)}
                          className="rounded-md border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-accent"
                        >
                          Annuler
                        </button>
                      </div>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {!canApply && (
          <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
            <UserRound className="size-4" aria-hidden />
            {assignment
              ? "Votre équipe a déjà un sujet affecté : les candidatures sont closes."
              : "Complétez votre binôme pour pouvoir candidater."}
          </p>
        )}
      </section>
    </div>
  );
}
