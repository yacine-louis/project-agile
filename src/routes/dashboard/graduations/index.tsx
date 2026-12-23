import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, GraduationCap } from "lucide-react";
import { requireAnyPermissionRoute } from "~/auth/requireUser";
import {
  GRADUATION_RESULT_LABELS,
  GRADUATION_STATUS_LABELS,
  type GraduationStatus,
  type GraduationSummaryDTO,
} from "~/graduations/graduation.constants";
import { listGraduationsFn } from "~/graduations/graduations.functions";

export const Route = createFileRoute("/dashboard/graduations/")({
  loader: async ({ location }) => {
    await requireAnyPermissionRoute(location.href, [
      "defenses:submitFinalOwn",
      "defenses:manage",
      "defenses:evaluate",
      "projects:readSupervised",
    ]);
    return listGraduationsFn();
  },
  head: () => ({
    meta: [{ title: "Soutenances — Gestion des PFE" }],
  }),
  component: GraduationsPage,
});

const STATUS_CLASSES: Record<GraduationStatus, string> = {
  draft: "bg-muted text-muted-foreground",
  submitted: "bg-primary/10 text-primary",
  correction_requested: "bg-destructive/10 text-destructive",
  ready: "bg-emerald-500/10 text-emerald-700",
  scheduled: "bg-primary/10 text-primary",
  published: "bg-emerald-500/10 text-emerald-700",
};

function formatDate(iso: string | null, withTime = false): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

function GraduationCard({ item }: { item: GraduationSummaryDTO }) {
  return (
    <article className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">
            {item.subjectTitle}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {item.teamName} · {item.members.map((m) => m.name).join(", ")}
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-medium ${STATUS_CLASSES[item.status]}`}
        >
          {GRADUATION_STATUS_LABELS[item.status]}
        </span>
      </div>

      <p className="mt-3 text-sm text-muted-foreground">
        Encadrant :{" "}
        <span className="text-foreground">
          {item.supervisorName ?? "Non affecté"}
        </span>
      </p>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>Dossier déposé : {formatDate(item.submittedAt, true)}</span>
        <span>Soutenance : {formatDate(item.scheduledAt, true)}</span>
        {item.room && <span>Salle : {item.room}</span>}
        <span>Jury : {item.juryCount} membre(s)</span>
        {item.result && (
          <span className="font-medium text-foreground">
            Résultat : {GRADUATION_RESULT_LABELS[item.result]}
            {item.averageScore !== null && ` (${item.averageScore}/20)`}
          </span>
        )}
      </div>

      <Link
        to="/dashboard/graduations/$graduationId"
        params={{ graduationId: item.id }}
        className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
      >
        Ouvrir la graduation
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </article>
  );
}

function GraduationsPage() {
  const graduations = Route.useLoaderData();
  return (
    <div>
      <h1 className="text-2xl font-semibold text-foreground">
        Gestion des soutenances
      </h1>
      <p className="mt-2 text-muted-foreground">
        Dépôt et vérification du dossier final, planification des jurys et
        publication des résultats.
      </p>

      {graduations.length === 0 ? (
        <section className="mt-6 rounded-xl border border-border bg-card p-8 text-center shadow-sm">
          <GraduationCap
            className="mx-auto size-8 text-muted-foreground"
            aria-hidden
          />
          <p className="mt-3 text-sm text-muted-foreground">
            Aucune graduation n'est encore accessible pour votre compte.
          </p>
        </section>
      ) : (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          {graduations.map((item) => (
            <GraduationCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
