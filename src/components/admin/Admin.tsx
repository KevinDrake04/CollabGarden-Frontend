import { type ReactNode } from "react";
import { Link } from "react-router";
import { Card, Chip } from "@heroui/react";
import { ArrowRight, ClipboardList } from "lucide-react";
import { AppAvatar } from "../ui/Avatar";

// Presentational administrator pieces. Pages pass in real or sample data.
const cardClass = "rounded-2xl border border-[var(--cg-border)] bg-white p-5 text-[var(--cg-text)]";

const statusLabels: Record<string, string> = {
  pending: "Pending",
  approved: "Approved",
  suspended: "Suspended",
  waiting: "Waiting",
  invited: "Invited",
  active: "Active",
  rejected: "Rejected",
  draft: "Draft",
  open: "Open",
  new: "New",
  replied: "Replied",
  closed: "Closed",
};

type BadgeColor = "default" | "accent" | "success" | "warning" | "danger";

const statusColors: Record<string, BadgeColor> = {
  pending: "warning",
  waiting: "warning",
  approved: "success",
  active: "accent",
  open: "accent",
  invited: "accent",
  draft: "default",
  suspended: "danger",
  rejected: "danger",
  new: "accent",
  replied: "default",
  closed: "default",
};

export function adminStatusLabel(status: string) {
  const key = status.trim().toLowerCase();
  return statusLabels[key] ?? (status.trim() || "Unknown");
}

export function AdminStatusBadge({ status }: { status: string }) {
  const key = status.trim().toLowerCase();

  return (
    <Chip
      size="sm"
      variant="soft"
      color={statusColors[key] ?? "default"}
      className={key === "pending" ? "shrink-0 bg-[var(--cg-warning-bg)] text-[var(--cg-warning-fg)]" : "shrink-0"}
    >
      {adminStatusLabel(status)}
    </Chip>
  );
}

const profileLinkClass = "rounded-sm text-inherit no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cg-primary-dark)]";

export function AdminStatGroup({
  title,
  busy = false,
  columns,
  children,
}: {
  title: string;
  busy?: boolean;
  columns?: string;
  children: ReactNode;
}) {
  return (
    <Card className={`${cardClass} flex h-full flex-col shadow-sm`} aria-busy={busy || undefined}>
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className={columns ? `mt-3 grid gap-2 ${columns}` : "mt-3 flex flex-col gap-2"}>
        {children}
      </div>
    </Card>
  );
}

export function AdminStatCard({
  label,
  value,
  detail,
  icon,
  compact = false,
  attention,
  href,
  className = "",
}: {
  label: string;
  value: string | number;
  detail?: string;
  icon?: ReactNode;
  compact?: boolean;
  attention?: "pending" | "suspended" | "waiting";
  href?: string;
  className?: string;
}) {
  if (!compact) {
    return (
      <Card className={`${cardClass} flex flex-row items-center gap-3 ${className}`}>
        {icon && (
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--cg-background)] text-[var(--cg-primary)]">
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <div className="text-sm text-[var(--cg-muted)]">{label}</div>
          <div className="text-2xl font-bold">{value}</div>
          {detail && <div className="text-xs text-[var(--cg-muted)]">{detail}</div>}
        </div>
      </Card>
    );
  }

  const count = typeof value === "number" ? value : null;
  const alert = Boolean(attention) && count != null && count > 0;
  const tone = !alert
    ? "text-[var(--cg-text)]"
    : attention === "suspended"
      ? "bg-[var(--cg-danger-bg)] text-[var(--cg-danger-fg)]"
      : "bg-[var(--cg-warning-bg)] text-[var(--cg-warning-fg)]";
  const hover = !href
    ? ""
    : !alert
      ? "hover:bg-[var(--cg-background)]"
      : attention === "suspended"
        ? "hover:bg-[#f3d4d4]"
        : "hover:bg-[#f3ddb6]";
  const surface = `group flex h-full min-w-0 items-center gap-3 rounded-xl px-3 py-2.5 ${tone} ${hover} ${className}`;
  const body = (
    <>
      {icon && (
        <span className={`inline-flex size-8 shrink-0 items-center justify-center rounded-lg ${alert ? "bg-white/80" : "bg-[var(--cg-background)] text-[var(--cg-primary)]"}`}>
          {icon}
        </span>
      )}
      <div className="min-w-0">
        <div className={`font-bold tabular-nums leading-none ${alert && attention === "pending" ? "text-3xl" : "text-2xl"}`}>
          {value}
        </div>
        <div className={`mt-1 text-sm font-medium ${href ? "group-hover:underline" : ""} ${alert ? "" : "text-[var(--cg-text)]"}`}>{label}</div>
        {detail && <div className={`text-xs ${alert ? "opacity-80" : "text-[var(--cg-muted)]"}`}>{detail}</div>}
      </div>
      {alert && attention === "pending" && (
        <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-xs font-semibold">
          Review
          <ArrowRight size={14} aria-hidden="true" />
        </span>
      )}
    </>
  );

  if (!href) return <div className={surface}>{body}</div>;
  return (
    <Link
      to={href}
      className={`${surface} no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cg-primary-dark)]`}
    >
      {body}
    </Link>
  );
}

