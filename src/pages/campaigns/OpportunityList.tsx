import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocation } from "react-router";
import type { Session } from "../../api/auth";
import { getOpenCampaignsGeneration, listOpenCampaigns, watchOpenCampaigns, type Campaign } from "../../api/campaigns";
import { loadBusinesses, loadCounties, profilePath, readCounties, type Business, type County } from "../../api/directory";
import { OpportunityCard, type OpportunityCardProps } from "../../components";
import { profileImageUrl } from "../../api/profileRequest";
import { campaignEndHasPassed } from "../../utils/campaignAvailability";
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

type CountyLookup = {
  counties: County[];
  status: CountyStatus;
  settled: boolean;
};

function initialCountyLookup(): CountyLookup {
  const saved = readCounties();
  return {
    counties: saved?.value ?? [],
    status: saved ? "ready" : "loading",
    settled: saved != null,
  };
}

export function useOpportunities(active: boolean, { includeDirectory = true } = {}) {
  const generation = useSyncExternalStore(watchOpenCampaigns, getOpenCampaignsGeneration);
  const [result, setResult] = useState<{ generation: number; load: CampaignResult } | null>(null);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [countyLookup, setCountyLookup] = useState<CountyLookup>(initialCountyLookup);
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
        setCountyLookup({ counties: items, status: "ready", settled: true });
      })
      .catch(() => {
        if (!current) return;
        setCountyLookup((currentLookup) => (
          currentLookup.status === "ready" && currentLookup.settled
            ? currentLookup
            : { ...currentLookup, status: "error" }
        ));
      });
    return () => { current = false; };
  }, [active, includeDirectory, attempt]);

  const campaignLoad = active ? currentLoad ?? displayedLoad.current : null;
  const load: OpportunityLoad = campaignLoad?.status === "ready"
    ? { ...campaignLoad, businesses: includeDirectory ? businesses : [], counties: includeDirectory ? countyLookup.counties : [] }
    : campaignLoad ?? { status: "loading" };

  return {
    load,
    counties: includeDirectory ? countyLookup.counties : [],
    countyStatus: includeDirectory ? countyLookup.status : "ready" as const,
    countyLookupSettled: includeDirectory ? countyLookup.settled : true,
    retry: () => {
      setResult(null);
      setCountyLookup((currentLookup) => ({
        counties: currentLookup.counties,
        status: "loading",
        settled: false,
      }));
      setAttempt((value) => value + 1);
    },
  };
}

export function OpportunityList({
  campaigns, businesses, counties, session, applications, profileLink, publicList = false, discoverFrom,
  currentApplicationId = null, embedded = false, showWithdrawnApplication = false,
}: {
  campaigns: Campaign[];
  businesses: Pick<Business, "business_id" | "name" | "logo_url">[];
  counties: County[];
  session: Session | null;
  applications: ReturnType<typeof useCreatorApplications>;
  profileLink?: OpportunityCardProps["businessLink"];
  publicList?: boolean;
  discoverFrom?: string;
  currentApplicationId?: number | null;
  embedded?: boolean;
  showWithdrawnApplication?: boolean;
}) {
  const location = useLocation();
  const returnTo = discoverFrom ?? `${location.pathname}${location.search}${location.hash}`;
  const businessById = new Map(businesses.map((business) => [business.business_id, business]));
  const applicationByCampaign = new Map(applications.load.status === "ready"
    ? applications.load.items.map((item) => [item.campaign_id, item]) : []);

  const cards = campaigns.map((campaign) => {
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
    const storedApplication = applicationByCampaign.get(campaign.campaign_id);
    const application = storedApplication?.status === "withdrawn" && !showWithdrawnApplication
      ? undefined
      : storedApplication;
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
        requirements={details.requirements || undefined}
        uniform
      >
        {session?.role === "creator" && applications.load.status === "ready" && (
          <CreatorApplicationAction
            key={`${session.userId}:${session.accessToken}`}
            {...details}
            campaignId={campaign.campaign_id}
            businessId={campaign.business_id}
            countyIds={campaign.county_ids}
            ended={campaignEndHasPassed(campaign.ends_on)}
            session={session}
            application={application}
            mutation={applications.mutations.get(campaign.campaign_id)}
            reload={applications.reload}
          />
        )}
      </OpportunityCard>
    );
  });

  if (embedded) return cards;
  return <div className="grid items-stretch gap-3 md:grid-cols-2">{cards}</div>;
}
