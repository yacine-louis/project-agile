import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import * as v from "valibot";
import {
  Check,
  Crown,
  Loader2,
  Pencil,
  Search,
  UserMinus,
  UserPlus,
  UsersRound,
  X,
} from "lucide-react";
import { requirePermissionRoute } from "~/auth/requireUser";
import type { PublicUser } from "~/auth/roles";
import {
  createTeamSchema,
  inviteStudentSchema,
  removeMemberSchema,
  renameTeamSchema,
  respondInvitationSchema,
  searchStudentsSchema,
  TEAM_MAX_MEMBERS,
  TEAM_NAME_MAX_LENGTH,
  type ReceivedInvitationView,
  type SentInvitationView,
  type StudentCandidate,
  type TeamMemberView,
  type TeamView,
} from "~/teams/team.schemas";
import {
  cancelInvitationFn,
  createTeamFn,
  getMyInvitationsFn,
  getMyTeamFn,
  getSentInvitationsFn,
  inviteStudentFn,
  removeMemberFn,
  renameTeamFn,
  respondInvitationFn,
  searchStudentsFn,
} from "~/teams/teams.functions";

export const Route = createFileRoute("/dashboard/team")({
  loader: async ({ location }) => {
    // Route guard (UX) + server function re-check (enforcement).
    const user = await requirePermissionRoute(location.href, "teams:readOwn");
    const team = await getMyTeamFn();
    const invitations = await getMyInvitationsFn();
    const sentInvitations =
      team && team.leaderId === user.id ? await getSentInvitationsFn() : [];
    return { user, team, invitations, sentInvitations };
  },
  head: () => ({ meta: [{ title: "Mon équipe — Gestion des PFE" }] }),
  component: TeamPage,
});

const inputClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

const primaryButtonClass =
  "inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50";

const secondaryButtonClass =
  "inline-flex h-10 items-center gap-2 rounded-md border border-border bg-background px-4 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-50";

const dangerButtonClass =
  "inline-flex h-10 items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-4 text-sm font-medium text-destructive hover:bg-destructive/20 disabled:opacity-50";

const smallDangerButtonClass =
  "inline-flex h-8 items-center gap-1.5 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 text-xs font-medium text-destructive hover:bg-destructive/20 disabled:opacity-50";

const cardClass = "rounded-xl border border-border bg-card p-6 shadow-sm";

