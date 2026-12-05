import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocation } from "react-router";
import type { Session } from "../../api/auth";
import { getOpenCampaignsGeneration, listOpenCampaigns, watchOpenCampaigns, type Campaign } from "../../api/campaigns";
import { loadBusinesses, loadCounties, profilePath, readCounties, type Business, type County } from "../../api/directory";
import { OpportunityCard, type OpportunityCardProps } from "../../components";
import { profileImageUrl } from "../../api/profileRequest";
import { countyLabel, dateLabel, requirementsLabel } from "../dashboard/shared/campaignLabels";
import { profileReturnFromLocation, profileReturnState } from "../profiles/ProfileChrome";
import { CreatorApplicationAction, type useCreatorApplications } from "./CreatorApplications";

type CampaignLoadError = { status: "error"; message: string };
type CampaignResult = CampaignLoadError | { status: "ready"; campaigns: Campaign[] };

type OpportunityLoad =
  | { status: "loading" }
  | CampaignLoadError
  | { status: "ready"; campaigns: Campaign[]; businesses: Business[]; counties: County[] };

type CountyStatus = "loading" | "ready" | "error";

export function useOpportunities(active: boolean, { includeDirectory = true } = {}) {
  const generation = useSyncExternalStore(watchOpenCampaigns, getOpenCampaignsGeneration);
  const [result, setResult] = useState<{ generation: number; load: CampaignResult } | null>(null);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [counties, setCounties] = useState<County[]>(() => readCounties()?.value ?? []);
  const [countyStatus, setCountyStatus] = useState<CountyStatus>(() => (readCounties() ? "ready" : "loading"));
  const [attempt, setAttempt] = useState(0);
  const displayedLoad = useRef<CampaignResult | null>(null);
  const currentLoad = result?.generation === generation ? result.load : null;

  // Keep already displayed cards mounted during refresh so their dialogs retain state.
  // A result that was queued before invalidation cannot become the displayed list.
  useLayoutEffect(() => {
    if (!active) displayedLoad.current = null;
    else if (currentLoad && generation === getOpenCampaignsGeneration()) {
      displayedLoad.current = currentLoad.status === "ready" ? currentLoad : null;
    }
  }, [active, currentLoad, generation]);

  useEffect(() => {
    if (!active) return;
    let current = true;
    function apply(load: CampaignResult) {
      if (current && generation === getOpenCampaignsGeneration()) setResult({ generation, load });
    }
    listOpenCampaigns()
      .then((campaigns) => apply({ status: "ready", campaigns }))
      .catch((error: unknown) => apply({
        status: "error", message: error instanceof Error ? error.message : "Couldn't load open campaigns.",
      }));
    return () => { current = false; };
  }, [active, attempt, generation]);

  // Business names and counties can arrive later without holding up current campaigns.
  // A county filter has to tell a lookup that is still running from one that failed.
  useEffect(() => {
    if (!active || !includeDirectory) return;
    let current = true;
    loadBusinesses().catch(() => []).then((items) => { if (current) setBusinesses(items); });
    loadCounties(attempt > 0)
      .then((items) => {
        if (!current) return;
        setCounties(items);
        setCountyStatus("ready");
      })
      .catch(() => {
        if (!current) return;
        setCountyStatus((status) => (status === "ready" ? "ready" : "error"));
      });
    return () => { current = false; };
  }, [active, includeDirectory, attempt]);

  const campaignLoad = active ? currentLoad ?? displayedLoad.current : null;
  const load: OpportunityLoad = campaignLoad?.status === "ready"
    ? { ...campaignLoad, businesses: includeDirectory ? businesses : [], counties: includeDirectory ? counties : [] }
    : campaignLoad ?? { status: "loading" };

  return {
    load,
    countyStatus: includeDirectory ? countyStatus : "ready" as const,
    retry: () => {
      setResult(null);
      setAttempt((value) => value + 1);
    },
  };
}

export function OpportunityList({
  campaigns, businesses, counties, session, applications, profileLink, publicList = false, discoverFrom,
  showRequirements = false, currentApplicationId = null,
}: {
  campaigns: Campaign[];
  businesses: Pick<Business, "business_id" | "name" | "logo_url">[];
  counties: County[];
  session: Session | null;
  applications: ReturnType<typeof useCreatorApplications>;
  profileLink?: OpportunityCardProps["businessLink"];
  publicList?: boolean;
  discoverFrom?: string;
  showRequirements?: boolean;
  currentApplicationId?: number | null;
}) {
  const location = useLocation();
  const returnTo = discoverFrom ?? `${location.pathname}${location.search}${location.hash}`;
  const businessById = new Map(businesses.map((business) => [business.business_id, business]));
  const applicationByCampaign = new Map(applications.load.status === "ready"
    ? applications.load.items.map((item) => [item.campaign_id, item]) : []);

  return (
    <div className="grid gap-3 md:grid-cols-2">
      {campaigns.map((campaign) => {
        const business = businessById.get(campaign.business_id);
        const details = {
          businessName: business?.name.trim() || `Business ${campaign.business_id}`,
          imageUrl: profileImageUrl(business?.logo_url) ?? undefined,
          title: campaign.name,
          location: countyLabel(campaign.county_ids, counties),
          date: dateLabel(campaign),
          offer: campaign.offer_type,
          requirements: requirementsLabel(campaign.deliverable_requirements),
        };
        const application = applicationByCampaign.get(campaign.campaign_id);
        return (
          <OpportunityCard
            key={campaign.campaign_id}
            {...details}
            id={application ? `application-${application.application_id}` : undefined}
            current={application?.application_id === currentApplicationId}
            businessLink={profileLink ?? {
              to: profilePath({ id: `business-${campaign.business_id}` }),
              state: profileReturnState(returnTo) ?? profileReturnFromLocation(location),
            }}
            description={campaign.description?.trim() || "No description was provided."}
            heading={publicList ? "h2" : "h3"}
            requirements={publicList || showRequirements ? details.requirements : undefined}
          >
            {session?.role === "creator" && applications.load.status === "ready" && (
              <CreatorApplicationAction
                key={`${session.userId}:${session.accessToken}`}
                {...details}
                campaignId={campaign.campaign_id}
                session={session}
                application={application}
                mutation={applications.mutations.get(campaign.campaign_id)}
                reload={applications.reload}
              />
            )}
          </OpportunityCard>
        );
      })}
    </div>
  );
}
