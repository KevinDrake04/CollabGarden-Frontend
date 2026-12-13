import { useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { Accordion, Chip } from "@heroui/react";
import { RotateCw } from "lucide-react";
import {
  AppButton,
  AppNotice,
  campaignStatusChip,
  DeliverableReview,
  deliverableStatusLabel,
  EmptyState,
  LoadingSkeleton,
  reviewBlockReason,
  toDeliverableSummary,
} from "../../../components";
import { verifiedBusinessIds } from "../../../api/auth";
import { parsePositiveId, useScrollToId } from "../shared/deepLink";
import { businessPath, BusinessSwitcher, useBusinessNames } from "../shared/selectedBusiness";
import {
  approveDeliverable,
  collaborationErrorMessage,
  requestRevision,
  upsertDeliverable,
  type CollaborationWorkspace,
  type Deliverable,
} from "../../../api/collaborations";
import { isCurrentSession, roleHome } from "../../auth/session";
import { requirementsLabel } from "../shared/campaignLabels";
import {
  CampaignApplicationsLink,
  PrivateContactNote,
  PublicCreatorSocialLinks,
} from "../shared/collaborationGuidance";
import { CategoryTabs } from "../shared/CategoryTabs";
import { DeliverableFeedback } from "../shared/DeliverableFeedback";
import { clearSessionIfUnauthorized, useRoleWorkspace } from "../shared/useRoleWorkspace";
import { linkClass, signedInAs, textLinkClass, titleClass } from "../shared/workspaceSession";
import { profileReturnFromLocation } from "../../profiles/ProfileChrome";

type Feedback = { tone: "success" | "error"; message: string };
type Pending = { id: number; action: "approve" | "revision" };

const pageClass = "flex w-full flex-col gap-6 text-[var(--cg-text)]";

const reviewTabs = [
  { id: "submitted", label: "Awaiting review", empty: "No submitted deliverables are waiting for review.", attention: true },
  { id: "revision_requested", label: "Revision requests", empty: "No revision requests.", attention: false },
  { id: "approved", label: "Approved", empty: "No approved deliverables.", attention: false },
  { id: "draft", label: "Drafts", empty: "No drafts. Drafts are not ready for review.", attention: false },
] as const;

type ReviewTab = (typeof reviewTabs)[number]["id"];
type CampaignFilter = "all" | "open" | "closed";

const campaignFilters = [
  { id: "all", label: "All" },
  { id: "open", label: "Open campaigns" },
  { id: "closed", label: "Closed campaigns" },
] as const satisfies readonly { id: CampaignFilter; label: string }[];

function readCampaignFilter(value: string | null): CampaignFilter {
  return value === "open" || value === "closed" ? value : "all";
}

function campaignMatches(status: string | null, filter: CampaignFilter) {
  return filter === "all" || status === filter;
}

function filteredEmpty(empty: string, filter: CampaignFilter) {
  if (filter === "open") return "No deliverables in this category belong to open campaigns.";
  if (filter === "closed") return "No deliverables in this category belong to closed campaigns.";
  return empty;
}

const deliverableCountWords: Record<ReviewTab, [string, string]> = {
  submitted: ["awaiting review", "awaiting review"],
  revision_requested: ["revision request", "revision requests"],
  approved: ["approved", "approved"],
  draft: ["draft", "drafts"],
};

function countLabel(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function campaignRank(status: string | null) {
  if (status === "open") return 0;
  if (status === "draft") return 1;
  return 2;
}

function reviewGroups(workspace: CollaborationWorkspace, status: ReviewTab) {
  return workspace.access.flatMap((entry) => {
    if (entry.error) return [];
    const deliverables = entry.deliverables.filter((deliverable) => deliverable.status === status);
    if (deliverables.length === 0) return [];
    const creators = new Set(entry.deliverables.map((deliverable) => deliverable.creator_id));
    return [{
      id: entry.campaign.campaign_id,
      name: entry.campaign.name,
      status: entry.campaign.status,
      businessId: entry.campaign.business_id,
      requirements: requirementsLabel(entry.campaign.deliverable_requirements),
      creatorIds: [...creators],
      creators: creators.size,
      deliverables,
    }];
  }).sort((left, right) => campaignRank(left.status) - campaignRank(right.status) || left.id - right.id);
}

function LoadingBlock({ label }: { label: string }) {
  return (
    <div aria-live="polite" className="flex flex-col gap-3">
      <p className="text-sm text-[var(--cg-muted)]">{label}</p>
      <LoadingSkeleton />
      <LoadingSkeleton />
    </div>
  );
}

export default function BusinessReviewPage() {
  const returnPath = "/dashboard/business/review";
  const { view, reload, updateAccess, active, ids, selected, choose } = useRoleWorkspace("business");
  const names = useBusinessNames(ids.length > 1 ? ids : []);

  return (
    <div className={pageClass}>
      <div className="max-w-2xl">
        <Link to={businessPath("/dashboard/business", selected)} className={textLinkClass}>
          Overview
        </Link>
        <h1 className={`mt-3 ${titleClass}`}>
          Review deliverables
        </h1>
        <p className="mt-2 text-sm leading-6 text-[var(--cg-muted)]">
          Approve submitted deliverables or request a revision for this business.
        </p>
      </div>

      {view.kind === "error" && ids.length > 1 && (
        <BusinessSwitcher ids={ids} names={names} selected={selected} onChange={choose} />
      )}

      {(view.kind === "checking" || view.kind === "loading") && !active && (
        <LoadingBlock label="Checking this account..." />
      )}

      {view.kind === "signed-out" && view.expired && (
        <p className="text-sm text-[var(--cg-muted)]">Checking this account...</p>
      )}

      {view.kind === "signed-out" && !view.expired && (
        <div className="flex flex-col items-start gap-3">
          <AppNotice
            tone="info"
            message="Sign in with a business account to review deliverables."
          />
          <Link to="/login" state={{ from: returnPath }} className={linkClass}>
            Log in
          </Link>
        </div>
      )}

      {view.kind === "wrong-role" && (
        <div className="flex flex-col items-start gap-3">
          <AppNotice
            tone="info"
            message={`This page is for business accounts. You are signed in as ${signedInAs(view.role)} account.`}
          />
          <Link to={roleHome(view.role)} className={linkClass}>
            {view.role ? "Go to your dashboard" : "Finish setup"}
          </Link>
        </div>
      )}

      {view.kind === "error" && (
        <div role="alert" className="flex flex-col items-start gap-3">
          <AppNotice tone="error" message={view.message} />
          <AppButton variant="secondary" onPress={reload}>
            <RotateCw aria-hidden="true" className="size-4!" />
            Try again
          </AppButton>
        </div>
      )}

      {active && view.kind !== "error" && (
        <BusinessWorkspace
          key={`${active.userId}:${active.accessToken}`}
          workspace={view.kind === "ready" ? view.workspace : null}
          ids={ids}
          names={names}
          selected={selected}
          onChange={choose}
          onAccess={updateAccess}
          reload={reload}
        />
      )}
    </div>
  );
}

function ReviewToolbar({
  ids,
  names,
  selected,
  onChange,
  onReload,
  reloadDisabled,
}: {
  ids: number[];
  names: Map<number, string>;
  selected: number | null;
  onChange: (id: number) => void;
  onReload: () => void;
  reloadDisabled: boolean;
}) {
  const hasSwitcher = ids.length > 1;
  return (
    <div className={`flex flex-col gap-3 sm:flex-row sm:items-end ${
      hasSwitcher ? "sm:justify-between" : "items-end sm:justify-end"
    }`}>
      {hasSwitcher && (
        <div className="min-w-0 w-full sm:max-w-md">
          <BusinessSwitcher ids={ids} names={names} selected={selected} onChange={onChange} />
        </div>
      )}
      <AppButton
        variant="secondary"
        className={hasSwitcher ? "w-full shrink-0 sm:w-auto" : "shrink-0"}
        isDisabled={reloadDisabled}
        onPress={onReload}
      >
        <RotateCw aria-hidden="true" className="size-4!" />
        Reload
      </AppButton>
    </div>
  );
}

function BusinessWorkspace({
  workspace,
  ids,
  names,
  selected,
  onChange,
  onAccess,
  reload,
}: {
  workspace: CollaborationWorkspace | null;
  ids: number[];
  names: Map<number, string>;
  selected: number | null;
  onChange: (id: number) => void;
  onAccess: (
    update: (access: CollaborationWorkspace["access"]) => CollaborationWorkspace["access"],
  ) => void;
  reload: () => void;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [comments, setComments] = useState<Record<number, string>>({});
  const [pending, setPending] = useState<Pending | null>(null);
  const busy = useRef(false);
  const requestedStatus = searchParams.get("status");
  const requestedDeliverable = parsePositiveId(searchParams.get("deliverable"));
  const requestedCampaign = parsePositiveId(searchParams.get("campaign"));
  const campaignFilter = readCampaignFilter(searchParams.get("campaigns"));
  const found = workspace && requestedDeliverable != null
    ? workspace.access.flatMap((entry) => entry.error ? [] : entry.deliverables.flatMap((deliverable) => (
      deliverable.deliverable_id === requestedDeliverable
        ? [{
          deliverable,
          campaignId: entry.campaign.campaign_id,
          campaignStatus: entry.campaign.status,
        }]
        : []
    )))[0] ?? null
    : null;
  const foundTab = found ? reviewTabs.find((tab) => tab.id === found.deliverable.status)?.id ?? null : null;
  const deliverableMatches = found != null && campaignMatches(found.campaignStatus, campaignFilter);
  const requestedEntry = workspace && requestedCampaign != null
    ? workspace.access.find((entry) => !entry.error && entry.campaign.campaign_id === requestedCampaign) ?? null
    : null;
  const campaignLinkMatches = requestedEntry != null && campaignMatches(requestedEntry.campaign.status, campaignFilter);
  // A campaign filter the user selected wins over a deep link that points at a hidden campaign.
  const reviewTab: ReviewTab = deliverableMatches && foundTab
    ? foundTab
    : reviewTabs.some((tab) => tab.id === requestedStatus) ? requestedStatus as ReviewTab : "submitted";
  const targetCampaignId = deliverableMatches
    ? found.campaignId
    : campaignLinkMatches
      ? requestedCampaign
      : null;
  useScrollToId(
    deliverableMatches && found
      ? `deliverable-${found.deliverable.deliverable_id}`
      : targetCampaignId == null ? null : `campaign-${targetCampaignId}`,
    workspace != null,
  );
  if (!workspace) {
    return (
      <div className="flex flex-col gap-4">
        <ReviewToolbar
          ids={ids}
          names={names}
          selected={selected}
          onChange={onChange}
          onReload={reload}
          reloadDisabled
        />
        <LoadingBlock label="Loading deliverables." />
      </div>
    );
  }
  const { session } = workspace;
  const available = workspace.access.filter((entry) => !entry.error);
  const denied = workspace.access.filter((entry) => entry.error);
  const unlinkedBusiness = verifiedBusinessIds(workspace.session).length === 0;
  const currentReview = reviewTabs.find((tab) => tab.id === reviewTab) ?? reviewTabs[0];
  const categoryGroups = reviewGroups(workspace, reviewTab);
  const campaignCounts: Record<CampaignFilter, number> = {
    all: categoryGroups.reduce((total, group) => total + group.deliverables.length, 0),
    open: categoryGroups.filter((group) => group.status === "open").reduce((total, group) => total + group.deliverables.length, 0),
    closed: categoryGroups.filter((group) => group.status === "closed").reduce((total, group) => total + group.deliverables.length, 0),
  };
  const otherCampaigns = campaignCounts.all - campaignCounts.open - campaignCounts.closed;

  function selectReviewTab(next: ReviewTab) {
    const params = new URLSearchParams(searchParams);
    params.set("status", next);
    params.delete("deliverable");
    params.delete("campaign");
    setSearchParams(params, { replace: true });
  }

  function selectCampaignFilter(next: CampaignFilter) {
    const params = new URLSearchParams(searchParams);
    if (next === "all") params.delete("campaigns");
    else params.set("campaigns", next);
    params.delete("deliverable");
    params.delete("campaign");
    if (!params.get("status") && reviewTab !== "submitted") params.set("status", reviewTab);
    setSearchParams(params, { replace: true });
  }

  function showFeedback(next: Feedback) {
    setFeedback(next);
    requestAnimationFrame(() => {
      document.getElementById("collaboration-feedback")?.scrollIntoView({ block: "nearest" });
    });
  }

  function place(deliverable: Deliverable) {
    onAccess((access) => upsertDeliverable(access, deliverable));
  }

  async function review(deliverable: Deliverable, action: "approve" | "revision") {
    const blocked = reviewBlockReason(deliverable.status);
    const comment = comments[deliverable.deliverable_id] ?? "";
    if (busy.current || blocked || !isCurrentSession(session)) return;
    if (action === "revision" && !comment.trim()) return;

    busy.current = true;
    setPending({ id: deliverable.deliverable_id, action });
    setFeedback(null);
    try {
      const updated =
        action === "approve"
          ? await approveDeliverable(deliverable.deliverable_id, comment, session.accessToken)
          : await requestRevision(deliverable.deliverable_id, comment, session.accessToken);
      if (!isCurrentSession(session)) return;
      place(updated);
      setComments((current) => ({ ...current, [deliverable.deliverable_id]: "" }));
      showFeedback({
        tone: "success",
        message: `${action === "approve" ? "Approved" : "Requested a revision for"} "${updated.title}". Status is ${deliverableStatusLabel(updated.status)}.`,
      });
    } catch (error) {
      if (!isCurrentSession(session) || clearSessionIfUnauthorized(error, session)) return;
      showFeedback({ tone: "error", message: collaborationErrorMessage(error) });
    } finally {
      busy.current = false;
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ReviewToolbar
        ids={ids}
        names={names}
        selected={selected}
        onChange={onChange}
        onReload={reload}
        reloadDisabled={pending !== null}
      />

      <div id="collaboration-feedback" aria-live="polite" className={feedback ? undefined : "sr-only"}>
        {feedback && (
          <AppNotice tone={feedback.tone} message={feedback.message} onClose={() => setFeedback(null)} />
        )}
      </div>

      {unlinkedBusiness ? (
        <AppNotice
          tone="info"
          message="This account is not linked to a business, so there are no campaigns to show."
        />
      ) : (
        <>
          {denied.map((entry) => (
            <AppNotice
              key={entry.campaign.campaign_id}
              tone="error"
              message={`${entry.campaign.name}: ${entry.error}`}
            />
          ))}

          {available.length === 0 && workspace.access.length === 0 && (
            <EmptyState
              title="No campaigns to review"
              description="No campaigns for this business included a deliverable list."
            />
          )}

          {available.length > 0 && (
            <CategoryTabs
              label="Deliverable status"
              categories={reviewTabs.map((tab) => ({
                id: tab.id,
                label: tab.label,
                count: reviewGroups(workspace, tab.id).reduce((total, group) => total + group.deliverables.length, 0),
                attention: tab.attention,
              }))}
              selected={reviewTab}
              onSelect={selectReviewTab}
            >
              <div className="mb-4 flex flex-col gap-3">
                <CampaignStatusFilter
                  counts={campaignCounts}
                  selected={campaignFilter}
                  onSelect={selectCampaignFilter}
                />
                {otherCampaigns > 0 && (
                  <p className="text-sm text-[var(--cg-muted)]">
                    {`${otherCampaigns} ${otherCampaigns === 1 ? "deliverable is" : "deliverables are"} in a draft campaign and ${otherCampaigns === 1 ? "stays" : "stay"} available in All.`}
                  </p>
                )}
              </div>
              <ReviewGroup
                empty={filteredEmpty(currentReview.empty, campaignFilter)}
                status={currentReview.id}
                filter={campaignFilter}
                workspace={workspace}
                comments={comments}
                pending={pending}
                onComment={(id, comment) => setComments((current) => ({ ...current, [id]: comment }))}
                onReview={review}
              />
            </CategoryTabs>
          )}
        </>
      )}
    </div>
  );
}

function CampaignStatusFilter({
  counts,
  selected,
  onSelect,
}: {
  counts: Record<CampaignFilter, number>;
  selected: CampaignFilter;
  onSelect: (next: CampaignFilter) => void;
}) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  return (
    <div
      role="group"
      aria-label="Campaign status"
      className="flex w-full flex-col gap-1 rounded-xl bg-[var(--cg-background)] p-1 sm:inline-flex sm:w-auto sm:flex-row"
    >
      {campaignFilters.map((option, index) => (
        <button
          key={option.id}
          ref={(node) => { buttons.current[index] = node; }}
          type="button"
          aria-pressed={selected === option.id}
          className={`cg-focus min-h-11 w-full rounded-lg px-3 py-2 text-left text-sm font-semibold sm:w-auto sm:text-center ${
            selected === option.id
              ? "bg-[var(--cg-primary)] text-white"
              : "text-[var(--cg-muted)] hover:bg-white hover:text-[var(--cg-primary-dark)]"
          }`}
          onClick={() => onSelect(option.id)}
          onKeyDown={(event) => {
            const next = event.key === "ArrowRight" || event.key === "ArrowDown"
              ? Math.min(campaignFilters.length - 1, index + 1)
              : event.key === "ArrowLeft" || event.key === "ArrowUp"
                ? Math.max(0, index - 1)
                : event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? campaignFilters.length - 1
                    : null;
            if (next == null || next === index) return;
            event.preventDefault();
            onSelect(campaignFilters[next].id);
            buttons.current[next]?.focus();
          }}
        >
          {`${option.label} (${counts[option.id]})`}
        </button>
      ))}
    </div>
  );
}

function ReviewGroup({
  empty,
  status,
  filter,
  workspace,
  comments,
  pending,
  onComment,
  onReview,
}: {
  empty: string;
  status: ReviewTab;
  filter: CampaignFilter;
  workspace: CollaborationWorkspace;
  comments: Record<number, string>;
  pending: Pending | null;
  onComment: (id: number, comment: string) => void;
  onReview: (deliverable: Deliverable, action: "approve" | "revision") => void;
}) {
  const location = useLocation();
  const profileReturn = profileReturnFromLocation(location);
  const groups = reviewGroups(workspace, status).filter((group) => campaignMatches(group.status, filter));
  const [singular, plural] = deliverableCountWords[status];
  const viewKey = `${status}:${filter}`;
  const visibleKey = groups.map((group) => String(group.id)).join(",");
  const [expansion, setExpansion] = useState<{ view: string; keys: string[]; managed: boolean }>({
    view: "",
    keys: [],
    managed: false,
  });
  const visibleIds = visibleKey ? visibleKey.split(",") : [];
  if (expansion.view !== viewKey) {
    setExpansion({ view: viewKey, keys: visibleIds, managed: false });
  } else if (!expansion.managed && expansion.keys.join(",") !== visibleKey) {
    setExpansion({ view: viewKey, keys: visibleIds, managed: false });
  }
  const expandedKeys = useMemo(() => {
    const visible = visibleKey ? visibleKey.split(",") : [];
    if (expansion.view !== viewKey || !expansion.managed) return visible;
    const allowed = new Set(visible);
    return expansion.keys.filter((id) => allowed.has(id));
  }, [expansion, viewKey, visibleKey]);

  if (groups.length === 0) {
    return <p className="text-sm text-[var(--cg-muted)]">{empty}</p>;
  }

  return (
    <Accordion
      className="cg-campaign-accordion"
      allowsMultipleExpanded
      expandedKeys={expandedKeys}
      onExpandedChange={(keys) => {
        setExpansion({ view: viewKey, keys: [...keys].map(String), managed: true });
      }}
    >
      {groups.map((group) => {
        const campaignStatus = campaignStatusChip(group.status);
        return (
          <Accordion.Item key={group.id} id={String(group.id)}>
            <Accordion.Heading>
              <Accordion.Trigger className="min-w-0 items-start gap-3">
                <span className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block wrap-anywhere text-base font-semibold text-[var(--cg-text)]">{group.name}</span>
                    <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm font-normal text-[var(--cg-muted)]">
                      <span>{countLabel(group.creators, "creator with deliverables", "creators with deliverables")}</span>
                      <span>{countLabel(group.deliverables.length, singular, plural)}</span>
                    </span>
                  </span>
                  <Chip size="sm" variant="soft" color={campaignStatus.color} className="shrink-0">{campaignStatus.label}</Chip>
                </span>
                <Accordion.Indicator />
              </Accordion.Trigger>
            </Accordion.Heading>
            <Accordion.Panel id={`campaign-${group.id}`} className="scroll-mt-24">
              <Accordion.Body>
                <div className="mb-3 flex flex-col items-start gap-2">
                  {group.requirements ? (
                    <p className="text-sm text-[var(--cg-text)]">
                      <span className="font-medium">Needs</span> {group.requirements}
                    </p>
                  ) : (
                    <p className="text-sm leading-6 text-[var(--cg-muted)]">
                      No deliverable requirements are listed for this campaign.
                    </p>
                  )}
                  {group.businessId != null && (
                    <CampaignApplicationsLink businessId={group.businessId} campaignId={group.id} status={group.status} />
                  )}
                  {group.creatorIds.map((creatorId) => (
                    <div key={creatorId} className="flex flex-col items-start gap-1">
                      <Link to={`/creators/${creatorId}`} state={profileReturn} className={textLinkClass}>
                        {workspace.creatorNames[creatorId] ? `${workspace.creatorNames[creatorId]} profile` : "Creator profile"}
                      </Link>
                      <PublicCreatorSocialLinks creatorId={creatorId} />
                    </div>
                  ))}
                  <PrivateContactNote />
                </div>
                {group.deliverables.map((deliverable) => (
                  <div
                    key={deliverable.deliverable_id}
                    id={`deliverable-${deliverable.deliverable_id}`}
                    tabIndex={-1}
                    aria-label={deliverable.title}
                    className="scroll-mt-24"
                  >
                  <DeliverableReview
                    deliverable={toDeliverableSummary(
                      deliverable,
                      group.name,
                      workspace.creatorNames[deliverable.creator_id],
                    )}
                    comment={comments[deliverable.deliverable_id] ?? ""}
                    onCommentChange={(comment) => onComment(deliverable.deliverable_id, comment)}
                    onApprove={() => onReview(deliverable, "approve")}
                    onRequestRevision={() => onReview(deliverable, "revision")}
                    blockedReason={reviewBlockReason(deliverable.status)}
                    disabled={pending !== null}
                    pending={pending?.id === deliverable.deliverable_id ? pending.action : null}
                  >
                    {status !== "draft" && (
                      <DeliverableFeedback deliverable={deliverable} session={workspace.session} />
                    )}
                  </DeliverableReview>
                  </div>
                ))}
              </Accordion.Body>
            </Accordion.Panel>
          </Accordion.Item>
        );
      })}
    </Accordion>
  );
}