function TeamPage() {
  const {
    user,
    team: initialTeam,
    invitations: initialInvitations,
    sentInvitations: initialSent,
  } = Route.useLoaderData();

  const [team, setTeam] = useState<TeamView | null>(initialTeam);
  const [invitations, setInvitations] =
    useState<ReceivedInvitationView[]>(initialInvitations);
  const [sentInvitations, setSentInvitations] =
    useState<SentInvitationView[]>(initialSent);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const isLeader = Boolean(team && team.leaderId === user.id);

  function fail(message: string) {
    setError(message);
    setNotice(null);
  }

  function succeed(message: string) {
    setNotice(message);
    setError(null);
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    const form = new FormData(event.currentTarget);
    const parsed = v.safeParse(createTeamSchema, {
      name: String(form.get("teamName") ?? ""),
    });
    if (!parsed.success) {
      fail(parsed.issues[0]?.message ?? "Nom d'équipe invalide.");
      return;
    }

    setBusy("create");
    try {
      const result = await createTeamFn({ data: { name: parsed.output.name } });
      if (!result.ok) {
        fail(result.error);
        return;
      }
      setTeam(result.team);
      setInvitations([]);
      succeed("Équipe créée. Vous en êtes le chef d'équipe.");
    } catch {
      fail("Une erreur est survenue. Veuillez réessayer.");
    } finally {
      setBusy(null);
    }
  }

  async function handleRename(name: string): Promise<boolean> {
    setError(null);
    setNotice(null);

    const parsed = v.safeParse(renameTeamSchema, { name });
    if (!parsed.success) {
      fail(parsed.issues[0]?.message ?? "Nom d'équipe invalide.");
      return false;
    }

    setBusy("rename");
    try {
      const result = await renameTeamFn({ data: { name: parsed.output.name } });
      if (!result.ok) {
        fail(result.error);
        return false;
      }
      setTeam(result.team);
      succeed("Le nom de l'équipe a été mis à jour.");
      return true;
    } catch {
      fail("Une erreur est survenue. Veuillez réessayer.");
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function handleRespond(invitationId: string, accept: boolean) {
    setError(null);
    setNotice(null);

    const parsed = v.safeParse(respondInvitationSchema, {
      invitationId,
      accept,
    });
    if (!parsed.success) {
      fail("Invitation invalide.");
      return;
    }

    setBusy(`respond:${invitationId}`);
    try {
      const result = await respondInvitationFn({ data: parsed.output });
      if (!result.ok) {
        fail(result.error);
        return;
      }
      setInvitations((current) =>
        current.filter((item) => item.id !== invitationId),
      );
      if (result.accepted && result.team) {
        setTeam(result.team);
        succeed(`Vous avez rejoint l'équipe « ${result.team.name} ».`);
      } else {
        succeed("Invitation refusée.");
      }
    } catch {
      fail("Une erreur est survenue. Veuillez réessayer.");
    } finally {
      setBusy(null);
    }
  }

  async function handleRemoveMember(member: TeamMemberView) {
    setError(null);
    setNotice(null);

    const parsed = v.safeParse(removeMemberSchema, { userId: member.id });
    if (!parsed.success) {
      fail("Membre invalide.");
      return;
    }

    setBusy(`remove:${member.id}`);
    try {
      const result = await removeMemberFn({ data: parsed.output });
      if (!result.ok) {
        fail(result.error);
        return;
      }
      setTeam(result.team);
      succeed(`${member.name} a été retiré(e) de l'équipe.`);
    } catch {
      fail("Une erreur est survenue. Veuillez réessayer.");
    } finally {
      setBusy(null);
    }
  }

  async function handleInvite(student: StudentCandidate) {
    setError(null);
    setNotice(null);

    const parsed = v.safeParse(inviteStudentSchema, { userId: student.id });
    if (!parsed.success) {
      fail("Étudiant invalide.");
      return;
    }

    setBusy(`invite:${student.id}`);
    try {
      const result = await inviteStudentFn({ data: parsed.output });
      if (!result.ok) {
        fail(result.error);
        return;
      }
      setSentInvitations(result.invitations);
      succeed(`Invitation envoyée à ${student.name}.`);
    } catch {
      fail("Une erreur est survenue. Veuillez réessayer.");
    } finally {
      setBusy(null);
    }
  }

  async function handleCancelInvitation(invitation: SentInvitationView) {
    setError(null);
    setNotice(null);

    setBusy(`cancel:${invitation.id}`);
    try {
      const result = await cancelInvitationFn({
        data: { invitationId: invitation.id },
      });
      if (!result.ok) {
        fail(result.error);
        return;
      }
      setSentInvitations(result.invitations);
      succeed(`Invitation à ${invitation.invitedUserName} annulée.`);
    } catch {
      fail("Une erreur est survenue. Veuillez réessayer.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-semibold text-foreground">Mon équipe</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Consultez votre équipe de PFE, son chef et ses membres.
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

      {team ? (
        <div className="mt-6 space-y-6">
          <TeamHeaderCard
            team={team}
            isLeader={isLeader}
            busy={busy}
            onRename={handleRename}
          />
          <MembersCard
            team={team}
            currentUser={user}
            isLeader={isLeader}
            busy={busy}
            onRemove={handleRemoveMember}
          />
          {isLeader && (
            <InviteCard
              team={team}
              sentInvitations={sentInvitations}
              busy={busy}
              onInvite={handleInvite}
              onCancel={handleCancelInvitation}
            />
          )}
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          <CreateTeamCard busy={busy === "create"} onCreate={handleCreate} />
          <ReceivedInvitations
            invitations={invitations}
            busy={busy}
            onRespond={handleRespond}
          />
        </div>
      )}

      {!team && invitations.length === 0 && (
        <p className="mt-4 text-xs text-muted-foreground">
          Vous n&apos;avez reçu aucune invitation pour le moment.
        </p>
      )}
    </div>
  );
}

function CreateTeamCard({
  busy,
  onCreate,
}: {
  busy: boolean;
  onCreate: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <section className={cardClass}>
      <div className="flex items-start gap-3">
        <UsersRound className="mt-0.5 size-6 shrink-0 text-primary" aria-hidden />
        <div>
          <h2 className="font-medium text-foreground">
            Vous n&apos;appartenez à aucune équipe
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Créez votre équipe de PFE pour commencer. Vous serez automatiquement
            enregistré comme chef d&apos;équipe, et les autres étudiants
            pourront vous y rejoindre.
          </p>
        </div>
      </div>

      <form onSubmit={onCreate} className="mt-5 space-y-4" noValidate>
        <div className="space-y-2">
          <label htmlFor="teamName" className="text-sm font-medium">
            Nom de l&apos;équipe
          </label>
          <input
            id="teamName"
            name="teamName"
            required
            maxLength={TEAM_NAME_MAX_LENGTH}
            placeholder="Ex. Équipe Alpha"
            className={inputClass}
            autoComplete="off"
          />
          <p className="text-xs text-muted-foreground">
            Entre 3 et {TEAM_NAME_MAX_LENGTH} caractères.
          </p>
        </div>

        <button type="submit" disabled={busy} className={primaryButtonClass}>
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {busy ? "Création…" : "Créer mon équipe"}
        </button>
      </form>
    </section>
  );
}

function TeamHeaderCard({
  team,
  isLeader,
  busy,
  onRename,
}: {
  team: TeamView;
  isLeader: boolean;
  busy: string | null;
  onRename: (name: string) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(team.name);
  const leader = team.members.find((m) => m.isLeader);
  const renaming = busy === "rename";

  async function submitRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ok = await onRename(name);
    if (ok) setEditing(false);
  }

  return (
    <section className={cardClass}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {editing ? (
            <form onSubmit={submitRename} className="flex flex-wrap items-center gap-2" noValidate>
              <label htmlFor="renameTeam" className="sr-only">
                Nouveau nom de l&apos;équipe
              </label>
              <input
                id="renameTeam"
                name="renameTeam"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={TEAM_NAME_MAX_LENGTH}
                className={`${inputClass} max-w-xs`}
                autoComplete="off"
              />
              <button
                type="submit"
                disabled={renaming}
                className={primaryButtonClass}
              >
                {renaming && (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                )}
                Enregistrer
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setName(team.name);
                }}
                disabled={renaming}
                className={secondaryButtonClass}
              >
                Annuler
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-semibold text-foreground">
                {team.name}
              </h2>
              {isLeader && (
                <button
                  type="button"
                  onClick={() => {
                    setName(team.name);
                    setEditing(true);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium text-foreground hover:bg-accent"
                >
                  <Pencil className="size-3.5" aria-hidden />
                  Modifier le nom
                </button>
              )}
            </div>
          )}
          <p className="mt-1 text-sm text-muted-foreground">
            Équipe de PFE · {team.memberCount} membre
            {team.memberCount > 1 ? "s" : ""} / {TEAM_MAX_MEMBERS}
          </p>
        </div>
        {isLeader && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
            <Crown className="size-3.5" aria-hidden />
            Chef d&apos;équipe
          </span>
        )}
      </div>

      <dl className="mt-5 grid gap-3 border-t border-border pt-4 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">Chef d&apos;équipe</dt>
          <dd className="font-medium text-foreground">
            {leader ? leader.name : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Membres</dt>
          <dd className="font-medium text-foreground">{team.memberCount}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Équipe créée le</dt>
          <dd className="font-medium text-foreground">
            {new Date(team.createdAt).toLocaleDateString("fr-FR")}
          </dd>
        </div>
      </dl>
    </section>
  );
}

function MembersCard({
  team,
  currentUser,
  isLeader,
  busy,
  onRemove,
}: {
  team: TeamView;
  currentUser: PublicUser;
  isLeader: boolean;
  busy: string | null;
  onRemove: (member: TeamMemberView) => Promise<void>;
}) {
  const [confirmMember, setConfirmMember] = useState<TeamMemberView | null>(
    null,
  );

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <h2 className="border-b border-border bg-muted/50 px-4 py-3 text-sm font-semibold text-foreground">
        Membres de l&apos;équipe
      </h2>
      <ul>
        {team.members.map((member) => (
          <MemberRow
            key={member.id}
            member={member}
            isCurrentUser={member.id === currentUser.id}
            canRemove={isLeader && !member.isLeader}
            removing={busy === `remove:${member.id}`}
            onRequestRemove={() => setConfirmMember(member)}
          />
        ))}
      </ul>

      {confirmMember && (
        <ConfirmRemoveDialog
          member={confirmMember}
          teamName={team.name}
          busy={busy === `remove:${confirmMember.id}`}
          onCancel={() => setConfirmMember(null)}
          onConfirm={async () => {
            const member = confirmMember;
            setConfirmMember(null);
            await onRemove(member);
          }}
        />
      )}
    </section>
  );
}

function MemberRow({
  member,
  isCurrentUser,
  canRemove,
  removing,
  onRequestRemove,
}: {
  member: TeamMemberView;
  isCurrentUser: boolean;
  canRemove: boolean;
  removing: boolean;
  onRequestRemove: () => void;
}) {
  const details = [
    member.studentNumber ? `Matricule ${member.studentNumber}` : null,
    member.program,
    member.level,
  ].filter((value): value is string => Boolean(value));

  return (
    <li className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3 last:border-0">
      <div>
        <p className="font-medium text-foreground">
          {member.name}
          {isCurrentUser && (
            <span className="ml-2 text-xs font-normal text-muted-foreground">
              (vous)
            </span>
          )}
        </p>
        <p className="text-sm text-muted-foreground">{member.email}</p>
        {details.length > 0 && (
          <p className="mt-0.5 text-xs text-muted-foreground">
            {details.join(" · ")}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2">
        {member.isLeader && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
            <Crown className="size-3.5" aria-hidden />
            Chef d&apos;équipe
          </span>
        )}
        {canRemove && (
          <button
            type="button"
            onClick={onRequestRemove}
            disabled={removing}
            className={smallDangerButtonClass}
          >
            {removing ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <UserMinus className="size-3.5" aria-hidden />
            )}
            Retirer
          </button>
        )}
      </div>
    </li>
  );
}

function ConfirmRemoveDialog({
  member,
  teamName,
  busy,
  onCancel,
  onConfirm,
}: {
  member: TeamMemberView;
  teamName: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="remove-member-title"
    >
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-lg">
        <h2
          id="remove-member-title"
          className="text-lg font-semibold text-foreground"
        >
          Retirer ce membre ?
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{member.name}</span>{" "}
          sera retiré(e) de l&apos;équipe « {teamName} ». Cette personne ne
          fera plus partie de l&apos;équipe et pourra être invitée à nouveau
          plus tard.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className={secondaryButtonClass}
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={dangerButtonClass}
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <UserMinus className="size-4" aria-hidden />
            )}
            Retirer le membre
          </button>
        </div>
      </div>
    </div>
  );
}

function InviteCard({
  team,
  sentInvitations,
  busy,
  onInvite,
  onCancel,
}: {
  team: TeamView;
  sentInvitations: SentInvitationView[];
  busy: string | null;
  onInvite: (student: StudentCandidate) => Promise<void>;
  onCancel: (invitation: SentInvitationView) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<StudentCandidate[]>([]);
  const [searched, setSearched] = useState(false);
  const [busySearch, setBusySearch] = useState(false);
  const full = team.memberCount >= TEAM_MAX_MEMBERS;

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = v.safeParse(searchStudentsSchema, { query });
    if (!parsed.success) {
      setResults([]);
      setSearched(true);
      return;
    }
    setBusySearch(true);
    try {
      const found = await searchStudentsFn({ data: parsed.output });
      setResults(found);
      setSearched(true);
    } finally {
      setBusySearch(false);
    }
  }

  return (
    <section className={cardClass}>
      <div className="flex items-start gap-3">
        <UserPlus className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
        <div>
          <h2 className="font-medium text-foreground">Inviter un étudiant</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Recherchez un étudiant sans équipe et envoyez-lui une invitation.
            Il devra l&apos;accepter pour rejoindre votre équipe.
          </p>
        </div>
      </div>

      {full ? (
        <p className="mt-4 rounded-md border border-border bg-accent px-3 py-2 text-sm text-accent-foreground">
          Votre équipe est complète ({team.memberCount}/{TEAM_MAX_MEMBERS}).
          Retirez un membre pour pouvoir inviter quelqu&apos;un d&apos;autre.
        </p>
      ) : (
        <>
          <form onSubmit={handleSearch} className="mt-4 flex flex-wrap gap-2" noValidate>
            <label htmlFor="studentSearch" className="sr-only">
              Rechercher un étudiant
            </label>
            <input
              id="studentSearch"
              name="studentSearch"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Nom, email ou matricule"
              maxLength={100}
              className={`${inputClass} flex-1`}
              autoComplete="off"
            />
            <button
              type="submit"
              disabled={busySearch}
              className={secondaryButtonClass}
            >
              {busySearch ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Search className="size-4" aria-hidden />
              )}
              Rechercher
            </button>
          </form>

          {searched && results.length === 0 && (
            <p className="mt-3 text-sm text-muted-foreground">
              Aucun étudiant disponible ne correspond à cette recherche.
            </p>
          )}

          {results.length > 0 && (
            <ul className="mt-3 divide-y divide-border rounded-md border border-border">
              {results.map((student) => {
                const details = [
                  student.studentNumber
                    ? `Matricule ${student.studentNumber}`
                    : null,
                  student.program,
                  student.level,
                ].filter((value): value is string => Boolean(value));
                const inviting = busy === `invite:${student.id}`;
                return (
                  <li
                    key={student.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-3 py-2"
                  >
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        {student.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {student.email}
                      </p>
                      {details.length > 0 && (
                        <p className="text-xs text-muted-foreground">
                          {details.join(" · ")}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onInvite(student)}
                      disabled={inviting}
                      className={primaryButtonClass}
                    >
                      {inviting ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                      ) : (
                        <UserPlus className="size-4" aria-hidden />
                      )}
                      Inviter
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {sentInvitations.length > 0 && (
        <div className="mt-5 border-t border-border pt-4">
          <h3 className="text-sm font-semibold text-foreground">
            Invitations envoyées
          </h3>
          <ul className="mt-2 divide-y divide-border rounded-md border border-border">
            {sentInvitations.map((invitation) => {
              const cancelling = busy === `cancel:${invitation.id}`;
              return (
                <li
                  key={invitation.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-3 py-2"
                >
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      {invitation.invitedUserName}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {invitation.invitedUserEmail} · en attente de réponse
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCancel(invitation)}
                    disabled={cancelling}
                    className={secondaryButtonClass}
                  >
                    {cancelling ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <X className="size-4" aria-hidden />
                    )}
                    Annuler
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

function ReceivedInvitations({
  invitations,
  busy,
  onRespond,
}: {
  invitations: ReceivedInvitationView[];
  busy: string | null;
  onRespond: (invitationId: string, accept: boolean) => Promise<void>;
}) {
  if (invitations.length === 0) return null;

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <h2 className="border-b border-border bg-muted/50 px-4 py-3 text-sm font-semibold text-foreground">
        Invitations reçues
      </h2>
      <ul>
        {invitations.map((invitation) => {
          const responding = busy === `respond:${invitation.id}`;
          return (
            <li
              key={invitation.id}
              className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 last:border-0"
            >
              <div>
                <p className="font-medium text-foreground">
                  {invitation.teamName}
                </p>
                <p className="text-sm text-muted-foreground">
                  Invitation de {invitation.leaderName} ·{" "}
                  {new Date(invitation.createdAt).toLocaleDateString("fr-FR")}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRespond(invitation.id, true)}
                  disabled={responding}
                  className={primaryButtonClass}
                >
                  {responding ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Check className="size-4" aria-hidden />
                  )}
                  Accepter
                </button>
                <button
                  type="button"
                  onClick={() => onRespond(invitation.id, false)}
                  disabled={responding}
                  className={secondaryButtonClass}
                >
                  <X className="size-4" aria-hidden />
                  Refuser
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
