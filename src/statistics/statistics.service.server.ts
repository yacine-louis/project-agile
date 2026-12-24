import { asc, eq, inArray } from "drizzle-orm";
import {
  assertPermission,
  ForbiddenError,
  UnauthorizedError,
} from "~/auth/authorize.server";
import { hasPermission } from "~/auth/permissions";
import type { PublicUser } from "~/auth/roles";
import type { DB } from "~/db/client";
import {
  assignments,
  subjects,
  teamInvitations,
  teamMembers,
  teams,
  users,
} from "~/db/schema";
import { listAssignments } from "~/assignments/assignments.service.server";
import { ASSIGNMENT_STATUS_LABELS } from "~/assignments/assignment.constants";
import { listGraduations } from "~/graduations/graduations.service.server";
import {
  GRADUATION_RESULT_LABELS,
  GRADUATION_STATUS_LABELS,
} from "~/graduations/graduation.constants";
import { listProjects } from "~/projects/projects.service.server";
import {
  PROGRESS_STATE_LABELS,
  type ProjectSummaryDTO,
} from "~/projects/project.constants";
import {
  listOwnSubjects,
  listSubmittedSubjects,
} from "~/subjects/subjects.service.server";
import { SUBJECT_STATUS_LABELS } from "~/subjects/subject.constants";
import type {
  ExportResultDTO,
  ExportRow,
  ExportTable,
  StatisticsAssignmentStats,
  StatisticsDTO,
  StatisticsFilters,
  StatisticsTeamStats,
  SupervisorWorkloadItem,
} from "./statistics.constants";
import {
  buildExportFileName,
  buildFilterOptions,
  filterAssignments,
  filterDefenses,
  filterProjects,
  filterSubjects,
  isStatisticsFilterActive,
  serializeExportTable,
  summarizeAssignmentStatistics,
  summarizeDefenseStatistics,
  summarizeProjectStatistics,
  summarizeSubjectStatistics,
  summarizeTeams,
  type DefenseAssignmentMeta,
} from "./statistics.logic";
import type { ExportDataInput } from "./statistics.schemas";

/**
 * Module 6 — statistics and authorized exports.
 *
 * Statistics:
 * - `statistics:read` (PFE manager) sees all subjects, teams, assignments,
 *   ongoing PFE projects and defenses.
 * - `statistics:readSupervised` (supervisor) sees only their own subject
 *   proposals and the supervised projects / accessible defenses returned by
 *   the existing scoped Module 4–5 read services.
 *
 * Exports:
 * - `exports:generate` is required (PFE manager). Every dataset is built from
 *   the permission-filtered Module 2–5 read services, so rows still follow
 *   project/graduation ownership rules. Published results are only included
 *   once the defense status is `published`.
 */

interface TeamMemberRecord {
  userId: string;
  name: string;
  email: string;
  studentNumber: string | null;
}

interface TeamRecord {
  id: string;
  name: string;
  leaderName: string;
  createdAt: string;
  members: TeamMemberRecord[];
  pendingInvitationCount: number;
}

async function fetchTeamRecords(db: DB): Promise<TeamRecord[]> {
  const teamRows = await db
    .select({
      id: teams.id,
      name: teams.name,
      createdAt: teams.createdAt,
    })
    .from(teams)
    .orderBy(asc(teams.name));
  const memberRows = await db
    .select({
      teamId: teamMembers.teamId,
      userId: teamMembers.userId,
      role: teamMembers.role,
      name: users.name,
      email: users.email,
      studentNumber: users.studentNumber,
    })
    .from(teamMembers)
    .innerJoin(users, eq(teamMembers.userId, users.id))
    .orderBy(asc(teamMembers.joinedAt));
  const invitationRows = await db
    .select({ teamId: teamInvitations.teamId })
    .from(teamInvitations)
    .where(eq(teamInvitations.status, "pending"));

  const membersByTeam = new Map<
    string,
    { member: TeamMemberRecord; role: "leader" | "member" }[]
  >();
  for (const row of memberRows) {
    const list = membersByTeam.get(row.teamId) ?? [];
    list.push({
      role: row.role,
      member: {
        userId: row.userId,
        name: row.name,
        email: row.email,
        studentNumber: row.studentNumber,
      },
    });
    membersByTeam.set(row.teamId, list);
  }
  const pendingByTeam = new Map<string, number>();
  for (const row of invitationRows) {
    pendingByTeam.set(row.teamId, (pendingByTeam.get(row.teamId) ?? 0) + 1);
  }

  return teamRows.map((team) => {
    const entries = membersByTeam.get(team.id) ?? [];
    const leader = entries.find((entry) => entry.role === "leader");
    return {
      id: team.id,
      name: team.name,
      leaderName: leader?.member.name ?? entries[0]?.member.name ?? "",
      createdAt: team.createdAt.toISOString(),
      members: entries.map((entry) => entry.member),
      pendingInvitationCount: pendingByTeam.get(team.id) ?? 0,
    };
  });
}

