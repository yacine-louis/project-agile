import { NOTIFICATION_LIMITS } from "./notification.constants";

export type DeadlineStatus = "overdue" | "due_soon" | null;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Classify a deadline relative to `now`:
 * - `overdue` when it is already in the past;
 * - `due_soon` when it falls within the reminder window;
 * - `null` otherwise.
 */
export function classifyDeadline(
  dueAt: Date,
  now: Date = new Date(),
  windowDays: number = NOTIFICATION_LIMITS.deadlineWindowDays,
): DeadlineStatus {
  const diff = dueAt.getTime() - now.getTime();
  if (diff < 0) return "overdue";
  if (diff <= windowDays * DAY_MS) return "due_soon";
  return null;
}

/** Stable dedupe key so the same reminder is never generated twice. */
export function deadlineDedupeKey(
  kind: "milestone_due_soon" | "milestone_overdue" | "graduation_upcoming",
  entityId: string,
): string {
  return `${kind}:${entityId}`;
}

export function formatNotificationDate(date: Date): string {
  return date.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatNotificationDateTime(date: Date): string {
  return date.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });
}
