import { useRef, useState } from "react";
import { Link } from "react-router";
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
import { BusinessSwitcher, useBusinessNames } from "../shared/selectedBusiness";
import {
  approveDeliverable,
  collaborationErrorMessage,
  requestRevision,
  upsertDeliverable,
  type CollaborationWorkspace,
  type Deliverable,
} from "../../../api/collaborations";
import { isCurrentSession, roleHome } from "../../auth/session";
import { CategoryTabs } from "../shared/CategoryTabs";
import { DeliverableFeedback } from "../shared/DeliverableFeedback";
import { clearSessionIfUnauthorized, useRoleWorkspace } from "../shared/useRoleWorkspace";
import { linkClass, signedInAs, textLinkClass, titleClass } from "../shared/workspaceSession";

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
        <Link to="/dashboard/business" className={textLinkClass}>
          Overview
        </Link>
        <h1 className={`mt-3 ${titleClass}`}>
          Review deliverables
        </h1>
        <p className="mt-2 text-sm leading-6 text-[var(--cg-muted)]">
          Approve submitted deliverables or request a revision for this business.
        </p>
      </div>

      <BusinessSwitcher ids={ids} names={names} selected={selected} onChange={choose} />

      {(view.kind === "checking" || view.kind === "loading") && (
        <LoadingBlock label={view.kind === "checking" ? "Checking this account..." : "Loading deliverables."} />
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

      {active && (
        <BusinessWorkspace
          key={`${active.userId}:${active.accessToken}`}
          workspace={view.kind === "ready" ? view.workspace : null}
          onAccess={updateAccess}
          reload={reload}
        />
      )}
    </div>
  );
}

function BusinessWorkspace({
  workspace,
  onAccess,
  reload,
}: {
  workspace: CollaborationWorkspace | null;
  onAccess: (
    update: (access: CollaborationWorkspace["access"]) => CollaborationWorkspace["access"],
  ) => void;
  reload: () => void;
}) {
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [comments, setComments] = useState<Record<number, string>>({});
  const [pending, setPending] = useState<Pending | null>(null);
  const [reviewTab, setReviewTab] = useState<ReviewTab>("submitted");
  const busy = useRef(false);
  if (!workspace) return null;
  const { session } = workspace;
  const available = workspace.access.filter((entry) => !entry.error);
  const denied = workspace.access.filter((entry) => entry.error);
  const unlinkedBusiness = verifiedBusinessIds(workspace.session).length === 0;
  const currentReview = reviewTabs.find((tab) => tab.id === reviewTab) ?? reviewTabs[0];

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
    <>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <AppButton variant="secondary" isDisabled={pending !== null} onPress={reload}>
          <RotateCw aria-hidden="true" className="size-4!" />
          Reload
        </AppButton>
      </div>

      <div id="collaboration-feedback" aria-live="polite">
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
              onSelect={setReviewTab}
            >
              <ReviewGroup
                empty={currentReview.empty}
                status={currentReview.id}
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
    </>
  );
}

function ReviewGroup({
  empty,
  status,
  workspace,
  comments,
  pending,
  onComment,
  onReview,
}: {
  empty: string;
  status: ReviewTab;
  workspace: CollaborationWorkspace;
  comments: Record<number, string>;
  pending: Pending | null;
  onComment: (id: number, comment: string) => void;
  onReview: (deliverable: Deliverable, action: "approve" | "revision") => void;
}) {
  const groups = reviewGroups(workspace, status);
  const [singular, plural] = deliverableCountWords[status];

  if (groups.length === 0) {
    return <p className="text-sm text-[var(--cg-muted)]">{empty}</p>;
  }

  return (
    <Accordion
      key={status}
      className="cg-campaign-accordion"
      allowsMultipleExpanded
      defaultExpandedKeys={groups
        .filter((group) => status === "submitted" || group.status !== "closed")
        .map((group) => String(group.id))}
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
            <Accordion.Panel>
              <Accordion.Body className="flex flex-col gap-3 px-3 pb-3 text-[var(--cg-text)]">
                {group.deliverables.map((deliverable) => (
                  <DeliverableReview
                    key={deliverable.deliverable_id}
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
                ))}
              </Accordion.Body>
            </Accordion.Panel>
          </Accordion.Item>
        );
      })}
    </Accordion>
  );
}
