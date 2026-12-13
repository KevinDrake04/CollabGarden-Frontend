import { useMemo } from "react";
import { useSearchParams } from "react-router";
import type { ApplicationStatus, Campaign, CampaignApplication } from "../../../api/campaigns";
import { applicationBlocksOpportunity, isAvailableOpportunity } from "../../../utils/campaignAvailability";
import { AppButton, AppNotice, LoadingSkeleton } from "../../../components";
import {
  applicationTabs,
  CreatorApplicationFeedback,
  CreatorApplicationHistory,
  useCreatorApplications,
} from "../../campaigns/CreatorApplications";
import { AvailableCampaigns } from "../../campaigns/AvailableCampaigns";
import { filterCampaignCatalog, readCampaignFilters } from "../../campaigns/campaignDiscovery";
import { OpportunityList, useOpportunities } from "../../campaigns/OpportunityList";
import { parsePositiveId, useScrollToId } from "../shared/deepLink";
import { CategoryTabs } from "../shared/CategoryTabs";
import {
  AccountCheck,
  titleClass,
  useWorkspaceSession,
  WorkspaceAccess,
} from "../shared/workspaceSession";

const categories = [
  { id: "available", label: "Available", attention: false },
  ...applicationTabs,
] as const;

type OpportunityCategory = (typeof categories)[number]["id"];

function campaignsForStatus(campaigns: readonly Campaign[], items: readonly CampaignApplication[], status: ApplicationStatus) {
  const ids = new Set(items.filter((item) => item.status === status).map((item) => item.campaign_id));
  return campaigns.filter((campaign) => ids.has(campaign.campaign_id));
}

function historyForStatus(campaigns: readonly Campaign[], items: readonly CampaignApplication[], status: ApplicationStatus) {
  const listed = new Set(campaigns.map((campaign) => campaign.campaign_id));
  return items.filter((item) => item.status === status && !listed.has(item.campaign_id));
}

export default function CreatorOpportunitiesPage() {
  const { session, accountState, accountError, retry } = useWorkspaceSession();
  const ready = accountState === "ready" && session?.role === "creator";
  const applications = useCreatorApplications(ready ? session : null);
  const {
    load: opportunities,
    counties,
    countyStatus,
    countyLookupSettled,
    retry: retryOpportunities,
  } = useOpportunities(ready);
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get("status");
  const category: OpportunityCategory = categories.some((tab) => tab.id === requested)
    ? requested as OpportunityCategory
    : "available";
  const applicationId = parsePositiveId(searchParams.get("application"));

  function selectCategory(next: OpportunityCategory) {
    const params = new URLSearchParams(searchParams);
    if (next === "available") params.delete("status");
    else params.set("status", next);
    params.delete("application");
    setSearchParams(params, { replace: true });
  }
  const items = applications.load.status === "ready" ? applications.load.items : [];
  const campaigns = opportunities.status === "ready" ? opportunities.campaigns : [];
  const blockingIds = new Set(items.filter((item) => applicationBlocksOpportunity(item.status)).map((item) => item.campaign_id));
  // A withdrawn application can be submitted again, so it does not keep the campaign out of Available.
  const available = campaigns.filter((campaign) => isAvailableOpportunity(campaign) && !blockingIds.has(campaign.campaign_id));
  const opportunityFilters = useMemo(
    () => readCampaignFilters(searchParams),
    [searchParams],
  );
  const availableCatalog = opportunities.status === "ready"
    ? filterCampaignCatalog({
      campaigns: available,
      filters: opportunityFilters,
      businesses: opportunities.businesses,
      counties,
      countyStatus,
      countyLookupSettled,
      mode: "opportunity",
    })
    : null;
  const availableCount = availableCatalog && !availableCatalog.pending && !availableCatalog.failed
    ? availableCatalog.matched.length
    : available.length;
  const showCategories = ready && applications.load.status === "ready" && opportunities.status !== "loading";
  useScrollToId(applicationId == null ? null : `application-${applicationId}`, showCategories);
  const statusTab = applicationTabs.find((tab) => tab.id === category);
  const statusCampaigns = statusTab ? campaignsForStatus(campaigns, items, statusTab.id) : [];
  const statusHistory = statusTab ? historyForStatus(campaigns, items, statusTab.id) : [];
  const opportunityError = opportunities.status === "error" ? (
    <div className="space-y-3">
      <AppNotice tone="error" message={opportunities.message} />
      <AppButton variant="secondary" onPress={retryOpportunities}>
        Try again
      </AppButton>
    </div>
  ) : null;

  if (!session || session.role !== "creator") {
    return (
      <WorkspaceAccess
        title="Opportunities"
        role="creator"
        session={session}
        from="/dashboard/creator/opportunities"
        signedOut="Sign in with a creator account to see open campaigns."
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="max-w-2xl">
        <h1 className={titleClass}>Opportunities</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--cg-muted)]">
          Apply to open campaigns from local businesses and check your application status.
        </p>
      </div>

      <AccountCheck state={accountState} message={accountError} onRetry={retry} />

      {ready && <CreatorApplicationFeedback applications={applications} />}

      {ready && opportunities.status === "loading" && (
        <div className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Loading open campaigns">
          <LoadingSkeleton lines={3} />
          <LoadingSkeleton lines={3} />
        </div>
      )}
      {ready && !showCategories && opportunityError}

      {ready && applications.load.status === "error" && opportunities.status === "ready" && available.length > 0 && (
        <OpportunityList
          campaigns={available}
          businesses={opportunities.businesses}
          counties={counties}
          session={session}
          applications={applications}
        />
      )}

      {showCategories && (
        <CategoryTabs
          label="Opportunities"
          categories={categories.map((tab) => ({
            id: tab.id,
            label: tab.label,
            count: tab.id === "available"
              ? availableCount
              : items.filter((item) => item.status === tab.id).length,
            attention: tab.attention,
          }))}
          selected={category}
          onSelect={selectCategory}
        >
          {category === "available" && (opportunityError ?? (
            opportunities.status === "ready" && availableCatalog && (
              <AvailableCampaigns
                filters={opportunityFilters}
                catalog={availableCatalog}
                total={available.length}
                businesses={opportunities.businesses}
                counties={opportunities.counties}
                session={session}
                applications={applications}
                currentApplicationId={applicationId}
                onRetry={retryOpportunities}
              />
            )
          ))}
          {statusTab && statusCampaigns.length === 0 && statusHistory.length === 0 && (
            <p className="text-sm text-[var(--cg-muted)]">{statusTab.empty}</p>
          )}
          {(statusCampaigns.length > 0 || statusHistory.length > 0) && (
            <div className="grid items-stretch gap-3 md:grid-cols-2">
              {statusCampaigns.length > 0 && opportunities.status === "ready" && (
                <OpportunityList
                  embedded
                  campaigns={statusCampaigns}
                  businesses={opportunities.businesses}
                  counties={counties}
                  session={session}
                  applications={applications}
                  currentApplicationId={applicationId}
                  showWithdrawnApplication
                />
              )}
              {statusHistory.length > 0 && (
                <CreatorApplicationHistory
                  embedded
                  items={statusHistory}
                  session={session}
                  reload={applications.reload}
                  mutations={applications.mutations}
                  explainMissingTerms
                />
              )}
            </div>
          )}
        </CategoryTabs>
      )}
    </div>
  );
}
