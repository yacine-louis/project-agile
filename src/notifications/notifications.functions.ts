import { createServerFn } from "@tanstack/react-start";
import type {
  NotificationAction,
  NotificationListDTO,
} from "./notification.constants";
import { markNotificationReadSchema } from "./notifications.schemas";

/**
 * Module 6 — server functions for in-app notifications.
 *
 * Every endpoint resolves the session user and re-checks
 * `notifications:readOwn`; the service layer also scopes rows to that user.
 */

async function requireActor() {
  const { requirePermission } = await import("~/auth/authorize.server");
  return requirePermission("notifications:readOwn");
}

export const listNotificationsFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<NotificationListDTO> => {
    const actor = await requireActor();
    const { db } = await import("~/db/client");
    const { listNotifications } = await import(
      "./notifications.service.server"
    );
    return listNotifications(db, actor);
  },
);

export const getUnreadNotificationCountFn = createServerFn({
  method: "GET",
}).handler(async (): Promise<number> => {
  const actor = await requireActor();
  const { db } = await import("~/db/client");
  const { getUnreadNotificationCount } = await import(
    "./notifications.service.server"
  );
  return getUnreadNotificationCount(db, actor);
});

export const markNotificationReadFn = createServerFn({ method: "POST" })
  .validator(markNotificationReadSchema)
  .handler(async ({ data }): Promise<NotificationAction> => {
    const actor = await requireActor();
    const { db } = await import("~/db/client");
    const { markNotificationRead } = await import(
      "./notifications.service.server"
    );
    return markNotificationRead(db, actor, data);
  });

export const markAllNotificationsReadFn = createServerFn({
  method: "POST",
}).handler(async (): Promise<NotificationAction> => {
  const actor = await requireActor();
  const { db } = await import("~/db/client");
  const { markAllNotificationsRead } = await import(
    "./notifications.service.server"
  );
  return markAllNotificationsRead(db, actor);
});