export function AdminEmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <Card className={`${cardClass} flex flex-col items-center gap-3 py-8 text-center`}>
      <ClipboardList size={28} className="text-[var(--cg-primary)]" aria-hidden="true" />
      <strong>{title}</strong>
      <span className="max-w-md text-sm text-[var(--cg-muted)]">{description}</span>
    </Card>
  );
}

export function PendingAccountCard({
  name,
  detail,
  status,
  actions,
  profileHref,
  imageUrl,
}: {
  name: string;
  detail: string;
  status: string;
  actions?: ReactNode;
  profileHref?: string;
  imageUrl?: string;
}) {
  const showAvatar = Boolean(profileHref || imageUrl);
  return (
    <Card className={`${cardClass} flex flex-col gap-3`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {showAvatar && (
            profileHref ? (
              <Link
                to={profileHref}
                aria-label={`View ${name} profile`}
                className={`${profileLinkClass} shrink-0 rounded-full transition-opacity hover:opacity-80`}
              >
                <AppAvatar name={name} imageUrl={imageUrl} decorative />
              </Link>
            ) : (
              <AppAvatar name={name} imageUrl={imageUrl} decorative />
            )
          )}
          <div className="min-w-0">
            {profileHref ? (
              <Link
                to={profileHref}
                className={`${profileLinkClass} text-lg font-bold break-words hover:text-[var(--cg-primary-dark)] hover:underline`}
              >
                {name}
              </Link>
            ) : (
              <strong className="text-lg break-words">{name}</strong>
            )}
            <div className="mt-1 text-sm break-words text-[var(--cg-muted)]">{detail}</div>
          </div>
        </div>
        <AdminStatusBadge status={status} />
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </Card>
  );
}

export function FoundingMemberCard({
  name,
  details,
  status,
  note,
  children,
  actions,
}: {
  name: string;
  details: string[];
  status: string;
  note?: string | null;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <Card className={`${cardClass} flex flex-col gap-3`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <strong className="text-lg">{name}</strong>
          <div className="mt-1 flex flex-col gap-1">
            {details.map((line, index) => (
              <span key={`${index}-${line}`} className="text-sm text-[var(--cg-muted)]">
                {line}
              </span>
            ))}
          </div>
        </div>
        <AdminStatusBadge status={status || "unknown"} />
      </div>
      {note && <div className="text-sm">Note: {note}</div>}
      {children}
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </Card>
  );
}

export function AdminCampaignRow({
  name,
  detail,
  description,
  status,
  action,
}: {
  name: string;
  detail: ReactNode;
  description?: string | null;
  status: string;
  action?: ReactNode;
}) {
  return (
    <Card className={`${cardClass} flex min-w-0 flex-col gap-3`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <strong className="min-w-0 text-lg">{name}</strong>
        <AdminStatusBadge status={status} />
      </div>
      <div className="min-w-0 text-sm text-[var(--cg-muted)]">{detail}</div>
      {description && <div className="text-sm">{description}</div>}
      {action}
    </Card>
  );
}
