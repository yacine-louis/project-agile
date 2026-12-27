import { useMemo, useState } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Bell, CheckCheck, ExternalLink } from "lucide-react";
import { requirePermissionRoute } from "~/auth/requireUser";
import {
  NOTIFICATION_TYPE_LABELS,
  type NotificationDTO,
} from "~/notifications/notification.constants";
import {
  listNotificationsFn,
  markAllNotificationsReadFn,
  markNotificationReadFn,
} from "~/notifications/notifications.functions";

export const Route = createFileRoute("/dashboard/notifications")({
  loader: async ({ location }) => {
    await requirePermissionRoute(location.href, "notifications:readOwn");
    return listNotificationsFn();
  },
  head: () => ({
    meta: [{ title: "Notifications — Gestion des PFE" }],
  }),
  component: NotificationsPage,
});

type Filter = "all" | "unread";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function NotificationsPage() {
  const initial = Route.useLoaderData();
  const router = useRouter();
  const [notifications, setNotifications] = useState<NotificationDTO[]>(
    initial.notifications,
  );
  const [unreadCount, setUnreadCount] = useState(initial.unreadCount);
  const [filter, setFilter] = useState<Filter>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visible = useMemo(
    () =>
      filter === "unread"
        ? notifications.filter((item) => item.readAt === null)
        : notifications,
    [notifications, filter],
  );

  async function handleMarkRead(notificationId: string) {
    setError(null);
    setBusyId(notificationId);
    try {
      const result = await markNotificationReadFn({ data: { notificationId } });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNotifications((prev) =>
        prev.map((item) =>
          item.id === notificationId && !item.readAt
            ? { ...item, readAt: new Date().toISOString() }
            : item,
        ),
      );
      setUnreadCount((count) => Math.max(0, count - 1));
      void router.invalidate();
    } catch {
      setError("Impossible de marquer la notification comme lue.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkAllRead() {
    setError(null);
    setMarkingAll(true);
    try {
      const result = await markAllNotificationsReadFn();
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const now = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((item) => (item.readAt ? item : { ...item, readAt: now })),
      );
      setUnreadCount(0);
      void router.invalidate();
    } catch {
      setError("Impossible de marquer toutes les notifications comme lues.");
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-foreground">
            <Bell className="size-6 text-primary" aria-hidden />
            Notifications
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Suivez les mises à jour de vos candidatures, validations,
            rendez-vous et échéances.
            {unreadCount > 0 && (
              <span className="ml-2 font-medium text-primary">
                {unreadCount} non lue{unreadCount > 1 ? "s" : ""}
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleMarkAllRead()}
          disabled={markingAll || unreadCount === 0}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-accent disabled:opacity-50"
        >
          <CheckCheck className="size-4" aria-hidden />
          {markingAll ? "Traitement…" : "Tout marquer comme lu"}
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      <div className="mt-5 flex items-center gap-2">
        {(["all", "unread"] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setFilter(value)}
            className={`rounded-full px-3 py-1 text-sm font-medium ${
              filter === value
                ? "bg-primary text-primary-foreground"
                : "border border-border bg-card text-muted-foreground hover:bg-accent"
            }`}
          >
            {value === "all" ? "Toutes" : "Non lues"}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <section className="mt-6 rounded-xl border border-border bg-card p-8 text-center shadow-sm">
          <Bell
            className="mx-auto size-8 text-muted-foreground"
            aria-hidden
          />
          <p className="mt-3 text-sm text-muted-foreground">
            {filter === "unread"
              ? "Aucune notification non lue."
              : "Vous n'avez encore aucune notification."}
          </p>
        </section>
      ) : (
        <ul className="mt-6 space-y-3">
          {visible.map((item) => {
            const unread = item.readAt === null;
            return (
              <li
                key={item.id}
                className={`rounded-xl border p-4 shadow-sm ${
                  unread
                    ? "border-primary/30 bg-primary/5"
                    : "border-border bg-card"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {unread && (
                        <span
                          className="size-2 rounded-full bg-primary"
                          aria-label="Non lue"
                        />
                      )}
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                        {NOTIFICATION_TYPE_LABELS[item.type]}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatDate(item.createdAt)}
                      </span>
                    </div>
                    <h2 className="mt-2 font-medium text-foreground">
                      {item.title}
                    </h2>
                    {item.body && (
                      <p className="mt-1 text-sm text-muted-foreground">
                        {item.body}
                      </p>
                    )}
                    {item.link && (
                      <a
                        href={item.link}
                        className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
                      >
                        Ouvrir
                        <ExternalLink className="size-3.5" aria-hidden />
                      </a>
                    )}
                  </div>
                  {unread && (
                    <button
                      type="button"
                      onClick={() => void handleMarkRead(item.id)}
                      disabled={busyId === item.id}
                      className="shrink-0 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50"
                    >
                      {busyId === item.id ? "…" : "Marquer comme lue"}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