async function fetchDefenseAssignmentMeta(
  db: DB,
  assignmentIds: readonly string[],
): Promise<Map<string, DefenseAssignmentMeta>> {
  const uniqueIds = Array.from(new Set(assignmentIds));
  if (uniqueIds.length === 0) return new Map();
  const rows = await db
    .select({
      id: assignments.id,
      domain: subjects.domain,
      specialization: subjects.specialization,
      supervisorId: assignments.supervisorId,
    })
    .from(assignments)
    .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
    .where(inArray(assignments.id, uniqueIds));
  return new Map(
    rows.map((row) => [
      row.id,
      {
        domain: row.domain,
        specialization: row.specialization,
        supervisorId: row.supervisorId,
      },
    ]),
  );
}

function teamRecordFromProject(project: ProjectSummaryDTO): TeamRecord {
  return {
    id: project.teamId,
    name: project.teamName,
    leaderName: project.members[0]?.name ?? "",
    createdAt: project.assignedAt,
    members: project.members.map((member) => ({
      userId: member.userId,
      name: member.name,
      email: member.email,
      studentNumber: member.studentNumber,
    })),
    pendingInvitationCount: 0,
  };
}

async function getManagerStatistics(
  db: DB,
  user: PublicUser,
  filters: StatisticsFilters,
): Promise<StatisticsDTO> {
  const [allSubjects, allAssignments, allProjects, allDefenses, teamRecords] =
    await Promise.all([
      listSubmittedSubjects(db, user),
      listAssignments(db, user),
      listProjects(db, user),
      listGraduations(db, user),
      fetchTeamRecords(db),
    ]);

  const assignmentMetaById = new Map<string, DefenseAssignmentMeta>(
    allAssignments.map((assignment) => [
      assignment.id,
      {
        domain: assignment.subjectDomain,
        specialization: assignment.subjectSpecialization,
        supervisorId: assignment.supervisorId,
      },
    ]),
  );
  const projectStateByAssignmentId = new Map(
    allProjects.map((project) => [project.id, project.state]),
  );

  const subjects = filterSubjects(allSubjects, filters);
  const assignments = filterAssignments(allAssignments, filters);
  const projects = filterProjects(allProjects, filters);
  const defenses = filterDefenses(
    allDefenses,
    filters,
    assignmentMetaById,
    projectStateByAssignmentId,
  );

  const assignmentTeamIds = new Set(
    allAssignments.map((assignment) => assignment.teamId),
  );
  let filteredTeams: TeamRecord[];
  if (isStatisticsFilterActive(filters)) {
    const matchingAssignmentTeamIds = new Set(
      assignments
        .filter(
          (assignment) =>
            !filters.state ||
            projectStateByAssignmentId.get(assignment.id) === filters.state,
        )
        .map((assignment) => assignment.teamId),
    );
    filteredTeams = teamRecords.filter((team) =>
      matchingAssignmentTeamIds.has(team.id),
    );
  } else {
    filteredTeams = teamRecords;
  }

  const teamStats: StatisticsTeamStats = summarizeTeams(
    filteredTeams.map((team) => ({
      id: team.id,
      memberCount: team.members.length,
      pendingInvitationCount: team.pendingInvitationCount,
    })),
    assignmentTeamIds,
  );

  return {
    scope: "all",
    filters,
    filterOptions: buildFilterOptions({
      subjects: allSubjects,
      assignments: allAssignments,
      projects: allProjects,
      defenses: allDefenses,
      assignmentMetaById,
    }),
    subjectStats: summarizeSubjectStatistics(subjects),
    teamStats,
    assignmentStats: summarizeAssignmentStatistics(assignments),
    projectStats: summarizeProjectStatistics(projects),
    defenseStats: summarizeDefenseStatistics(defenses),
    subjects,
    assignments,
    projects,
    defenses,
  };
}

