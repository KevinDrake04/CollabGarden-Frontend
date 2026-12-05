import { type ReactNode } from "react";
import { Link } from "react-router";
import { Card, Chip } from "@heroui/react";
import { ArrowRight, ClipboardList } from "lucide-react";
import { AppAvatar } from "../ui/Avatar";

const surfaceClass = "rounded-2xl border border-[var(--cg-border)] bg-white text-[var(--cg-text)]";
const cardClass = `${surfaceClass} p-5`;
const rowText = "break-words text-sm leading-5";
const mutedText = "text-sm leading-5 text-[var(--cg-muted)]";
const rowMuted = `break-words ${mutedText}`;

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

const badgeTone: Record<string, string> = {
  pending: "bg-[var(--cg-warning-bg)] text-[var(--cg-warning-fg)]",
  waiting: "bg-[var(--cg-warning-bg)] text-[var(--cg-warning-fg)]",
  suspended: "bg-[var(--cg-danger-bg)] text-[var(--cg-danger-fg)]",
  rejected: "bg-[var(--cg-danger-bg)] text-[var(--cg-danger-fg)]",
  approved: "bg-[var(--cg-background)] text-[var(--cg-primary-dark)]",
  active: "bg-[var(--cg-background)] text-[var(--cg-primary-dark)]",
};

export function AdminStatusBadge({ status }: { status: string }) {
  const key = status.trim().toLowerCase();

  return (
    <Chip
      size="sm"
      variant="soft"
      color={statusColors[key] ?? "default"}
      className={["shrink-0", badgeTone[key]].filter(Boolean).join(" ")}
    >
      {adminStatusLabel(status)}
    </Chip>
  );
}

function attentionEdge(status: string) {
  const key = status.trim().toLowerCase();
  if (key === "pending" || key === "waiting") return "border-l-[3px] border-l-[var(--cg-warning)]";
  if (key === "suspended") return "border-l-[3px] border-l-[var(--cg-error)]";
  return "";
}

const rowClass = "min-w-0 rounded-xl border border-[var(--cg-border)] bg-white text-[var(--cg-text)]";

const profileLinkClass = "rounded-sm text-inherit no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cg-primary-dark)]";

function RowTitle({ name, status }: { name: string; status: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <strong className={`min-w-0 ${rowText}`}>{name}</strong>
      <AdminStatusBadge status={status} />
    </div>
  );
}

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
    <Card className={`${surfaceClass} flex flex-col p-4 shadow-sm`} aria-busy={busy || undefined}>
      <h2 className="text-base font-semibold text-[var(--cg-primary-dark)]">{title}</h2>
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
        <div className="text-2xl font-bold tabular-nums leading-none">{value}</div>
        <div className={`mt-1 text-sm font-medium ${href ? "group-hover:underline" : ""} ${alert ? "" : "text-[var(--cg-text)]"}`}>{label}</div>
        {detail && <div className={`text-xs ${alert ? "opacity-80" : "text-[var(--cg-muted)]"}`}>{detail}</div>}
      </div>
      {alert && href && (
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
    <Card className={`${surfaceClass} flex flex-col items-center gap-2 px-4 py-6 text-center shadow-sm`}>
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
  profileState,
  imageUrl,
}: {
  name: string;
  detail: string;
  status: string;
  actions?: ReactNode;
  profileHref?: string;
  profileState?: unknown;
  imageUrl?: string;
}) {
  const showAvatar = Boolean(profileHref || imageUrl);
  const avatar = showAvatar ? <AppAvatar name={name} imageUrl={imageUrl} size="sm" decorative /> : null;
  return (
    <article className={`${rowClass} ${attentionEdge(status)} flex flex-col gap-2 px-3 py-2.5 md:flex-row md:items-center md:justify-between`}>
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {avatar && (
          profileHref ? (
            <Link
              to={profileHref}
              state={profileState}
              aria-label={`View ${name} profile`}
              className={`${profileLinkClass} shrink-0 rounded-full transition-opacity hover:opacity-80`}
            >
              {avatar}
            </Link>
          ) : avatar
        )}
        <div className="min-w-0">
          {profileHref ? (
            <Link
              to={profileHref}
              state={profileState}
              className={`${profileLinkClass} block ${rowText} font-semibold hover:text-[var(--cg-primary-dark)] hover:underline`}
            >
              {name}
            </Link>
          ) : (
            <strong className={`block ${rowText}`}>{name}</strong>
          )}
          <div className={rowMuted}>{detail}</div>
        </div>
      </div>
      <div className={`flex flex-wrap items-center justify-between gap-2 md:shrink-0 md:justify-end ${actions ? "max-md:border-t max-md:border-[var(--cg-border)] max-md:pt-2" : ""}`}>
        <AdminStatusBadge status={status} />
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </article>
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
    <article className={`${rowClass} ${attentionEdge(status)} px-3 py-3`}>
      <RowTitle name={name} status={status || "unknown"} />
      {details.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
          {details.map((line, index) => (
            <span key={`${index}-${line}`} className={rowMuted}>
              {line}
            </span>
          ))}
        </div>
      )}
      {note && <div className={`mt-1.5 ${rowText}`}>Note: {note}</div>}
      {children && <div className="mt-1.5">{children}</div>}
      {actions && (
        <div className="mt-2.5 flex flex-wrap gap-2 border-t border-[var(--cg-border)] pt-2.5">
          {actions}
        </div>
      )}
    </article>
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
    <article className={`${rowClass} flex flex-col gap-1.5 px-3 py-3`}>
      <RowTitle name={name} status={status} />
      <div className={`min-w-0 ${mutedText}`}>{detail}</div>
      {description && <div className={rowText}>{description}</div>}
      {action}
    </article>
  );
}
