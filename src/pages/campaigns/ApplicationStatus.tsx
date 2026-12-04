import { Chip } from "@heroui/react";
import type { ApplicationStatus } from "../../api/campaigns";

const labels = {
  pending: "Pending",
  accepted: "Accepted",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
} satisfies Record<ApplicationStatus, string>;

export function ApplicationStatusChip({ status, showContext = false }: {
  status: ApplicationStatus;
  showContext?: boolean;
}) {
  const color = status === "accepted"
    ? "success"
    : status === "pending"
      ? "warning"
      : status === "rejected"
        ? "danger"
        : "default";
  const tone = status === "pending"
    ? "bg-[var(--cg-warning-bg)] text-[var(--cg-warning-fg)]"
    : status === "rejected"
      ? "bg-[var(--cg-danger-bg)] text-[var(--cg-danger-fg)]"
      : undefined;

  return (
    <Chip size="sm" variant="soft" color={color} className={tone}>
      {showContext ? `Application ${labels[status].toLowerCase()}` : labels[status]}
    </Chip>
  );
}
