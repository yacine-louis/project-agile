import { and, desc, eq, inArray, isNull, lte, ne } from "drizzle-orm";
import { assertPermission } from "~/auth/authorize.server";
import { hasPermission } from "~/auth/permissions";
import type { PublicUser } from "~/auth/roles";
import type { DB } from "~/db/client";
import {
  assignments,
  graduations,
  graduationJuryMembers,
  notifications,
  projectMilestones,
  subjects,
  teamMembers,
  teams,
} from "~/db/schema";
import {
  NOTIFICATION_LIMITS,
  type NotificationAction,
  type NotificationDTO,
  type NotificationListDTO,
  type NotificationType,
} from "./notification.constants";
import { classifyDeadline, deadlineDedupeKey } from "./notifications.logic";
import type { MarkNotificationReadInput } from "./notifications.schemas";

/**
 * Module 6 — in-app notifications data access + delivery.
 *
 * Triggering services call `notifyUsersSync` inside their own transaction so
 * a notification is only created when the related action succeeds. Every
 * read/write endpoint enforces `notifications:readOwn` and scopes rows to the
 * connected user's id.
 */

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type NotificationWriter = Pick<DB, "select" | "insert">;
type NotificationRow = typeof notifications.$inferSelect;

export interface NotificationPayload {
  type: NotificationType;
  title: string;
  body: string;
  link: string;
  dedupeKey?: string | null;
}

/**
 * Deliver one notification to each distinct concerned user. When a
 * `dedupeKey` is given, a user who already received that key is skipped
 * (used for recurring deadline reminders).
 */
export function notifyUsersSync(
  writer: NotificationWriter,
  userIds: readonly (string | null | undefined)[],
  payload: NotificationPayload,
  now: Date = new Date(),
): number {
  const recipients = Array.from(
    new Set(userIds.filter((id): id is string => typeof id === "string" && id.length > 0)),
  );
  const dedupeKey = payload.dedupeKey ?? null;
  let inserted = 0;

  for (const userId of recipients) {
    if (dedupeKey) {
      const existing = writer
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(
            eq(notifications.userId, userId),
            eq(notifications.dedupeKey, dedupeKey),
          ),
        )
        .limit(1)
        .all();
      if (existing.length > 0) continue;
    }
    writer
      .insert(notifications)
      .values({
        id: crypto.randomUUID(),
        userId,
        type: payload.type,
        title: payload.title,
        body: payload.body,
        link: payload.link,
        dedupeKey,
        readAt: null,
        createdAt: now,
      })
      .run();
    inserted += 1;
  }
  return inserted;
}

function toNotificationDTO(row: NotificationRow): NotificationDTO {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    link: row.link,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function formatDeadline(date: Date): string {
  return date.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });
}

interface ProjectLabelRow {
  id: string;
  teamName: string;
  subjectTitle: string;
}

function relevantProjectRowsSync(
  tx: Tx,
  actor: PublicUser,
): ProjectLabelRow[] {
  const base = () =>
    tx
      .select({
        id: assignments.id,
        teamName: teams.name,
        subjectTitle: subjects.title,
      })
      .from(assignments)
      .innerJoin(teams, eq(assignments.teamId, teams.id))
      .innerJoin(subjects, eq(assignments.subjectId, subjects.id));

  if (hasPermission(actor.role, "projects:readAll")) {
    return base().all();
  }

  const rows: ProjectLabelRow[] = [];
  if (hasPermission(actor.role, "projects:readOwn")) {
    const teamIds = tx
      .select({ teamId: teamMembers.teamId })
      .from(teamMembers)
      .where(eq(teamMembers.userId, actor.id))
      .all()
      .map((row) => row.teamId);
    if (teamIds.length > 0) {
      rows.push(...base().where(inArray(assignments.teamId, teamIds)).all());
    }
  }
  if (hasPermission(actor.role, "projects:readSupervised")) {
    rows.push(
      ...base().where(eq(assignments.supervisorId, actor.id)).all(),
    );
  }
  return Array.from(new Map(rows.map((row) => [row.id, row])).values());
}

/**
 * Generate due-soon / overdue reminder notifications for the actor's own
 * projects and upcoming defenses. Idempotent thanks to deterministic dedupe
 * keys; called lazily when the user consults their notifications or badge.
 */
