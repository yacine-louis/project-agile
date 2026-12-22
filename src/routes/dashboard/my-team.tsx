import { useMemo, useState, type FormEvent } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  AlertTriangle,
  Check,
  Loader2,
  Mail,
  Pencil,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { requirePermissionRoute } from "~/auth/requireUser";
import { InvitationStatusBadge } from "~/components/ApplicationStatusBadge";
import {
  TEAM_INVITATION_STATUS_LABELS,
  TEAM_LIMITS,
  TEAM_MAX_MEMBERS,
  TEAM_MEMBER_ROLE_LABELS,
  type StudentCandidateDTO,
  type TeamInvitationDTO,
  type TeamOverview,
} from "~/teams/team.constants";
import {
  cancelInvitationFn,
  createTeamFn,
  deleteTeamFn,
  getTeamOverviewFn,
  inviteStudentFn,
  listStudentCandidatesFn,
  renameTeamFn,
  respondInvitationFn,
} from "~/teams/teams.functions";

export const Route = createFileRoute("/dashboard/my-team")({
  loader: async ({ location }) => {
    const user = await requirePermissionRoute(location.href, "teams:create");
    const overview = await getTeamOverviewFn();
    const candidates = await listStudentCandidatesFn();
    return { user, overview, candidates };
  },
  head: () => ({ meta: [{ title: "Mon équipe — Gestion des PFE" }] }),
  component: MyTeamPage,
});

const inputClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function MyTeamPage() {
  const { overview: initialOverview, candidates, user } = Route.useLoaderData();
  const [overview, setOverview] = useState<TeamOverview>(initialOverview);
  const [name, setName] = useState("");
  const [renameValue, setRenameValue] = useState(initialOverview.team?.name ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [inviteeId, setInviteeId] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const team = overview.team;
  const isLeader = Boolean(team && team.leaderId === user.id);
  const renameDirty = Boolean(
    team && renameValue.trim() !== team.name && renameValue.trim().length >= TEAM_LIMITS.nameMin,
  );

  const invitableCandidates = useMemo(() => {
    const memberIds = new Set(team?.members.map((m) => m.userId) ?? []);
    const pendingIds = new Set(
      overview.sentInvitations
        .filter((inv) => inv.status === "pending")
        .map((inv) => inv.inviteeId),
    );
    return candidates.filter(
      (candidate) => !memberIds.has(candidate.id) && !pendingIds.has(candidate.id),
    );
  }, [candidates, overview.sentInvitations, team]);

  const pendingReceived = overview.receivedInvitations.filter(
    (inv) => inv.status === "pending",
  );

  async function handleCreateTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setBusy("create");
    try {
      const result = await createTeamFn({ data: { name } });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOverview((prev) => ({ ...prev, team: result.team }));
      setName("");
      setNotice("Votre équipe a été créée. Invitez maintenant un second étudiant.");
    } catch {
      setError(
        "Une erreur est survenue lors de la création de l'équipe. Réessayez.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!team) return;
    setError(null);
    setNotice(null);
    setBusy("rename");
    try {
      const result = await renameTeamFn({
        data: { teamId: team.id, name: renameValue },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOverview((prev) => ({ ...prev, team: result.team }));
      setRenameValue(result.team.name);
      setNotice(`Le nom de l'équipe a été modifié : « ${result.team.name} ».`);
    } catch {
      setError("Une erreur est survenue lors de la modification de l'équipe.");
    } finally {
      setBusy(null);
    }
  }

  async function handleDelete() {
    if (!team) return;
    setError(null);
    setNotice(null);
    setBusy("delete");
    try {
      const result = await deleteTeamFn({ data: { teamId: team.id } });
      if (!result.ok) {
        setError(result.error);
        setConfirmDelete(false);
        return;
      }
      setOverview({ team: null, sentInvitations: [], receivedInvitations: [] });
      setRenameValue("");
      setConfirmDelete(false);
      setNotice(
        "Votre équipe a été supprimée définitivement. Vous pouvez créer une nouvelle équipe.",
      );
    } catch {
      setError("Une erreur est survenue lors de la suppression de l'équipe.");
    } finally {
      setBusy(null);
    }
  }

  async function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!team || !inviteeId) return;
    setError(null);
    setNotice(null);
    setBusy("invite");
    try {
      const result = await inviteStudentFn({
        data: { teamId: team.id, inviteeId },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOverview((prev) => ({
        ...prev,
        sentInvitations: [result.invitation, ...prev.sentInvitations],
      }));
      setInviteeId("");
      setNotice(
        `Invitation envoyée à ${result.invitation.inviteeName}. Elle reste en attente de sa réponse.`,
      );
    } catch {
      setError("Une erreur est survenue lors de l'envoi de l'invitation.");
    } finally {
      setBusy(null);
    }
  }

  async function handleRespond(
    invitation: TeamInvitationDTO,
    decision: "accepted" | "rejected",
  ) {
    setError(null);
    setNotice(null);
    setBusy(`respond-${invitation.id}`);
    try {
      const result = await respondInvitationFn({
        data: { invitationId: invitation.id, decision },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (decision === "accepted") {
        const fresh = await getTeamOverviewFn();
        setOverview(fresh);
        setNotice(`Vous avez rejoint l'équipe « ${invitation.teamName} ».`);
      } else {
        setOverview((prev) => ({
          ...prev,
          receivedInvitations: prev.receivedInvitations.map((inv) =>
            inv.id === result.invitation.id ? result.invitation : inv,
          ),
        }));
        setNotice("Invitation refusée.");
      }
    } catch {
      setError("Une erreur est survenue lors du traitement de l'invitation.");
    } finally {
      setBusy(null);
    }
  }

  async function handleCancel(invitation: TeamInvitationDTO) {
    setError(null);
    setNotice(null);
    setBusy(`cancel-${invitation.id}`);
    try {
      const result = await cancelInvitationFn({
        data: { invitationId: invitation.id },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOverview((prev) => ({
        ...prev,
        sentInvitations: prev.sentInvitations.map((inv) =>
          inv.id === result.invitation.id ? result.invitation : inv,
        ),
      }));
      setNotice("Invitation annulée.");
    } catch {
      setError("Une erreur est survenue lors de l'annulation de l'invitation.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Mon équipe</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Un projet de fin d&apos;études se réalise en binôme : créez votre
            équipe, invitez un étudiant et suivez vos invitations.
          </p>
        </div>
        {team?.isComplete && (
          <Link
            to="/dashboard/applications"
            className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Candidater à un sujet
          </Link>
        )}
      </div>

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

      {!team && (
        <section className="mt-6 rounded-xl border border-border bg-card p-6 shadow-sm">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <Users className="size-5 text-primary" aria-hidden />
            Créer mon équipe
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Vous deviendrez le chef d&apos;équipe. Une équipe peut contenir au
            maximum {TEAM_MAX_MEMBERS} étudiants.
          </p>
          <form onSubmit={handleCreateTeam} className="mt-4 flex flex-wrap items-end gap-3">
            <div className="min-w-60 flex-1">
              <label
                htmlFor="team-name"
                className="mb-1 block text-sm font-medium text-foreground"
              >
                Nom de l&apos;équipe
              </label>
              <input
                id="team-name"
                type="text"
                required
                minLength={TEAM_LIMITS.nameMin}
                maxLength={TEAM_LIMITS.nameMax}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex. Les Innovateurs"
                className={inputClass}
              />
            </div>
            <button
              type="submit"
              disabled={busy === "create" || name.trim().length < TEAM_LIMITS.nameMin}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {busy === "create" ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <UserPlus className="size-4" aria-hidden />
              )}
              Créer l&apos;équipe
            </button>
          </form>
        </section>
      )}

      {team && (
        <section className="mt-6 rounded-xl border border-border bg-card p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
                <Users className="size-5 text-primary" aria-hidden />
                {team.name}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Créée le {formatDate(team.createdAt)} · {team.memberCount}/
                {team.maxMembers} membre{team.memberCount > 1 ? "s" : ""}
              </p>
            </div>
            <span
              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                team.isComplete
                  ? "bg-primary/10 text-primary"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {team.isComplete ? "Équipe complète" : "En attente d'un 2e membre"}
            </span>
          </div>

          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {team.members.map((member) => (
              <li
                key={member.userId}
                className="rounded-lg border border-border bg-background p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-foreground">{member.name}</p>
                    <p className="text-sm text-muted-foreground">{member.email}</p>
                    {member.studentNumber && (
                      <p className="text-sm text-muted-foreground">
                        Matricule : {member.studentNumber}
                      </p>
                    )}
                    {(member.program || member.level) && (
                      <p className="text-sm text-muted-foreground">
                        {[member.program, member.level].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </div>
                  <span className="inline-flex rounded-full bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">
                    {TEAM_MEMBER_ROLE_LABELS[member.role]}
                  </span>
                </div>
              </li>
            ))}
          </ul>

          {isLeader ? (
            <div className="mt-6 border-t border-border pt-5">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Pencil className="size-4 text-primary" aria-hidden />
                Modifier le nom de l&apos;équipe
              </h3>
              <form
                onSubmit={handleRename}
                className="mt-3 flex flex-wrap items-end gap-3"
              >
                <div className="min-w-60 flex-1">
                  <label
                    htmlFor="rename-team"
                    className="mb-1 block text-sm font-medium text-foreground"
                  >
                    Nouveau nom
                  </label>
                  <input
                    id="rename-team"
                    type="text"
                    required
                    minLength={TEAM_LIMITS.nameMin}
                    maxLength={TEAM_LIMITS.nameMax}
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy === "rename" || !renameDirty}
                  className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {busy === "rename" ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Pencil className="size-4" aria-hidden />
                  )}
                  Enregistrer le nom
                </button>
              </form>
              <p className="mt-2 text-xs text-muted-foreground">
                Entre {TEAM_LIMITS.nameMin} et {TEAM_LIMITS.nameMax} caractères.
              </p>
            </div>
          ) : (
            <p className="mt-6 border-t border-border pt-5 text-xs text-muted-foreground">
              Seul le chef d&apos;équipe ({team.leaderName}) peut renommer ou
              supprimer l&apos;équipe.
            </p>
          )}

          {isLeader && (
            <div className="mt-6 rounded-lg border border-destructive/30 bg-destructive/10 p-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-destructive">
                <AlertTriangle className="size-4" aria-hidden />
                Supprimer l&apos;équipe
              </h3>
              <p className="mt-1 text-sm text-foreground">
                La suppression est <strong>définitive</strong> : les membres,
                invitations et candidatures de l&apos;équipe seront supprimés.
                Cette action est irréversible.
              </p>
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  disabled={busy === "delete"}
                  className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-md border border-destructive/40 bg-background px-3 text-sm font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50"
                >
                  <Trash2 className="size-4" aria-hidden />
                  Supprimer l&apos;équipe
                </button>
              ) : (
                <div
                  role="alertdialog"
                  aria-label="Confirmation de suppression de l'équipe"
                  className="mt-3 rounded-md border border-destructive/30 bg-background p-3"
                >
                  <p className="text-sm font-medium text-foreground">
                    Confirmez-vous la suppression définitive de l&apos;équipe «{" "}
                    {team.name} » ?
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDelete}
                      disabled={busy === "delete"}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md bg-destructive px-3 text-sm font-medium text-primary-foreground hover:bg-destructive/90 disabled:opacity-50"
                    >
                      {busy === "delete" ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                      ) : (
                        <Trash2 className="size-4" aria-hidden />
                      )}
                      Oui, supprimer définitivement
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      disabled={busy === "delete"}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-50"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {pendingReceived.length > 0 && (
        <section className="mt-6 rounded-xl border border-border bg-card p-6 shadow-sm">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <Mail className="size-5 text-primary" aria-hidden />
            Invitations reçues
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Acceptez ou refusez les invitations que d&apos;autres équipes vous ont
            envoyées.
          </p>
          <ul className="mt-4 space-y-3">
            {pendingReceived.map((invitation) => (
              <li
                key={invitation.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background p-4"
              >
                <div>
                  <p className="font-medium text-foreground">
                    {invitation.teamName}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Invitation de {invitation.inviterName} ·{" "}
                    {formatDate(invitation.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy === `respond-${invitation.id}`}
                    onClick={() => handleRespond(invitation, "accepted")}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                  >
                    {busy === `respond-${invitation.id}` ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <Check className="size-4" aria-hidden />
                    )}
                    Accepter
                  </button>
                  <button
                    type="button"
                    disabled={busy === `respond-${invitation.id}`}
                    onClick={() => handleRespond(invitation, "rejected")}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-50"
                  >
                    <X className="size-4" aria-hidden />
                    Refuser
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {team && (
        <section className="mt-6 rounded-xl border border-border bg-card p-6 shadow-sm">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <UserPlus className="size-5 text-primary" aria-hidden />
            Inviter un étudiant
          </h2>
          {team.isComplete ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Votre équipe est complète ({TEAM_MAX_MEMBERS} membres) : vous ne
              pouvez plus inviter d&apos;autres étudiants.
            </p>
          ) : (
            <>
              <p className="mt-1 text-sm text-muted-foreground">
                Choisissez un étudiant actif qui n&apos;appartient pas déjà à une
                équipe.
              </p>
              <form onSubmit={handleInvite} className="mt-4 flex flex-wrap items-end gap-3">
                <div className="min-w-60 flex-1">
                  <label
                    htmlFor="invitee"
                    className="mb-1 block text-sm font-medium text-foreground"
                  >
                    Étudiant à inviter
                  </label>
                  <select
                    id="invitee"
                    value={inviteeId}
                    onChange={(e) => setInviteeId(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">Sélectionnez un étudiant…</option>
                    {invitableCandidates.map((candidate: StudentCandidateDTO) => (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.name} — {candidate.email}
                        {candidate.program ? ` (${candidate.program})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={busy === "invite" || !inviteeId}
                  className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {busy === "invite" ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <UserPlus className="size-4" aria-hidden />
                  )}
                  Envoyer l&apos;invitation
                </button>
              </form>
              {invitableCandidates.length === 0 && (
                <p className="mt-3 text-sm text-muted-foreground">
                  Aucun étudiant disponible à inviter pour le moment.
                </p>
              )}
            </>
          )}
        </section>
      )}

      {overview.sentInvitations.length > 0 && (
        <section className="mt-6 rounded-xl border border-border bg-card p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-foreground">
            Invitations envoyées
          </h2>
          <ul className="mt-4 space-y-3">
            {overview.sentInvitations.map((invitation) => (
              <li
                key={invitation.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background p-4"
              >
                <div>
                  <p className="font-medium text-foreground">
                    {invitation.inviteeName}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {invitation.inviteeEmail} · envoyée le{" "}
                    {formatDate(invitation.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <InvitationStatusBadge status={invitation.status} />
                  {invitation.status === "pending" && (
                    <button
                      type="button"
                      disabled={busy === `cancel-${invitation.id}`}
                      onClick={() => handleCancel(invitation)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-50"
                    >
                      {busy === `cancel-${invitation.id}` ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                      ) : (
                        <X className="size-4" aria-hidden />
                      )}
                      Annuler
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {overview.receivedInvitations.length > 0 && (
        <section className="mt-6 rounded-xl border border-border bg-card p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-foreground">
            Historique des invitations reçues
          </h2>
          <ul className="mt-4 space-y-3">
            {overview.receivedInvitations
              .filter((inv) => inv.status !== "pending")
              .map((invitation) => (
                <li
                  key={invitation.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background p-4"
                >
                  <div>
                    <p className="font-medium text-foreground">
                      {invitation.teamName}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Invitation de {invitation.inviterName} ·{" "}
                      {formatDate(invitation.createdAt)}
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {TEAM_INVITATION_STATUS_LABELS[invitation.status]}
                  </span>
                </li>
              ))}
          </ul>
        </section>
      )}
    </div>
  );
}
