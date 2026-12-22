import {
  APPLICATION_STATUS_LABELS,
  type ApplicationStatus,
} from "~/applications/application.constants";
import {
  TEAM_INVITATION_STATUS_LABELS,
  type TeamInvitationStatus,
} from "~/teams/team.constants";

const APPLICATION_CLASSES: Record<ApplicationStatus, string> = {
  pending: "bg-muted text-muted-foreground",
  accepted: "bg-primary/10 text-primary",
  rejected: "bg-destructive/10 text-destructive",
};

export function ApplicationStatusBadge({
  status,
}: {
  status: ApplicationStatus;
}) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${APPLICATION_CLASSES[status]}`}
    >
      {APPLICATION_STATUS_LABELS[status]}
    </span>
  );
}

const INVITATION_CLASSES: Record<TeamInvitationStatus, string> = {
  pending: "bg-muted text-muted-foreground",
  accepted: "bg-primary/10 text-primary",
  rejected: "bg-destructive/10 text-destructive",
  cancelled: "bg-muted text-muted-foreground",
};

export function InvitationStatusBadge({
  status,
}: {
  status: TeamInvitationStatus;
}) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${INVITATION_CLASSES[status]}`}
    >
      {TEAM_INVITATION_STATUS_LABELS[status]}
    </span>
  );
}