async function getSupervisorStatistics(
  db: DB,
  user: PublicUser,
  filters: StatisticsFilters,
): Promise<StatisticsDTO> {
  assertPermission(user, "statistics:readSupervised");

  const [allSubjects, allProjects, allDefenses] = await Promise.all([
    listOwnSubjects(db, user),
    listProjects(db, user),
    listGraduations(db, user),
  ]);

  // Metadata for defenses the supervisor can access (supervised or jury).
  // Only ids already returned by the scoped `listGraduations` are queried.
  const metaById = await fetchDefenseAssignmentMeta(
    db,
    allDefenses.map((defense) => defense.projectId),
  );
  for (const project of allProjects) {
    metaById.set(project.id, {
      domain: project.subjectDomain,
      specialization: project.subjectSpecialization,
      supervisorId: project.supervisorId,
    });
  }
  const projectStateByAssignmentId = new Map(
    allProjects.map((project) => [project.id, project.state]),
  );

  const subjects = filterSubjects(allSubjects, filters);
  const projects = filterProjects(allProjects, filters);
  const defenses = filterDefenses(
    allDefenses,
    filters,
    metaById,
    projectStateByAssignmentId,
  );

  const teamRecords: TeamRecord[] = [];
  const seenTeamIds = new Set<string>();
  for (const project of projects) {
    if (seenTeamIds.has(project.teamId)) continue;
    seenTeamIds.add(project.teamId);
    teamRecords.push(teamRecordFromProject(project));
  }
  const assignedTeamIds = new Set(projects.map((project) => project.teamId));
  const teamStats = summarizeTeams(
    teamRecords.map((team) => ({
      id: team.id,
      memberCount: team.members.length,
      pendingInvitationCount: team.pendingInvitationCount,
    })),
    assignedTeamIds,
  );

  const workload: SupervisorWorkloadItem[] =
    projects.length > 0
      ? [
          {
            supervisorId: user.id,
            supervisorName: user.name,
            count: projects.length,
            activeCount: projects.filter((project) => project.supervisorId)
              .length,
          },
        ]
      : [];
  const assignmentStats: StatisticsAssignmentStats = {
    total: projects.length,
    active: projects.filter((project) => project.supervisorId !== null).length,
    awaitingSupervisor: projects.filter(
      (project) => project.supervisorId === null,
    ).length,
    supervisorWorkload: workload,
  };

  return {
    scope: "supervised",
    filters,
    filterOptions: buildFilterOptions({
      subjects: allSubjects,
      assignments: [],
      projects: allProjects,
      defenses: allDefenses,
      assignmentMetaById: metaById,
    }),
    subjectStats: summarizeSubjectStatistics(subjects),
    teamStats,
    assignmentStats,
    projectStats: summarizeProjectStatistics(projects),
    defenseStats: summarizeDefenseStatistics(defenses),
    subjects,
    assignments: [],
    projects,
    defenses,
  };
}

/** Role-scoped statistics for the connected user. */
export async function getStatistics(
  db: DB,
  actor: PublicUser | null,
  filters: StatisticsFilters,
): Promise<StatisticsDTO> {
  if (!actor) throw new UnauthorizedError();
  if (hasPermission(actor.role, "statistics:read")) {
    return getManagerStatistics(db, actor, filters);
  }
  if (hasPermission(actor.role, "statistics:readSupervised")) {
    return getSupervisorStatistics(db, actor, filters);
  }
  throw new ForbiddenError(
    "Accès refusé : vous n'êtes pas autorisé à consulter les statistiques.",
  );
}

