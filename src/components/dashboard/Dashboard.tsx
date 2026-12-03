import { type ReactNode } from "react";
import { Link, type LinkProps } from "react-router";
import { Card, Chip } from "@heroui/react";
import { Banknote, Calendar, Gift, MapPin, Sprout, Utensils } from "lucide-react";
import type { OfferType } from "../../api/campaigns";
import { AppAvatar } from "../ui/Avatar";
import { AppButton } from "../ui/Buttons";

// Presentational dashboard pieces. Pages pass in their own data.
const cardClass = "rounded-2xl border border-[var(--cg-border)] bg-white p-5";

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
}

export function DashboardStatCard({
  label,
  value,
  icon,
}: DashboardStatCardProps) {
  const compactValue = typeof value === "number" || String(value).length <= 4;
  const valueClass = compactValue
    ? "text-3xl leading-none font-bold tracking-tight text-[var(--cg-primary-dark)] tabular-nums"
    : "text-lg font-semibold text-[var(--cg-text)]";

  return (
    <Card className={`${cardClass} flex flex-row items-center gap-4 shadow-sm`}>
      {icon && (
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--cg-background)] text-[var(--cg-primary)]">
          {icon}
        </span>
      )}
      <div className="flex min-w-0 flex-col gap-1.5">
        <div className={valueClass}>{value}</div>
        <div className="text-sm font-medium text-[var(--cg-muted)]">{label}</div>
      </div>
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
  children,
}: CampaignCardProps) {
  return (
    <Card role="article" className={`${cardClass} flex min-w-0 flex-col gap-3 wrap-anywhere`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <strong className="min-w-0 text-lg leading-snug text-[var(--cg-text)]">{title}</strong>
        <Chip size="sm" variant="soft" color={statusColor[status]}>
          {status}
        </Chip>
      </div>
      <p className="text-sm">{description}</p>
      {note && <p className="text-sm">{note}</p>}
      <CampaignMetadata location={location} date={date} offer={offer} budget={budget} />
      {((actionLabel && onAction) || children) && (
        <div className="mt-auto flex min-w-0 flex-col gap-3">
          {actionLabel && onAction && (
            <AppButton variant="secondary" className="self-start" onPress={onAction}>
              {actionLabel}
            </AppButton>
          )}
          {children}
        </div>
      )}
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
    <article className="flex min-w-0 flex-col gap-3 rounded-2xl border border-[var(--cg-border)] bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <Heading className="min-w-0 flex-1 wrap-anywhere text-lg leading-snug font-semibold text-[var(--cg-text)]">{title}</Heading>
        {offer && <CompensationBadge offer={offer} />}
      </div>
      {businessLink ? (
        <Link {...businessLink} className={`${businessClass} cg-focus no-underline hover:underline`}>{business}</Link>
      ) : <div className={businessClass}>{business}</div>}
      <p className="wrap-anywhere whitespace-pre-line text-sm leading-6 text-[var(--cg-muted)]">{description}</p>
      {requirements && (
        <p className="wrap-anywhere text-sm text-[var(--cg-text)]">
          <span className="font-medium">Needs</span> {requirements}
        </p>
      )}
      {(location || date || children) && (
        <div className="mt-auto flex flex-col gap-3">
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