function ensureDeadlineNotificationsSync(
  tx: Tx,
  actor: PublicUser,
  now: Date,
): void {
  const projects = relevantProjectRowsSync(tx, actor);
  const projectById = new Map(projects.map((row) => [row.id, row]));

  if (projectById.size > 0) {
    const windowEnd = new Date(
      now.getTime() + NOTIFICATION_LIMITS.deadlineWindowDays * 24 * 60 * 60 * 1000,
    );
    const milestones = tx
      .select({
        id: projectMilestones.id,
        assignmentId: projectMilestones.assignmentId,
        title: projectMilestones.title,
        dueAt: projectMilestones.dueAt,
      })
      .from(projectMilestones)
      .where(
        and(
          inArray(projectMilestones.assignmentId, Array.from(projectById.keys())),
          ne(projectMilestones.status, "completed"),
          lte(projectMilestones.dueAt, windowEnd),
        ),
      )
      .all();

    for (const milestone of milestones) {
      const project = projectById.get(milestone.assignmentId);
      if (!project) continue;
      const kind = classifyDeadline(milestone.dueAt, now);
      if (!kind) continue;
      const type: NotificationType =
        kind === "overdue" ? "milestone_overdue" : "milestone_due_soon";
      const label = kind === "overdue" ? "Échéance dépassée" : "Échéance proche";
      notifyUsersSync(
        tx,
        [actor.id],
        {
          type,
          title: `${label} : ${milestone.title}`,
          body: `Le jalon « ${milestone.title} » du projet « ${project.subjectTitle} » (équipe ${project.teamName}) ${
            kind === "overdue" ? "était prévu le" : "arrive à échéance le"
          } ${formatDeadline(milestone.dueAt)}.`,
          link: `/dashboard/projects/${project.id}`,
          dedupeKey: deadlineDedupeKey(type, milestone.id),
        },
        now,
      );
    }
  }

  // Upcoming defenses = deadline reminder for team, supervisor, jury & manager.
  const windowEnd = new Date(
    now.getTime() + NOTIFICATION_LIMITS.deadlineWindowDays * 24 * 60 * 60 * 1000,
  );
  const graduationRows = tx
    .select({
      id: graduations.id,
      assignmentId: graduations.assignmentId,
      scheduledAt: graduations.scheduledAt,
      room: graduations.room,
      teamName: teams.name,
      subjectTitle: subjects.title,
    })
    .from(graduations)
    .innerJoin(assignments, eq(graduations.assignmentId, assignments.id))
    .innerJoin(teams, eq(assignments.teamId, teams.id))
    .innerJoin(subjects, eq(assignments.subjectId, subjects.id))
    .where(eq(graduations.status, "scheduled"))
    .all();

  if (graduationRows.length === 0) return;

  const juryGraduationIds = new Set(
    tx
      .select({ graduationId: graduationJuryMembers.graduationId })
      .from(graduationJuryMembers)
      .where(eq(graduationJuryMembers.userId, actor.id))
      .all()
      .map((row) => row.graduationId),
  );
  const canSeeAll = hasPermission(actor.role, "projects:readAll");

  for (const row of graduationRows) {
    if (!row.scheduledAt) continue;
    const related =
      canSeeAll ||
      projectById.has(row.assignmentId) ||
      juryGraduationIds.has(row.id);
    if (!related) continue;
    const kind = classifyDeadline(row.scheduledAt, now);
    if (kind !== "due_soon") continue;
    notifyUsersSync(
      tx,
      [actor.id],
      {
        type: "graduation_upcoming",
        title: `Soutenance imminente : ${row.subjectTitle}`,
        body: `La soutenance de l'équipe ${row.teamName} pour « ${row.subjectTitle} » est prévue le ${formatDeadline(row.scheduledAt)}${
          row.room ? ` en salle ${row.room}` : ""
        }.`,
        link: `/dashboard/graduations/${row.id}`,
        dedupeKey: deadlineDedupeKey("graduation_upcoming", row.id),
      },
      now,
    );
  }
}

/** Consult the connected user's notifications (newest first). */
export async function listNotifications(
  db: DB,
  actor: PublicUser | null,
  options: { now?: Date; limit?: number } = {},
): Promise<NotificationListDTO> {
  const user = assertPermission(actor, "notifications:readOwn");
  const now = options.now ?? new Date();
  const limit = options.limit ?? NOTIFICATION_LIMITS.listLimit;

  db.transaction((tx) => ensureDeadlineNotificationsSync(tx, user, now));

  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, user.id))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);

  const unread = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, user.id),
        isNull(notifications.readAt),
      ),
    );

  return {
    notifications: rows.map(toNotificationDTO),
    unreadCount: unread.length,
  };
}

/** Lightweight unread count for the header badge; also syncs reminders. */
export async function getUnreadNotificationCount(
  db: DB,
  actor: PublicUser | null,
  options: { now?: Date } = {},
): Promise<number> {
  const user = assertPermission(actor, "notifications:readOwn");
  const now = options.now ?? new Date();
  db.transaction((tx) => ensureDeadlineNotificationsSync(tx, user, now));
  const unread = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, user.id),
        isNull(notifications.readAt),
      ),
    );
  return unread.length;
}

/** Mark one of the connected user's notifications as read. */
export async function markNotificationRead(
  db: DB,
  actor: PublicUser | null,
  input: MarkNotificationReadInput,
): Promise<NotificationAction> {
  const user = assertPermission(actor, "notifications:readOwn");
  const rows = await db
    .select({ id: notifications.id, userId: notifications.userId, readAt: notifications.readAt })
    .from(notifications)
    .where(eq(notifications.id, input.notificationId))
    .limit(1);
  const row = rows[0];
  if (!row || row.userId !== user.id) {
    return { ok: false, error: "Notification introuvable." };
  }
  if (row.readAt) return { ok: true };
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.id, row.id),
        eq(notifications.userId, user.id),
      ),
    );
  return { ok: true };
}

/** Mark every unread notification of the connected user as read. */
export async function markAllNotificationsRead(
  db: DB,
  actor: PublicUser | null,
): Promise<NotificationAction> {
  const user = assertPermission(actor, "notifications:readOwn");
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.userId, user.id),
        isNull(notifications.readAt),
      ),
    );
  return { ok: true };
}
