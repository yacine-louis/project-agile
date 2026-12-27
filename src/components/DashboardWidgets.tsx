import type { ReactNode } from "react";
import type { ApplicationStatus } from "~/applications/application.constants";
import type { GraduationStatus } from "~/graduations/graduation.constants";
import type { SubjectStatus } from "~/subjects/subject.constants";

/** Shared visual primitives for the role-based dashboards (Module 6). */

export const SUBJECT_STATUS_CLASSES: Record<SubjectStatus, string> = {
  pending: "bg-primary/10 text-primary",
  accepted: "bg-emerald-500/10 text-emerald-700",
  rejected: "bg-destructive/10 text-destructive",
};

export const APPLICATION_STATUS_CLASSES: Record<ApplicationStatus, string> = {
  pending: "bg-primary/10 text-primary",
  accepted: "bg-emerald-500/10 text-emerald-700",
  rejected: "bg-destructive/10 text-destructive",
};

export const GRADUATION_STATUS_CLASSES: Record<GraduationStatus, string> = {
  draft: "bg-muted text-muted-foreground",
  submitted: "bg-primary/10 text-primary",
  correction_requested: "bg-destructive/10 text-destructive",
  ready: "bg-emerald-500/10 text-emerald-700",
  scheduled: "bg-primary/10 text-primary",
  published: "bg-emerald-500/10 text-emerald-700",
};

export function DashboardStat({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </p>
        {icon && <span className="text-primary">{icon}</span>}
      </div>
      <p className="mt-2 truncate text-xl font-semibold text-foreground">
        {value}
      </p>
      {hint && (
        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

export function ProgressBar({ percent }: { percent: number }) {
  const clamped = Math.min(100, Math.max(0, percent));
  return (
    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
      <div
        className="h-full rounded-full bg-primary"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function formatDashboardDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatDashboardDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
