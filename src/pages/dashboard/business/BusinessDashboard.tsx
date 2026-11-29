import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ClipboardList, List, Megaphone } from "lucide-react";
import {
  AppButton,
  AppNotice,
  CampaignCard,
  DashboardEmptyState,
  DashboardStatCard,
  LoadingSkeleton,
} from "../../../components";
import { verifiedBusinessIds, type Session } from "../../../api/auth";
import {
  CollaborationApiError,
  collaborationErrorMessage,
  deliverableStatusCounts,
  loadCampaignDeliverables,
  type CampaignAccess,
} from "../../../api/collaborations";
import type { Campaign } from "../../../api/campaigns";
import { loadCounties, type County } from "../../../api/directory";
import { expireSession, isCurrentSession } from "../../auth/session";
import { useOwnProfile, useWorkspaceProfile } from "../../auth/workspaceProfile";
import { CampaignApplications } from "./CampaignApplications";
import { useBusinessCampaigns } from "./useBusinessCampaigns";
import { DeliverableOverview } from "../shared/DeliverableOverview";
import { countyLabel, dateLabel, requirementsLabel, statusLabel } from "../shared/campaignLabels";
import { businessSearch, BusinessSwitcher, useBusinessNames, useSelectedBusiness } from "../shared/selectedBusiness";
import {
  AccountCheck,
  titleClass,
  textLinkClass,
  useWorkspaceSession,
  WorkspaceAccess,
} from "../shared/workspaceSession";

type DeliverableLoad =
  | { status: "idle" | "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; session: Session; businessId: number; access: CampaignAccess[] };

export function CampaignGrid({
  campaigns,
  counties,
  session,
}: {
  campaigns: Campaign[];
  counties: County[];
  session: Session;
}) {
  const navigate = useNavigate();
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {campaigns.map((campaign) => {
        const draft = campaign.status === "draft";
        return (
          <CampaignCard
            key={campaign.campaign_id}
            title={campaign.name}
            description={campaign.description?.trim() || "No description was provided."}
            status={statusLabel(campaign.status)}
            location={countyLabel(campaign.county_ids, counties)}
            date={dateLabel(campaign)}
            offer={campaign.offer_type}
            note={requirementsLabel(campaign.deliverable_requirements)}
            actionLabel={draft ? "Edit draft" : undefined}
            onAction={draft ? () => navigate(`/campaigns/${campaign.campaign_id}/edit`) : undefined}
          >
            {!draft && (
              <CampaignApplications
                key={`${session.userId}:${session.accessToken}`}
                campaignId={campaign.campaign_id}
                session={session}
              />
            )}
          </CampaignCard>
        );
      })}
    </div>
  );
}

