import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { BadgeCheck, ClipboardList, Sparkles } from "lucide-react";
import {
  AppButton,
  AppNotice,
  DashboardEmptyState,
  DashboardStatCard,
  LoadingSkeleton,
} from "../../../components";
import {
  collaborationErrorMessage,
  deliverableStatusCounts,
  incompleteDeliverablesMessage,
  loadCreatorCampaignDeliverables,
  type CampaignAccess,
} from "../../../api/collaborations";
import { isCurrentSession, type Session } from "../../auth/session";
import { resolveCreatorId, useWorkspaceProfile } from "../../auth/workspaceProfile";
import { CreatorApplicationFeedback, CreatorApplicationHistory, useCreatorApplications } from "../../campaigns/CreatorApplications";
import { DeliverableOverview } from "../shared/DeliverableOverview";
import { clearSessionIfUnauthorized } from "../shared/useRoleWorkspace";
import { OpportunityList, useOpportunities } from "../../campaigns/OpportunityList";
import { useVisibleRefresh } from "../../../utils/useVisibleRefresh";
import {
  AccountCheck,
  textLinkClass,
  sectionTitleClass,
  titleClass,
  useWorkspaceSession,
  WorkspaceAccess,
} from "../shared/workspaceSession";

type DeliverableLoad =
  | { status: "idle" | "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; session: Session; access: CampaignAccess[]; incomplete: boolean };

export default function CreatorDashboard() {
  const { session, account, accountState, accountError, retry } = useWorkspaceSession();
  const ready = accountState === "ready" && session?.role === "creator";
  const applications = useCreatorApplications(ready ? session : null);
  const profile = useWorkspaceProfile(session, ready ? account : null);
  const { load: opportunities, retry: retryOpportunities } = useOpportunities(ready);
  const [deliverables, setDeliverables] = useState<DeliverableLoad>({ status: "idle" });
  const [deliverableAttempt, setDeliverableAttempt] = useState(0);
  const deliverableGeneration = useRef(0);
  const deliverableFlight = useRef<AbortController | null>(null);
  const creatorId = account?.creatorId ?? null;
  const applicationStatus = applications.load.status;
  const acceptedCampaigns = applicationStatus === "ready" ? [...new Set(applications.load.items
    .filter((item) => item.status === "accepted" && (creatorId == null || item.creator_id === creatorId))
    .map((item) => item.campaign_id))].sort().join(",") : "";

  async function readDeliverables(signal: AbortSignal, quiet: boolean, seen: number) {
    if (!session) return;
    if (!quiet) setDeliverables({ status: "loading" });
    try {
      const items = applications.load.status === "ready" ? applications.load.items : null;
      const { access, incomplete } = await loadCreatorCampaignDeliverables(
        session, await resolveCreatorId(session, creatorId), signal, items,
      );
      if (signal.aborted || seen !== deliverableGeneration.current || !isCurrentSession(session)) return;
      setDeliverables({ status: "ready", session, access, incomplete });
    } catch (error: unknown) {
      if (signal.aborted || seen !== deliverableGeneration.current || !isCurrentSession(session)) return;
      if (clearSessionIfUnauthorized(error, session)) return;
      if (quiet) return;
      setDeliverables({ status: "error", message: collaborationErrorMessage(error) });
    }
  }

  useEffect(() => {
    if (!ready || !session || applicationStatus === "loading") {
      deliverableGeneration.current += 1;
      deliverableFlight.current?.abort();
      deliverableFlight.current = null;
      setDeliverables({ status: "idle" });
      return;
    }
    const controller = new AbortController();
    deliverableFlight.current?.abort();
    deliverableFlight.current = controller;
    const seen = ++deliverableGeneration.current;
    const quiet = deliverables.status === "ready" && deliverables.session === session;
    void readDeliverables(controller.signal, quiet, seen).finally(() => {
      if (deliverableFlight.current === controller) deliverableFlight.current = null;
    });
    return () => controller.abort();
  }, [ready, session, creatorId, applicationStatus, acceptedCampaigns, deliverableAttempt]);

  useVisibleRefresh((signal) => {
    if (deliverableFlight.current && !deliverableFlight.current.signal.aborted) return;
    const controller = new AbortController();
    deliverableFlight.current = controller;
    const seen = deliverableGeneration.current;
    return readDeliverables(AbortSignal.any([signal, controller.signal]), true, seen).finally(() => {
      if (deliverableFlight.current === controller) deliverableFlight.current = null;
    });
  }, ready && applicationStatus === "ready");

  if (!session || session.role !== "creator") {
    return (
      <WorkspaceAccess
        title="Creator dashboard"
        role="creator"
        session={session}
        from="/dashboard/creator"
        signedOut="Sign in with a creator account to see your account and open campaigns."
      />
    );
  }

  const displayName = profile?.name.trim() || account?.displayName;
  const openCount = opportunities.status === "ready" ? opportunities.campaigns.length : null;
  const applicationStatusByCampaign = applications.load.status === "ready"
    ? new Map(applications.load.items.map((item) => [item.campaign_id, item.status]))
    : null;
  const featuredCampaigns = opportunities.status === "ready"
    ? [...opportunities.campaigns].sort((left, right) => {
      const rank = (campaignId: number) => {
        const status = applicationStatusByCampaign?.get(campaignId);
        if (!status) return 0;
        if (status === "pending") return 1;
        return 2;
      };
      return rank(left.campaign_id) - rank(right.campaign_id);
    }).slice(0, 3)
    : [];
  const workspace = deliverables.status === "ready" && deliverables.session === session ? deliverables : null;
  const deliverableCounts = workspace && !workspace.incomplete ? deliverableStatusCounts(workspace.access) : null;
  let deliverableStatus: "loading" | "error" | "ready" = "loading";
  if (deliverables.status === "error") deliverableStatus = "error";
  if (workspace) deliverableStatus = "ready";

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-5">
        <div className="max-w-2xl">
          <h1 className={`break-words ${titleClass}`}>{displayName ? `Welcome, ${displayName}` : "Welcome"}</h1>
          {profile?.description?.trim() && <p className="mt-2 text-sm leading-6 text-[var(--cg-muted)]">{profile.description.trim()}</p>}
        </div>

        <AccountCheck state={accountState} message={accountError} onRetry={retry} />

        {ready && (
          <section aria-label="Summary">
            <div className="grid gap-3 sm:grid-cols-3">
              <DashboardStatCard
                label="Open campaigns"
                value={openCount ?? "-"}
                icon={<Sparkles size={20} aria-hidden="true" />}
              />
              <DashboardStatCard
                label="Submitted deliverables"
                value={deliverableCounts ? deliverableCounts.submitted : "-"}
                icon={<ClipboardList size={20} aria-hidden="true" />}
              />
              <DashboardStatCard
                label="Approved deliverables"
                value={deliverableCounts ? deliverableCounts.approved : "-"}
                icon={<BadgeCheck size={20} aria-hidden="true" />}
              />
            </div>
          </section>
        )}
      </div>

      {ready && (
        <div className="flex flex-col gap-8">
          <section aria-label="My applications" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className={sectionTitleClass}>My applications</h2>
              <Link to="/dashboard/creator/opportunities" className={textLinkClass}>
                View applications
              </Link>
            </div>
            <CreatorApplicationFeedback applications={applications} />
            {applications.load.status === "ready" && (
              <CreatorApplicationHistory
                items={applications.load.items}
                focus={["pending", "accepted"]}
                limit={3}
                moreHref="/dashboard/creator/opportunities"
              />
            )}
          </section>

          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className={sectionTitleClass}>Opportunities</h2>
              <Link to="/dashboard/creator/opportunities" className={textLinkClass}>
                View opportunities
              </Link>
            </div>
            {opportunities.status === "loading" && (
              <div aria-busy="true">
                <p className="text-sm text-[var(--cg-muted)]" role="status">Loading open campaigns</p>
                <div className="mt-3 grid gap-4 md:grid-cols-2">
                  <LoadingSkeleton variant="card" decorative />
                  <div className="hidden md:block"><LoadingSkeleton variant="card" decorative /></div>
                </div>
              </div>
            )}
            {opportunities.status === "error" && (
              <div className="space-y-3">
                <AppNotice tone="error" message={opportunities.message} />
                <AppButton variant="secondary" onPress={retryOpportunities}>
                  Try again
                </AppButton>
              </div>
            )}
            {opportunities.status === "ready" && opportunities.campaigns.length === 0 && (
              <DashboardEmptyState title="No open campaigns" message="Check back for new collaborations from local businesses." />
            )}
            {opportunities.status === "ready" && opportunities.campaigns.length > 0 && (
              <OpportunityList
                campaigns={featuredCampaigns}
                businesses={opportunities.businesses}
                counties={opportunities.counties}
                session={session}
                applications={applications}
              />
            )}
          </section>

          <section className="flex flex-col gap-3">
            <DeliverableOverview
              title="My Deliverables"
              status={deliverableStatus}
              access={workspace?.access ?? []}
              message={deliverables.status === "error" ? deliverables.message : workspace?.incomplete ? incompleteDeliverablesMessage : ""}
              onRetry={() => setDeliverableAttempt((value) => value + 1)}
              emptyTitle="No deliverables yet"
              emptyMessage="Campaigns will appear here after you’re assigned. You can create and track your work in My Deliverables."
              actionHref="/dashboard/creator/deliverables"
              actionLabel="Open deliverables"
              limit={3}
              priority={["revision_requested", "draft", "submitted", "approved"]}
            />
          </section>
        </div>
      )}
    </div>
  );
}
