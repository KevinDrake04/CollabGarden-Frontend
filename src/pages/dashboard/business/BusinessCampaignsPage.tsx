import { useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { AppButton, AppNotice, DashboardEmptyState, LoadingSkeleton } from "../../../components";
import { verifiedBusinessIds } from "../../../api/auth";
import { type CampaignStatus } from "../../../api/campaigns";
import { loadCounties, type County } from "../../../api/directory";
import { useOwnProfile } from "../../auth/workspaceProfile";
import { BusinessApprovalNotice } from "./BusinessApprovalNotice";
import { CampaignGrid } from "./BusinessDashboard";
import { useBusinessCampaigns } from "./useBusinessCampaigns";
import { parsePositiveId, useScrollToId } from "../shared/deepLink";
import { CategoryTabs } from "../shared/CategoryTabs";
import { BusinessSwitcher, useBusinessNames, useSelectedBusiness } from "../shared/selectedBusiness";
import {
  AccountCheck,
  linkClass,
  titleClass,
  useWorkspaceSession,
  WorkspaceAccess,
} from "../shared/workspaceSession";

// Active is the open status. Draft and closed keep their own statuses.
const campaignTabs = [
  { id: "open", label: "Active", empty: "No active campaigns." },
  { id: "draft", label: "Drafts", empty: "No drafts." },
  { id: "closed", label: "Closed", empty: "No closed campaigns." },
] as const satisfies readonly { id: CampaignStatus; label: string; empty: string }[];

type CreatedCampaign = {
  status: CampaignStatus;
  success: string;
  notice: string | null;
};

function createdCampaign(state: unknown): CreatedCampaign | null {
  if (!state || typeof state !== "object" || !("campaignCreated" in state)) return null;
  const value = state.campaignCreated;
  if (!value || typeof value !== "object") return null;
  const status = "status" in value ? value.status : null;
  const success = "success" in value ? value.success : null;
  const notice = "notice" in value ? value.notice : null;
  if ((status !== "draft" && status !== "open" && status !== "closed") || typeof success !== "string" || !success.trim()) {
    return null;
  }
  return {
    status,
    success,
    notice: typeof notice === "string" && notice.trim() ? notice : null,
  };
}

export default function BusinessCampaignsPage() {
  const { session, accountState, accountError, retry } = useWorkspaceSession();
  const ids = session?.role === "business" ? verifiedBusinessIds(session) : [];
  const ready = accountState === "ready" && session?.role === "business";
  const { selected, choose } = useSelectedBusiness(session?.userId ?? null, ids, session?.businessId ?? null, ready);
  const names = useBusinessNames(ready && ids.length > 1 ? ids : []);
  const {
    load: campaignLoad,
    retry: retryCampaigns,
    applyConfirmedClose,
  } = useBusinessCampaigns(ready ? session : null);
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const ownBusiness = useOwnProfile(ready ? session : null, "business", true);
  const created = createdCampaign(location.state);
  const [creationNotice, setCreationNotice] = useState<CreatedCampaign | null>(created);
  const [counties, setCounties] = useState<County[]>([]);
  const hasBusinesses = ids.length > 0;

  useEffect(() => {
    if (!ready || !hasBusinesses) return;
    const controller = new AbortController();
    loadCounties().then((items) => {
      if (!controller.signal.aborted) setCounties(items);
    }).catch(() => {});
    return () => controller.abort();
  }, [ready, hasBusinesses]);

  const campaigns = campaignLoad.status === "ready"
    ? campaignLoad.campaigns.filter((campaign) => campaign.business_id === selected)
    : [];
  const requestedCampaignId = parsePositiveId(searchParams.get("campaign"));
  const requestedCampaign = campaigns.find((campaign) => campaign.campaign_id === requestedCampaignId) ?? null;
  const requestedStatus = searchParams.get("status");
  const urlStatus = campaignTabs.some((tab) => tab.id === requestedStatus)
    ? requestedStatus as CampaignStatus
    : null;
  const campaignTab = requestedCampaign?.status ?? urlStatus ?? created?.status ?? "open";
  const selectedTab = campaignTabs.find((tab) => tab.id === campaignTab) ?? campaignTabs[0];
  const visibleCampaigns = campaigns.filter((campaign) => campaign.status === selectedTab.id);
  useScrollToId(
    requestedCampaign && requestedCampaign.status === campaignTab ? `campaign-${requestedCampaign.campaign_id}` : null,
    campaignLoad.status === "ready",
  );

  if (!session || session.role !== "business") {
    return (
      <WorkspaceAccess
        title="My Campaigns"
        role="business"
        session={session}
        from="/dashboard/business/campaigns"
        signedOut="Sign in with a business account to see your campaigns."
      />
    );
  }

  function selectCampaignTab(next: CampaignStatus) {
    const params = new URLSearchParams(searchParams);
    params.set("status", next);
    params.delete("campaign");
    setSearchParams(params);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className={titleClass}>My Campaigns</h1>
          {ready && (
            <Link to="/campaigns/new" className={linkClass}>Create campaign</Link>
          )}
        </div>
        {ready && (
          <BusinessSwitcher ids={ids} names={names} selected={selected} onChange={choose} />
        )}
      </div>

      <AccountCheck state={accountState} message={accountError} onRetry={retry} />
      {creationNotice && (
        <div className="space-y-3">
          {creationNotice.success && (
            <AppNotice
              tone="success"
              message={creationNotice.success}
              onClose={() => setCreationNotice((current) => current?.notice ? { ...current, success: "" } : null)}
            />
          )}
          {creationNotice.notice && (
            <AppNotice
              tone="info"
              message={creationNotice.notice}
              onClose={() => setCreationNotice((current) => current?.success ? { ...current, notice: null } : null)}
            />
          )}
        </div>
      )}
      {ready && (
        <BusinessApprovalNotice profile={ownBusiness} businessId={selected} />
      )}

      {ready && ids.length === 0 && (
        <AppNotice
          tone="info"
          message="This account is not linked to a business, so there are no campaigns to show."
        />
      )}

      {ready && ids.length > 0 && campaignLoad.status === "loading" && (
        <div className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Loading campaigns">
          <LoadingSkeleton lines={3} />
          <LoadingSkeleton lines={3} />
        </div>
      )}
      {ready && campaignLoad.status === "error" && (
        <div className="space-y-3">
          <AppNotice tone="error" message={campaignLoad.message} />
          <AppButton variant="secondary" onPress={retryCampaigns}>
            Try again
          </AppButton>
        </div>
      )}
      {ready && campaignLoad.status === "ready" && campaigns.length === 0 && (
        <DashboardEmptyState message="No campaigns were returned for this business." />
      )}
      {ready && campaignLoad.status === "ready" && campaigns.length > 0 && (
        <CategoryTabs
          label="Campaign status"
          categories={campaignTabs.map((tab) => ({
            id: tab.id,
            label: tab.label,
            count: campaigns.filter((campaign) => campaign.status === tab.id).length,
          }))}
          selected={campaignTab}
          onSelect={selectCampaignTab}
        >
          {visibleCampaigns.length > 0 ? (
            <CampaignGrid
              campaigns={visibleCampaigns}
              counties={counties}
              session={session}
              selectedBusinessId={selected}
              onClosed={applyConfirmedClose}
              activeCampaignId={requestedCampaignId}
            />
          ) : (
            <DashboardEmptyState message={selectedTab.empty} />
          )}
        </CategoryTabs>
      )}
    </div>
  );
}
