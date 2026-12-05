import { type ReactNode } from "react";
import { Link, type LinkProps } from "react-router";
import { Card, Chip } from "@heroui/react";
import { Banknote, Calendar, Gift, MapPin, Sprout, Utensils } from "lucide-react";
import type { OfferType } from "../../api/campaigns";
import { AppAvatar } from "../ui/Avatar";
import { AppButton } from "../ui/Buttons";

// Presentational dashboard pieces. Pages pass in their own data.
const cardClass = "rounded-2xl border border-[var(--cg-border)] bg-white p-4";

export interface DashboardLayoutProps {
  title: string;
  description?: string;
  navigation?: ReactNode;
  children?: ReactNode;
}

export function DashboardLayout({
  title,
  description,
  navigation,
  children,
}: DashboardLayoutProps) {
  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--cg-border)] bg-[var(--cg-background)]">
      <div className="flex flex-col md:flex-row">
        {navigation && (
          <div className="border-b border-[var(--cg-border)] bg-white p-4 md:w-56 md:shrink-0 md:border-r md:border-b-0">
            {navigation}
          </div>
        )}
        <div className="min-w-0 flex-1 p-4 md:p-6">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[var(--cg-primary-dark)]">
              {title}
            </h2>
            {description && (
              <p className="mt-1 max-w-2xl text-sm">{description}</p>
            )}
          </div>
          {children && <div className="mt-5">{children}</div>}
        </div>
      </div>
    </section>
  );
}

export interface DashboardStatCardProps {
  label: string;
  value: string | number;
  icon?: ReactNode;
  href?: string;
}

export function DashboardStatCard({
  label,
  value,
  icon,
  href,
}: DashboardStatCardProps) {
  const compactValue = typeof value === "number" || String(value).length <= 4;
  const valueClass = compactValue
    ? "text-2xl leading-none font-bold tracking-tight text-[var(--cg-primary-dark)] tabular-nums"
    : "text-lg font-semibold text-[var(--cg-text)]";
  const body = (
    <>
      {icon && (
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--cg-background)] text-[var(--cg-primary)]">
          {icon}
        </span>
      )}
      <div className="flex min-w-0 flex-col gap-1">
        <div className={valueClass}>{value}</div>
        <div className="text-sm font-medium text-[var(--cg-muted)]">{label}</div>
      </div>
    </>
  );
  if (href) {
    return (
      <Link
        to={href}
        className={`${cardClass} cg-focus flex h-full flex-row items-center gap-3 text-inherit no-underline shadow-sm hover:border-[var(--cg-accent)]`}
      >
        {body}
      </Link>
    );
  }
  return (
    <Card className={`${cardClass} flex h-full flex-row items-center gap-3 shadow-sm`}>
      {body}
    </Card>
  );
}

export type DashboardCampaignStatus =
  | "Draft"
  | "Active"
  | "Pending"
  | "Completed"
  | "Open"
  | "Closed";

const statusColor: Record<
  DashboardCampaignStatus,
  "default" | "accent" | "success" | "warning"
> = {
  Draft: "default",
  Active: "accent",
  Pending: "warning",
  Completed: "success",
  Open: "accent",
  Closed: "default",
};

export function campaignStatusChip(status: string | null) {
  if (status == null) return { label: "Status unavailable", color: "default" } as const;
  const label: DashboardCampaignStatus =
    status === "draft" ? "Draft" : status === "closed" ? "Closed" : "Open";
  return { label, color: statusColor[label] };
}

export interface CampaignCardProps {
  title: string;
  description: string;
  status: DashboardCampaignStatus;
  location?: string;
  budget?: string;
  date?: string;
  offer?: OfferType | null;
  note?: string;
  actionLabel?: string;
  onAction?: () => void;
  actions?: ReactNode;
  aligned?: boolean;
  titleHref?: string;
  anchorId?: string;
  current?: boolean;
  children?: ReactNode;
}

export function CampaignCard({
  title,
  description,
  status,
  location,
  budget,
  date,
  offer,
  note,
  actionLabel,
  onAction,
  actions,
  aligned = false,
  titleHref,
  anchorId,
  current = false,
  children,
}: CampaignCardProps) {
  const facts = (note || location || date || offer || budget) && (
    <div className="row-start-3 flex min-w-0 flex-col gap-3">
      {note && (
        <p className="text-sm text-[var(--cg-text)]">
          <span className="font-medium">Needs</span> {note}
        </p>
      )}
      <CampaignMetadata location={location} date={date} offer={offer} budget={budget} />
    </div>
  );
  const controls = (actions || (actionLabel && onAction)) && (
    <div className="row-start-4 flex flex-wrap items-center gap-2">
      {actionLabel && onAction && (
        <AppButton variant="secondary" className="self-start" onPress={onAction}>
          {actionLabel}
        </AppButton>
      )}
      {actions}
    </div>
  );
  const body = (
    <>
      <div className="row-start-1 flex items-start gap-3">
        <strong className="min-w-0 flex-1 text-lg leading-snug font-semibold text-[var(--cg-text)]">
          {titleHref ? (
            <Link to={titleHref} className="cg-focus rounded-sm text-inherit no-underline hover:underline">
              {title}
            </Link>
          ) : title}
        </strong>
        <Chip size="sm" variant="soft" color={statusColor[status]} className="shrink-0">
          {status}
        </Chip>
      </div>
      <p className="row-start-2 text-sm leading-6 text-[var(--cg-muted)]">{description}</p>
      {facts}
      {controls}
    </>
  );

  const marker = anchorId
    ? { id: anchorId, tabIndex: -1 as const, "data-current": current ? "true" : undefined }
    : {};

  if (aligned) {
    return (
      <article className="cg-campaign-card wrap-anywhere">
        <div className={`cg-campaign-face scroll-mt-24 ${current ? "rounded-2xl" : ""}`} {...marker}>{body}</div>
        <div className="cg-campaign-panel">{children}</div>
      </article>
    );
  }

  return (
    <Card role="article" className={`${cardClass} flex min-w-0 flex-col gap-3 wrap-anywhere`}>
      {body}
      {children}
    </Card>
  );
}