export default function BusinessDashboard() {
  const { session, account, accountState, accountError, retry } = useWorkspaceSession();
  const ids = session?.role === "business" ? verifiedBusinessIds(session) : [];
  const hasBusinesses = ids.length > 0;
  const ready = accountState === "ready" && session?.role === "business";
  const { selected, choose } = useSelectedBusiness(session?.userId ?? null, ids, session?.businessId ?? null, ready);
  const names = useBusinessNames(ready && ids.length > 1 ? ids : []);
  const { load: campaignLoad, retry: retryCampaigns } = useBusinessCampaigns(ready ? session : null);
  const [counties, setCounties] = useState<County[]>([]);
  const ownBusiness = useOwnProfile(ready ? session : null, "business");
  const profile = useWorkspaceProfile(session, ready ? account : null, selected, ownBusiness);
  const [deliverables, setDeliverables] = useState<DeliverableLoad>({ status: "idle" });
  const [deliverableAttempt, setDeliverableAttempt] = useState(0);
  const selectedCampaigns = useMemo(() => campaignLoad.status === "ready"
    ? campaignLoad.campaigns.filter((campaign) => campaign.business_id === selected)
    : null, [campaignLoad, selected]);

  useEffect(() => {
    if (!ready || !hasBusinesses) return;
    const controller = new AbortController();
    loadCounties().then((items) => {
      if (!controller.signal.aborted) setCounties(items);
    }).catch(() => {});
    return () => controller.abort();
  }, [ready, hasBusinesses]);

  useEffect(() => {
    if (!ready || !session || selected == null || !selectedCampaigns) {
      setDeliverables({ status: "idle" });
      return;
    }
    const controller = new AbortController();
    setDeliverables({ status: "loading" });
    loadCampaignDeliverables(selectedCampaigns, session, controller.signal)
      .then((access) => {
        if (!controller.signal.aborted && isCurrentSession(session)) {
          setDeliverables({ status: "ready", session, businessId: selected, access });
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || !isCurrentSession(session)) return;
        if (error instanceof CollaborationApiError && error.status === 401) {
          expireSession(session);
          setDeliverables({ status: "idle" });
          return;
        }
        setDeliverables({ status: "error", message: collaborationErrorMessage(error) });
      });
    return () => controller.abort();
  }, [ready, session, selected, selectedCampaigns, deliverableAttempt]);

  if (!session || session.role !== "business") {
    return (
      <WorkspaceAccess
        title="Business dashboard"
        role="business"
        session={session}
        from="/dashboard/business"
        signedOut="Sign in with a business account to see your business and campaigns."
      />
    );
  }

  const knownName = profile?.name.trim() || (selected != null ? names.get(selected) : undefined)
    || (selected === account?.businessId || ids.length < 2 ? account?.displayName : null);
  const campaigns = selectedCampaigns ?? [];
  const openCount = selectedCampaigns ? campaigns.filter((campaign) => campaign.status === "open").length : null;
  const scopedDeliverables = deliverables.status === "ready" && deliverables.session === session &&
    deliverables.businessId === selected
    ? deliverables.access
    : null;
  const submittedCount = scopedDeliverables?.every((entry) => !entry.error)
    ? deliverableStatusCounts(scopedDeliverables).submitted : null;
  const query = businessSearch(selected);
  let deliverableStatus: "loading" | "error" | "ready" = "loading";
  if (deliverables.status === "error" || campaignLoad.status === "error") deliverableStatus = "error";
  if (scopedDeliverables) deliverableStatus = "ready";

  return (
    <div className="flex flex-col gap-8">
      <div className="flex max-w-2xl flex-col gap-5">
        <div>
          <h1 className={`break-words ${titleClass}`}>
            {ready && knownName ? `Welcome back, ${knownName}` : "Welcome back"}
          </h1>
          {profile?.description?.trim() && (
            <p className="mt-2 text-base text-[var(--cg-muted)]">{profile.description.trim()}</p>
          )}
        </div>
        {ready && (
          <BusinessSwitcher ids={ids} names={names} selected={selected} onChange={choose} />
        )}
      </div>

      <AccountCheck state={accountState} message={accountError} onRetry={retry} />

      {ready && ids.length === 0 && (
        <AppNotice
          tone="info"
          message="This account is not linked to a business, so there are no campaigns to show."
        />
      )}

      {ready && ids.length > 0 && (
        <>
          <section aria-label="Overview">
            <div className="grid gap-3 md:grid-cols-3 md:gap-4">
              <DashboardStatCard
                label="Open campaigns"
                value={openCount ?? "-"}
                icon={<Megaphone size={20} aria-hidden="true" />}
              />
              <DashboardStatCard
                label="Your campaigns"
                value={campaignLoad.status === "ready" ? campaigns.length : "-"}
                icon={<List size={20} aria-hidden="true" />}
              />
              <DashboardStatCard
                label="Submitted deliverables"
                value={submittedCount ?? "-"}
                icon={<ClipboardList size={20} aria-hidden="true" />}
              />
            </div>
          </section>

          <section className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold text-[var(--cg-primary-dark)]">My Campaigns</h2>
              <Link to={`/dashboard/business/campaigns${query}`} className={textLinkClass}>
                View campaigns
              </Link>
            </div>
            {campaignLoad.status === "loading" && (
              <div className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Loading campaigns">
                <LoadingSkeleton lines={3} />
                <div className="hidden md:block"><LoadingSkeleton lines={3} /></div>
              </div>
            )}
            {campaignLoad.status === "error" && (
              <div className="space-y-3">
                <AppNotice tone="error" message={campaignLoad.message} />
                <AppButton variant="secondary" onPress={retryCampaigns}>
                  Try again
                </AppButton>
              </div>
            )}
            {campaignLoad.status === "ready" && campaigns.length === 0 && (
              <DashboardEmptyState title="No campaigns yet" message="Create a campaign from My Campaigns to start working with creators." />
            )}
            {campaignLoad.status === "ready" && campaigns.length > 0 && (
              <CampaignGrid campaigns={campaigns.slice(0, 3)} counties={counties} session={session} />
            )}
          </section>

          <section>
            <DeliverableOverview
              title="Collaborations"
              status={deliverableStatus}
              access={scopedDeliverables ?? []}
              message={campaignLoad.status === "error" ? campaignLoad.message : deliverables.status === "error" ? deliverables.message : ""}
              onRetry={() => {
                if (campaignLoad.status === "error") retryCampaigns();
                else setDeliverableAttempt((value) => value + 1);
              }}
              emptyTitle="No deliverables yet"
              emptyMessage="Deliverables will appear here when creators share work for your campaigns."
              actionHref={`/dashboard/business/review${query}`}
              actionLabel="Review deliverables"
              limit={3}
            />
          </section>
        </>
      )}
    </div>
  );
}
