import {
  ASSIGNMENT_STATUS_LABELS,
  type AssignmentStatus,
} from "~/assignments/assignment.constants";

const STATUS_CLASSES: Record<AssignmentStatus, string> = {
  awaiting_supervisor: "bg-muted text-muted-foreground",
  active: "bg-primary/10 text-primary",
};

export function AssignmentStatusBadge({
  status,
}: {
  status: AssignmentStatus;
}) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLASSES[status]}`}
    >
      {ASSIGNMENT_STATUS_LABELS[status]}
    </span>
  );
}
