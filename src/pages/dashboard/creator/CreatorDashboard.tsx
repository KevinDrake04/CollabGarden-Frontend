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
import { countyNameForId } from "../../../api/directory";
import { applicationBlocksOpportunity, isAvailableOpportunity } from "../../../utils/campaignAvailability";
import { isCurrentSession, type Session } from "../../auth/session";
import { resolveCreatorId, useOwnProfile, useWorkspaceProfile } from "../../auth/workspaceProfile";
import { CreatorApplicationFeedback, CreatorApplicationHistory, useCreatorApplications } from "../../campaigns/CreatorApplications";
import { preferredStatus } from "../shared/deepLink";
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
  const creatorProfile = useOwnProfile(ready ? session : null, "creator");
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
  const openCount = opportunities.status === "ready"
    ? opportunities.campaigns.filter((campaign) => isAvailableOpportunity(campaign)).length
    : null;
  const appliedIds = applications.load.status === "ready"
    ? new Set(applications.load.items.filter((item) => applicationBlocksOpportunity(item.status)).map((item) => item.campaign_id))
    : null;
  const countyId = creatorProfile?.county_id ?? null;
  const countyName = countyId == null || opportunities.status !== "ready"
    ? ""
    : countyNameForId(countyId, opportunities.counties);
  const countyCampaigns = opportunities.status === "ready" && countyId != null
    ? opportunities.campaigns.filter((campaign) =>
      isAvailableOpportunity(campaign) && campaign.county_ids.includes(countyId))
    : [];
  const nearbyCampaigns = appliedIds
    ? countyCampaigns
      .filter((campaign) => !appliedIds.has(campaign.campaign_id))
      .sort((left, right) => (left.ends_on ?? "9999").localeCompare(right.ends_on ?? "9999") || left.name.localeCompare(right.name))
      .slice(0, 3)
    : [];
  const countyLabelText = countyName ? `${countyName} County` : "your county";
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
                href="/discover?type=campaign"
                icon={<Sparkles size={20} aria-hidden="true" />}
              />
              <DashboardStatCard
                label="Submitted deliverables"
                value={deliverableCounts ? deliverableCounts.submitted : "-"}
                href="/dashboard/creator/deliverables?status=submitted"
                icon={<ClipboardList size={20} aria-hidden="true" />}
              />
              <DashboardStatCard
                label="Approved deliverables"
                value={deliverableCounts ? deliverableCounts.approved : "-"}
                href="/dashboard/creator/deliverables?status=approved"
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
                session={session}
                reload={applications.reload}
                mutations={applications.mutations}
              />
            )}
          </section>

          <section aria-label="Nearby opportunities" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className={sectionTitleClass}>Nearby opportunities</h2>
              <Link to="/discover?type=campaign" className={textLinkClass}>
                View all opportunities
              </Link>
            </div>
            {(opportunities.status === "loading" || creatorProfile === undefined || applications.load.status === "loading") && opportunities.status !== "error" && (
              <div aria-busy="true">
                <p className="text-sm text-[var(--cg-muted)]" role="status">Loading nearby campaigns</p>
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
            {opportunities.status === "ready" && creatorProfile !== undefined && applications.load.status === "error" && (
              <div className="space-y-3">
                <AppNotice tone="error" message="Nearby opportunities stay hidden until your applications can be checked." />
                <AppButton variant="secondary" onPress={applications.retry}>
                  Try again
                </AppButton>
              </div>
            )}
            {opportunities.status === "ready" && applications.load.status === "ready" && creatorProfile !== undefined && countyId == null && (
              <div className="space-y-3">
                <DashboardEmptyState
                  title="Add your county"
                  message="Add a county to your profile to see open campaigns near you."
                />
                <Link to="/dashboard/creator/account" className={textLinkClass}>
                  Update profile
                </Link>
              </div>
            )}
            {opportunities.status === "ready" && applications.load.status === "ready" && countyId != null && nearbyCampaigns.length === 0 && (
              <DashboardEmptyState
                title="No nearby opportunities"
                message={countyCampaigns.length > 0
                  ? `You've already applied to the open campaigns in ${countyLabelText}.`
                  : `No open campaigns in ${countyLabelText} right now.`}
              />
            )}
            {opportunities.status === "ready" && applications.load.status === "ready" && nearbyCampaigns.length > 0 && (
              <div className="space-y-3">
                <p className="text-sm text-[var(--cg-muted)]">
                  {`Open campaigns in ${countyLabelText} you can apply to.`}
                </p>
                <OpportunityList
                  campaigns={nearbyCampaigns}
                  businesses={opportunities.businesses}
                  counties={opportunities.counties}
                  session={session}
                  applications={applications}
                />
              </div>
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
              emptyMessage="Apply to a campaign. After the business accepts, you can create and track the work in My Deliverables."
              actionHref="/dashboard/creator/deliverables"
              actionLabel="Open deliverables"
              limit={3}
              priority={["revision_requested", "draft", "submitted", "approved"]}
              campaignHref={(entry) => {
                const status = preferredStatus(
                  entry.deliverables.map((deliverable) => deliverable.status),
                  ["revision_requested", "draft", "submitted", "approved"],
                );
                const params = new URLSearchParams({
                  status,
                  campaign: String(entry.campaign.campaign_id),
                });
                return `/dashboard/creator/deliverables?${params}`;
              }}
              deliverableHref={(entry, deliverable) => {
                const params = new URLSearchParams({
                  status: deliverable.status,
                  campaign: String(entry.campaign.campaign_id),
                  deliverable: String(deliverable.deliverable_id),
                });
                return `/dashboard/creator/deliverables?${params}`;
              }}
            />
          </section>
        </div>
      )}
    </div>
  );
}