export interface OpportunityCardProps {
  businessName: string;
  businessLink?: Pick<LinkProps, "to" | "state">;
  imageUrl?: string;
  title: string;
  description: string;
  location?: string;
  date?: string;
  offer?: OfferType | null;
  requirements?: string;
  heading?: "h2" | "h3";
  id?: string;
  current?: boolean;
  uniform?: boolean;
  children?: ReactNode;
}

const offerDetails = {
  paid: { label: "Paid", icon: Banknote, color: "success" },
  gifted: { label: "Gifted", icon: Gift, color: "accent" },
  dining: { label: "Dining", icon: Utensils, color: "accent" },
} as const;

export function CompensationBadge({ offer }: { offer: OfferType }) {
  const compensation = offerDetails[offer];
  return (
    <Chip size="sm" variant="soft" color={compensation.color} className="gap-1">
      <compensation.icon size={13} aria-hidden="true" />{compensation.label}
    </Chip>
  );
}

export function CampaignMetadata({ location, date, offer, budget }: {
  location?: string;
  date?: string;
  offer?: OfferType | null;
  budget?: string;
}) {
  if (!location && !date && !offer && !budget) return null;

  return (
    <div className="flex min-w-0 flex-col gap-2 text-xs font-medium text-[var(--cg-muted)]">
      {location && (
        <span className="flex min-w-0 items-start gap-1.5">
          <MapPin size={15} className="mt-0.5 shrink-0 text-[var(--cg-primary)]" aria-hidden="true" />
          <span className="min-w-0 wrap-anywhere">{location}</span>
        </span>
      )}
      {date && (
        <span className="flex min-w-0 items-start gap-1.5">
          <Calendar size={15} className="mt-0.5 shrink-0 text-[var(--cg-primary)]" aria-hidden="true" />
          <span className="min-w-0 wrap-anywhere">{date}</span>
        </span>
      )}
      {(offer || budget) && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          {offer && <CompensationBadge offer={offer} />}
          {budget && <span className="inline-flex items-center gap-1.5"><Banknote size={15} aria-hidden="true" />{budget}</span>}
        </div>
      )}
    </div>
  );
}

export function OpportunityCard({
  businessName,
  businessLink,
  imageUrl,
  title,
  description,
  location,
  date,
  offer,
  requirements,
  heading: Heading = "h3",
  id,
  current = false,
  uniform = false,
  children,
}: OpportunityCardProps) {
  const business = (
    <>
      <AppAvatar name={businessName} imageUrl={imageUrl} size="sm" decorative />
      <span className="min-w-0 wrap-anywhere">{businessName}</span>
    </>
  );
  const businessClass = "flex w-fit max-w-full items-center gap-2 rounded-lg text-sm font-medium text-[var(--cg-primary-dark)]";

  return (
    <article
      id={id}
      tabIndex={id ? -1 : undefined}
      data-current={current ? "true" : undefined}
      className={`scroll-mt-24 flex min-w-0 flex-col gap-3 rounded-2xl border bg-white p-4 shadow-sm${
        uniform ? " h-full" : ""
      } ${
        current
          ? "border-[var(--cg-primary)] ring-2 ring-[var(--cg-primary)] ring-offset-2"
          : "border-[var(--cg-border)]"
      }`}
    >
      <div className="flex items-start gap-3">
        <Heading className="min-w-0 flex-1 wrap-anywhere text-lg leading-snug font-semibold text-[var(--cg-text)]">{title}</Heading>
        {offer && <span className="shrink-0"><CompensationBadge offer={offer} /></span>}
      </div>
      {businessLink ? (
        <Link {...businessLink} className={`${businessClass} cg-focus no-underline hover:underline`}>{business}</Link>
      ) : <div className={businessClass}>{business}</div>}
      <p className={`${uniform ? "line-clamp-3 " : ""}wrap-anywhere whitespace-pre-line text-sm leading-6 text-[var(--cg-muted)]`}>{description}</p>
      {requirements && (
        <p className="wrap-anywhere text-sm text-[var(--cg-text)]">
          <span className="font-medium">Needs</span> {requirements}
        </p>
      )}
      {(location || date || children) && (
        <div className={`flex flex-col gap-3 ${uniform ? "mt-auto" : ""}`}>
          <CampaignMetadata location={location} date={date} />
          {children && <div className="flex min-w-0 flex-wrap items-center gap-2">{children}</div>}
        </div>
      )}
    </article>
  );
}

export interface DashboardEmptyStateProps {
  title?: string;
  message: string;
  icon?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
}

export function DashboardEmptyState({
  title,
  message,
  icon,
  actionLabel,
  onAction,
}: DashboardEmptyStateProps) {
  return (
    <Card className={`${cardClass} flex flex-col items-center gap-3 py-6 text-center`}>
      <span className="grid size-10 place-items-center rounded-xl bg-[var(--cg-background)] text-[var(--cg-primary)]" aria-hidden="true">
        {icon ?? <Sprout size={22} />}
      </span>
      <div className="max-w-md space-y-1">
        {title && <h3 className="font-semibold text-[var(--cg-text)]">{title}</h3>}
        <p className="text-sm text-[var(--cg-muted)]">{message}</p>
      </div>
      {actionLabel && onAction && (
        <AppButton onPress={onAction}>{actionLabel}</AppButton>
      )}
    </Card>
  );
}