/* -------------------------------------------------------------------------- */
/* Authorized exports                                                          */
/* -------------------------------------------------------------------------- */

function table(
  columns: ExportTable["columns"],
  rows: ExportRow[],
): ExportTable {
  return { columns, rows };
}

const memberLabel = (members: readonly TeamMemberRecord[]): string =>
  members
    .map(
      (member) =>
        `${member.name} <${member.email}>${
          member.studentNumber ? ` #${member.studentNumber}` : ""
        }`,
    )
    .join("; ");

async function buildExportTable(
  db: DB,
  user: PublicUser,
  input: ExportDataInput,
): Promise<ExportTable> {
  const filters = input.filters;
  switch (input.dataset) {
    case "subjects": {
      const list = filterSubjects(
        await listSubmittedSubjects(db, user),
        filters,
      );
      return table(
        [
          { key: "title", label: "Titre" },
          { key: "domain", label: "Domaine" },
          { key: "specialization", label: "Spécialisation" },
          { key: "status", label: "Statut" },
          { key: "published", label: "Publié" },
          { key: "availablePlaces", label: "Places disponibles" },
          { key: "proposerName", label: "Proposé par" },
          { key: "proposerEmail", label: "Email proposant" },
          { key: "supervisorName", label: "Encadrant proposé" },
          { key: "validatorName", label: "Validé par" },
          { key: "validatedAt", label: "Validé le" },
          { key: "publishedAt", label: "Publié le" },
          { key: "createdAt", label: "Créé le" },
        ],
        list.map((subject) => ({
          title: subject.title,
          domain: subject.domain,
          specialization: subject.specialization,
          status: SUBJECT_STATUS_LABELS[subject.status],
          published: subject.published ? "Oui" : "Non",
          availablePlaces: subject.availablePlaces,
          proposerName: subject.proposerName,
          proposerEmail: subject.proposerEmail,
          supervisorName: subject.supervisorName,
          validatorName: subject.validatorName,
          validatedAt: subject.validatedAt,
          publishedAt: subject.publishedAt,
          createdAt: subject.createdAt,
        })),
      );
    }
    case "teams": {
      // Listing every team requires the manager allocation permission in
      // addition to the export permission.
      assertPermission(user, "assignments:manage");
      const [allAssignments, teamRecords, allProjects] = await Promise.all([
        listAssignments(db, user),
        fetchTeamRecords(db),
        filters.state ? listProjects(db, user) : Promise.resolve([]),
      ]);
      const projectStateById = new Map(
        allProjects.map((project) => [project.id, project.state]),
      );
      const assignmentByTeam = new Map(
        allAssignments.map((assignment) => [assignment.teamId, assignment]),
      );
      const allowedAssignments = new Set(
        filterAssignments(allAssignments, filters)
          .filter(
            (assignment) =>
              !filters.state ||
              projectStateById.get(assignment.id) === filters.state,
          )
          .map((assignment) => assignment.teamId),
      );
      const teamsToExport = isStatisticsFilterActive(filters)
        ? teamRecords.filter((team) => allowedAssignments.has(team.id))
        : teamRecords;
      return table(
        [
          { key: "name", label: "Équipe" },
          { key: "leaderName", label: "Chef d'équipe" },
          { key: "members", label: "Membres" },
          { key: "memberCount", label: "Nombre de membres" },
          { key: "pendingInvitations", label: "Invitations en attente" },
          { key: "subjectTitle", label: "Sujet affecté" },
          { key: "supervisorName", label: "Encadrant" },
          { key: "assignmentStatus", label: "Statut de l'affectation" },
          { key: "assignedAt", label: "Affectée le" },
        ],
        teamsToExport.map((team) => {
          const assignment = assignmentByTeam.get(team.id);
          return {
            name: team.name,
            leaderName: team.leaderName,
            members: memberLabel(team.members),
            memberCount: team.members.length,
            pendingInvitations: team.pendingInvitationCount,
            subjectTitle: assignment?.subjectTitle ?? null,
            supervisorName: assignment?.supervisorName ?? null,
            assignmentStatus: assignment
              ? ASSIGNMENT_STATUS_LABELS[assignment.status]
              : null,
            assignedAt: assignment?.assignedAt ?? null,
          };
        }),
      );
    }
    case "assignments": {
      const list = filterAssignments(
        await listAssignments(db, user),
        filters,
      );
      return table(
        [
          { key: "teamName", label: "Équipe" },
          { key: "members", label: "Membres" },
          { key: "subjectTitle", label: "Sujet" },
          { key: "subjectDomain", label: "Domaine" },
          { key: "subjectSpecialization", label: "Spécialisation" },
          { key: "supervisorName", label: "Encadrant" },
          { key: "supervisorEmail", label: "Email encadrant" },
          { key: "status", label: "Statut" },
          { key: "assignedByName", label: "Affecté par" },
          { key: "assignedAt", label: "Affecté le" },
          { key: "supervisorAssignedAt", label: "Encadrant affecté le" },
        ],
        list.map((assignment) => ({
          teamName: assignment.teamName,
          members: memberLabel(assignment.members),
          subjectTitle: assignment.subjectTitle,
          subjectDomain: assignment.subjectDomain,
          subjectSpecialization: assignment.subjectSpecialization,
          supervisorName: assignment.supervisorName,
          supervisorEmail: assignment.supervisorEmail,
          status: ASSIGNMENT_STATUS_LABELS[assignment.status],
          assignedByName: assignment.assignedByName,
          assignedAt: assignment.assignedAt,
          supervisorAssignedAt: assignment.supervisorAssignedAt,
        })),
      );
    }
    case "projects": {
      const list = filterProjects(await listProjects(db, user), filters);
      return table(
        [
          { key: "subjectTitle", label: "Sujet" },
          { key: "subjectDomain", label: "Domaine" },
          { key: "subjectSpecialization", label: "Spécialisation" },
          { key: "teamName", label: "Équipe" },
          { key: "members", label: "Membres" },
          { key: "supervisorName", label: "Encadrant" },
          { key: "state", label: "État d'avancement" },
          { key: "progressPercent", label: "Avancement (%)" },
          { key: "completedMilestoneCount", label: "Jalons terminés" },
          { key: "milestoneCount", label: "Jalons totaux" },
          { key: "overdueMilestoneCount", label: "Jalons en retard" },
          { key: "nextDeadline", label: "Prochaine échéance" },
          { key: "pendingReviewCount", label: "Livrables à valider" },
          { key: "pendingMeetingCount", label: "Rendez-vous en attente" },
          {
            key: "unaddressedCommentCount",
            label: "Commentaires à traiter",
          },
        ],
        list.map((project) => ({
          subjectTitle: project.subjectTitle,
          subjectDomain: project.subjectDomain,
          subjectSpecialization: project.subjectSpecialization,
          teamName: project.teamName,
          members: memberLabel(project.members),
          supervisorName: project.supervisorName,
          state: PROGRESS_STATE_LABELS[project.state],
          progressPercent: project.progressPercent,
          completedMilestoneCount: project.completedMilestoneCount,
          milestoneCount: project.milestoneCount,
          overdueMilestoneCount: project.overdueMilestoneCount,
          nextDeadline: project.nextDeadline,
          pendingReviewCount: project.pendingReviewCount,
          pendingMeetingCount: project.pendingMeetingCount,
          unaddressedCommentCount: project.unaddressedCommentCount,
        })),
      );
    }
    case "defenses":
    case "results": {
      const allDefenses = await listGraduations(db, user);
      const metaById = await fetchDefenseAssignmentMeta(
        db,
        allDefenses.map((defense) => defense.projectId),
      );
      const allProjects = filters.state ? await listProjects(db, user) : [];
      for (const project of allProjects) {
        metaById.set(project.id, {
          domain: project.subjectDomain,
          specialization: project.subjectSpecialization,
          supervisorId: project.supervisorId,
        });
      }
      const projectStateByAssignmentId = new Map(
        allProjects.map((project) => [project.id, project.state]),
      );
      let defenses = filterDefenses(
        allDefenses,
        filters,
        metaById,
        projectStateByAssignmentId,
      );
      if (input.dataset === "results") {
        // Only published results may leave the platform.
        defenses = defenses.filter((defense) => defense.status === "published");
        return table(
          [
            { key: "subjectTitle", label: "Sujet" },
            { key: "teamName", label: "Équipe" },
            { key: "members", label: "Membres" },
            { key: "supervisorName", label: "Encadrant" },
            { key: "scheduledAt", label: "Soutenance" },
            { key: "room", label: "Salle" },
            { key: "juryCount", label: "Membres du jury" },
            { key: "averageScore", label: "Moyenne (/20)" },
            { key: "result", label: "Résultat" },
            { key: "publishedAt", label: "Publié le" },
          ],
          defenses.map((defense) => ({
            subjectTitle: defense.subjectTitle,
            teamName: defense.teamName,
            members: memberLabel(defense.members),
            supervisorName: defense.supervisorName,
            scheduledAt: defense.scheduledAt,
            room: defense.room,
            juryCount: defense.juryCount,
            averageScore: defense.averageScore,
            result: defense.result
              ? GRADUATION_RESULT_LABELS[defense.result]
              : null,
            publishedAt: defense.publishedAt,
          })),
        );
      }
      return table(
        [
          { key: "subjectTitle", label: "Sujet" },
          { key: "teamName", label: "Équipe" },
          { key: "members", label: "Membres" },
          { key: "supervisorName", label: "Encadrant" },
          { key: "status", label: "Statut" },
          { key: "submittedAt", label: "Dossier déposé le" },
          { key: "verifiedAt", label: "Dossier vérifié le" },
          { key: "scheduledAt", label: "Soutenance" },
          { key: "durationMinutes", label: "Durée (minutes)" },
          { key: "room", label: "Salle" },
          { key: "juryCount", label: "Membres du jury" },
          { key: "evaluationCount", label: "Évaluations reçues" },
          { key: "averageScore", label: "Moyenne (/20)" },
          { key: "result", label: "Résultat publié" },
          { key: "publishedAt", label: "Résultats publiés le" },
        ],
        defenses.map((defense) => ({
          subjectTitle: defense.subjectTitle,
          teamName: defense.teamName,
          members: memberLabel(defense.members),
          supervisorName: defense.supervisorName,
          status: GRADUATION_STATUS_LABELS[defense.status],
          submittedAt: defense.submittedAt,
          verifiedAt: defense.verifiedAt,
          scheduledAt: defense.scheduledAt,
          durationMinutes: defense.durationMinutes,
          room: defense.room,
          juryCount: defense.juryCount,
          evaluationCount: defense.evaluationCount,
          averageScore: defense.averageScore,
          result: defense.result
            ? GRADUATION_RESULT_LABELS[defense.result]
            : null,
          publishedAt: defense.publishedAt,
        })),
      );
    }
  }
}

const MIME_TYPES = {
  csv: "text/csv;charset=utf-8",
  json: "application/json;charset=utf-8",
} as const;

/** Export an authorized dataset as CSV or JSON (manager). */
export async function exportAuthorizedData(
  db: DB,
  actor: PublicUser | null,
  input: ExportDataInput,
): Promise<ExportResultDTO> {
  const user = assertPermission(actor, "exports:generate");
  const exportTable = await buildExportTable(db, user, input);
  const content = serializeExportTable(exportTable, input.format);
  return {
    dataset: input.dataset,
    format: input.format,
    fileName: buildExportFileName(input.dataset, input.format),
    mimeType: MIME_TYPES[input.format],
    content,
    rowCount: exportTable.rows.length,
  };
}
