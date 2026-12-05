import { Link } from "react-router";
import { Chip } from "@heroui/react";
import { ClipboardList } from "lucide-react";
import {
  AppButton,
  AppNotice,
  campaignStatusChip,
  DashboardEmptyState,
  DeliverableStatusBadge,
  LoadingSkeleton,
} from "../../../components";
import type { CampaignAccess, Deliverable } from "../../../api/collaborations";
import { sectionTitleClass, textLinkClass } from "./workspaceSession";

const defaultPriority = ["revision_requested", "draft", "submitted", "approved"];

function statusRank(status: string, priority: readonly string[]) {
  const index = priority.indexOf(status);
  return index === -1 ? priority.length : index;
}

function campaignOrder(entry: CampaignAccess, priority: readonly string[]) {
  const approvedAt = priority.indexOf("approved");
  const actionable = entry.deliverables
    .map((deliverable) => statusRank(deliverable.status, priority))
    .filter((rank) => approvedAt === -1 || rank < approvedAt);
  const ongoing = entry.campaign.status === "open" || entry.campaign.status === "draft" || entry.campaign.status == null;
  const outstanding = actionable.length > 0 ? Math.min(...actionable) : null;
  // Nothing outstanding sorts after real work. Open and draft campaigns stay ahead of closed ones.
  return {
    rank: outstanding ?? (ongoing ? priority.length : priority.length + 1),
    current: outstanding !== null || ongoing,
  };
}

export function DeliverableOverview({
  title,
  status,
  access,
  message = "",
  onRetry,
  emptyTitle,
  emptyMessage,
  actionHref,
  actionLabel,
  limit,
  priority = defaultPriority,
  campaignHref,
  deliverableHref,
}: {
  title: string;
  status: "loading" | "error" | "ready";
  access: CampaignAccess[];
  message?: string;
  onRetry: () => void;
  emptyTitle: string;
  emptyMessage: string;
  actionHref: string;
  actionLabel: string;
  limit?: number;
  priority?: readonly string[];
  campaignHref?: (entry: CampaignAccess) => string;
  deliverableHref?: (entry: CampaignAccess, deliverable: Deliverable) => string;
}) {
  const readable = access.filter((entry) => !entry.error);
  const failed = access.filter((entry) => entry.error);
  const ranked = readable
    .map((entry) => ({ entry, ...campaignOrder(entry, priority) }))
    .sort((left, right) => left.rank - right.rank);
  const preferred = ranked.filter((item) => item.current);
  const shown = (limit == null ? ranked : (preferred.length > 0 ? preferred : ranked).slice(0, limit))
    .map((item) => item.entry);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={sectionTitleClass}>{title}</h2>
        <Link to={actionHref} className={textLinkClass}>
          {actionLabel}
        </Link>
      </div>

      {status === "loading" && (
        <div aria-busy="true">
          <p className="text-sm text-[var(--cg-muted)]" role="status">Loading deliverables</p>
          <div className="mt-3 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <LoadingSkeleton variant="card" decorative />
            <LoadingSkeleton variant="card" decorative />
            <div className="hidden lg:block"><LoadingSkeleton variant="card" decorative /></div>
          </div>
        </div>
      )}

      {(status === "error" || (status === "ready" && (message || failed.length > 0))) && (
        <div className="space-y-3">
          {(message || status === "error") && <AppNotice tone="error" message={message || "Could not load deliverables."} />}
          <AppButton variant="secondary" onPress={onRetry}>
            Try again
          </AppButton>
        </div>
      )}

      {status === "ready" &&
        failed.map((entry) => (
          <AppNotice
            key={entry.campaign.campaign_id}
            tone="error"
            message={`${entry.campaign.name}: ${entry.error}`}
          />
        ))}

      {status === "ready" && !message && readable.length === 0 && failed.length === 0 && (
        <DashboardEmptyState title={emptyTitle} message={emptyMessage} icon={<ClipboardList size={22} />} />
      )}

      {status === "ready" && shown.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {shown.map((entry) => {
            const campaignStatus = campaignStatusChip(entry.campaign.status);
            const ordered = [...entry.deliverables].sort(
              (left, right) => statusRank(left.status, priority) - statusRank(right.status, priority),
            );
            const rows = limit == null ? ordered : ordered.slice(0, 3);
            const hidden = entry.deliverables.length - rows.length;
            return (
              <article
                key={entry.campaign.campaign_id}
                className="flex h-full min-w-0 flex-col gap-3 rounded-2xl border border-[var(--cg-border)] bg-white p-4 shadow-sm"
              >
                <div className="flex items-start gap-3">
                  <h3 className="min-w-0 flex-1 wrap-anywhere text-lg leading-snug font-semibold text-[var(--cg-text)]">
                    {campaignHref ? (
                      <Link to={campaignHref(entry)} className="cg-focus rounded-sm text-lg leading-snug font-semibold text-[var(--cg-primary-dark)] no-underline hover:underline">
                        {entry.campaign.name}
                      </Link>
                    ) : entry.campaign.name}
                  </h3>
                  <Chip size="sm" variant="soft" color={campaignStatus.color} className="shrink-0">
                    {campaignStatus.label}
                  </Chip>
                </div>
                {entry.deliverables.length === 0 ? (
                  <p className="text-sm text-[var(--cg-muted)]">No deliverables yet.</p>
                ) : (
                  <ul className="flex flex-col gap-1">
                    {rows.map((deliverable) => {
                      const href = deliverableHref?.(entry, deliverable);
                      const row = (
                        <>
                          <span className="min-w-0 flex-1 wrap-anywhere text-sm text-[var(--cg-text)]">
                            {deliverable.title}
                          </span>
                          <span className="shrink-0">
                            <DeliverableStatusBadge status={deliverable.status} />
                          </span>
                        </>
                      );
                      return (
                        <li key={deliverable.deliverable_id}>
                          {href ? (
                            <Link
                              to={href}
                              data-status={deliverable.status}
                              className="cg-deliverable-surface cg-focus flex items-start gap-3 rounded-lg px-2 py-2 no-underline hover:border-[var(--cg-accent)]"
                            >
                              {row}
                            </Link>
                          ) : (
                            <div
                              data-status={deliverable.status}
                              className="cg-deliverable-surface flex items-start gap-3 rounded-lg px-2 py-2"
                            >
                              {row}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {hidden > 0 && (
                  <p className="mt-auto text-sm text-[var(--cg-muted)]">
                    {hidden} more
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
