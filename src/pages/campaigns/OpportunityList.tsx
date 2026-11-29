import { useEffect, useState } from "react";
import type { Session } from "../../api/auth";
import { listOpenCampaigns, type Campaign } from "../../api/campaigns";
import { loadBusinesses, loadCounties, profilePath, type Business, type County } from "../../api/directory";
import { OpportunityCard } from "../../components";
import { profileImageUrl } from "../../api/profileRequest";
import { countyLabel, dateLabel, requirementsLabel } from "../dashboard/shared/campaignLabels";
import { CreatorApplicationAction, type useCreatorApplications } from "./CreatorApplications";

type OpportunityLoad =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; campaigns: Campaign[]; businesses: Business[]; counties: County[] };

export function useOpportunities(active: boolean) {
  const [load, setLoad] = useState<OpportunityLoad>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setLoad({ status: "loading" });
    Promise.all([
      listOpenCampaigns(controller.signal),
      loadBusinesses().catch(() => []),
      loadCounties().catch(() => []),
    ]).then(([campaigns, businesses, counties]) => {
      if (!controller.signal.aborted) setLoad({ status: "ready", campaigns, businesses, counties });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setLoad({ status: "error", message: error instanceof Error ? error.message : "Couldn't load open campaigns." });
      }
    });
    return () => controller.abort();
  }, [active, attempt]);

  return { load, retry: () => setAttempt((value) => value + 1) };
}

export function OpportunityList({ campaigns, businesses, counties, session, applications, publicList = false }: {
  campaigns: Campaign[];
  businesses: Business[];
  counties: County[];
  session: Session | null;
  applications: ReturnType<typeof useCreatorApplications>;
  publicList?: boolean;
}) {
  const businessById = new Map(businesses.map((business) => [business.business_id, business]));
  const applicationByCampaign = new Map(applications.load.status === "ready"
    ? applications.load.items.map((item) => [item.campaign_id, item]) : []);

  return (
    <div className={publicList ? "grid gap-4 lg:grid-cols-2" : "grid gap-3"}>
      {campaigns.map((campaign) => {
        const business = businessById.get(campaign.business_id);
        return (
          <OpportunityCard
            key={campaign.campaign_id}
            businessName={business?.name.trim() || `Business ${campaign.business_id}`}
            businessHref={profilePath({ id: `business-${campaign.business_id}` })}
            imageUrl={profileImageUrl(business?.logo_url) ?? undefined}
            title={campaign.name}
            description={campaign.description?.trim() || "No description was provided."}
            location={countyLabel(campaign.county_ids, counties)}
            date={dateLabel(campaign)}
            offer={campaign.offer_type}
            heading={publicList ? "h2" : "h3"}
            requirements={publicList ? requirementsLabel(campaign.deliverable_requirements) : undefined}
          >
            {session && applications.load.status === "ready" && (
              <CreatorApplicationAction
                key={session.accessToken}
                campaignId={campaign.campaign_id}
                session={session}
                application={applicationByCampaign.get(campaign.campaign_id)}
                onRecord={applications.record}
                reload={applications.reload}
              />
            )}
          </OpportunityCard>
        );
      })}
    </div>
  );
}
