import { useEffect, useState } from "react";
import type { Session } from "../../api/auth";
import { listOpenCampaigns, type Campaign } from "../../api/campaigns";
import { loadBusinesses, loadCounties, profilePath, type Business, type County } from "../../api/directory";
import { OpportunityCard, type OpportunityCardProps } from "../../components";
import { profileImageUrl } from "../../api/profileRequest";
import { countyLabel, dateLabel, requirementsLabel } from "../dashboard/shared/campaignLabels";
import { CreatorApplicationAction, type useCreatorApplications } from "./CreatorApplications";

type OpportunityLoad =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; campaigns: Campaign[]; businesses: Business[]; counties: County[] };

export function useOpportunities(active: boolean, { includeDirectory = true } = {}) {
  const [load, setLoad] = useState<OpportunityLoad>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!active) return;
    let current = true;
    setLoad({ status: "loading" });
    Promise.all([
      listOpenCampaigns(attempt > 0),
      includeDirectory ? loadBusinesses().catch(() => []) : [],
      includeDirectory ? loadCounties().catch(() => []) : [],
    ]).then(([campaigns, businesses, counties]) => {
      if (current) setLoad({ status: "ready", campaigns, businesses, counties });
    }).catch((error: unknown) => {
      if (current) {
        setLoad({ status: "error", message: error instanceof Error ? error.message : "Couldn't load open campaigns." });
      }
    });
    return () => { current = false; };
  }, [active, attempt, includeDirectory]);

  return { load, retry: () => setAttempt((value) => value + 1) };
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
