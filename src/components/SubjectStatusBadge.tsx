import {
  SUBJECT_STATUS_LABELS,
  type SubjectStatus,
} from "~/subjects/subject.constants";

const STATUS_CLASSES: Record<SubjectStatus, string> = {
  pending: "bg-muted text-muted-foreground",
  accepted: "bg-primary/10 text-primary",
  rejected: "bg-destructive/10 text-destructive",
};

export function SubjectStatusBadge({ status }: { status: SubjectStatus }) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLASSES[status]}`}
    >
      {SUBJECT_STATUS_LABELS[status]}
    </span>
  );
}

export function PublishedBadge({ published }: { published: boolean }) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
        published
          ? "bg-primary/10 text-primary"
          : "bg-muted text-muted-foreground"
      }`}
    >
      {published ? "Publié au catalogue" : "Non publié"}
    </span>
  );
}
