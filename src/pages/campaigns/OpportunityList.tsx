import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Session } from "../../api/auth";
import { getOpenCampaignsGeneration, listOpenCampaigns, watchOpenCampaigns, type Campaign } from "../../api/campaigns";
import { loadBusinesses, loadCounties, profilePath, type Business, type County } from "../../api/directory";
import { OpportunityCard, type OpportunityCardProps } from "../../components";
import { profileImageUrl } from "../../api/profileRequest";
import { countyLabel, dateLabel, requirementsLabel } from "../dashboard/shared/campaignLabels";
import { CreatorApplicationAction, type useCreatorApplications } from "./CreatorApplications";

type CampaignLoadError = { status: "error"; message: string };
type CampaignResult = CampaignLoadError | { status: "ready"; campaigns: Campaign[] };

type OpportunityLoad =
  | { status: "loading" }
  | CampaignLoadError
  | { status: "ready"; campaigns: Campaign[]; businesses: Business[]; counties: County[] };

export function useOpportunities(active: boolean, { includeDirectory = true } = {}) {
  const generation = useSyncExternalStore(watchOpenCampaigns, getOpenCampaignsGeneration);
  const [result, setResult] = useState<{ generation: number; load: CampaignResult } | null>(null);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [counties, setCounties] = useState<County[]>([]);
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
  useEffect(() => {
    if (!active || !includeDirectory) return;
    let current = true;
    loadBusinesses().catch(() => []).then((items) => { if (current) setBusinesses(items); });
    loadCounties().catch(() => []).then((items) => { if (current) setCounties(items); });
    return () => { current = false; };
  }, [active, includeDirectory, attempt]);

  const campaignLoad = active ? currentLoad ?? displayedLoad.current : null;
  const load: OpportunityLoad = campaignLoad?.status === "ready"
    ? { ...campaignLoad, businesses: includeDirectory ? businesses : [], counties: includeDirectory ? counties : [] }
    : campaignLoad ?? { status: "loading" };

  return {
    load,
    retry: () => {
      setResult(null);
      setAttempt((value) => value + 1);
    },
  };
}

export function OpportunityList({ campaigns, businesses, counties, session, applications, profileLink, publicList = false }: {
  campaigns: Campaign[];
  businesses: Pick<Business, "business_id" | "name" | "logo_url">[];
  counties: County[];
  session: Session | null;
  applications: ReturnType<typeof useCreatorApplications>;
  profileLink?: OpportunityCardProps["businessLink"];
  publicList?: boolean;
}) {
  const businessById = new Map(businesses.map((business) => [business.business_id, business]));
  const applicationByCampaign = new Map(applications.load.status === "ready"
    ? applications.load.items.map((item) => [item.campaign_id, item]) : []);

  return (
    <div className="grid gap-4 md:grid-cols-2">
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
        return (
          <OpportunityCard
            key={campaign.campaign_id}
            {...details}
            businessLink={profileLink ?? { to: profilePath({ id: `business-${campaign.business_id}` }) }}
            description={campaign.description?.trim() || "No description was provided."}
            heading={publicList ? "h2" : "h3"}
            requirements={publicList ? details.requirements : undefined}
          >
            {session?.role === "creator" && applications.load.status === "ready" && (
              <CreatorApplicationAction
                key={`${session.userId}:${session.accessToken}`}
                {...details}
                campaignId={campaign.campaign_id}
                session={session}
                application={applicationByCampaign.get(campaign.campaign_id)}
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
