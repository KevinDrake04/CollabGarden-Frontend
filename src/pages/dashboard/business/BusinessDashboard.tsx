import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { CircleX, ClipboardList, List, Megaphone, Pencil } from "lucide-react";
import {
  AppButton,
  AppNotice,
  CampaignCard,
  ConfirmDialog,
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
import {
  CampaignApiError,
  canApplyClosedCampaign,
  closeCampaign,
  closeTargetStillVisible,
  type Campaign,
} from "../../../api/campaigns";
import { loadCounties, type County } from "../../../api/directory";
import { expireSession, isCurrentSession } from "../../auth/session";
import { useOwnProfile, useWorkspaceProfile } from "../../auth/workspaceProfile";
import { CampaignApplications } from "./CampaignApplications";
import { BusinessApprovalNotice } from "./BusinessApprovalNotice";
import { useBusinessCampaigns } from "./useBusinessCampaigns";
import { DeliverableOverview } from "../shared/DeliverableOverview";
import { countyLabel, dateLabel, requirementsLabel, statusLabel } from "../shared/campaignLabels";
import { preferredStatus } from "../shared/deepLink";
import { businessPath, businessSearch, BusinessSwitcher, useBusinessNames, useSelectedBusiness } from "../shared/selectedBusiness";
import { useVisibleRefresh } from "../../../utils/useVisibleRefresh";
import {
  AccountCheck,
  sectionTitleClass,
  titleClass,
  textLinkClass,
  useWorkspaceSession,
  WorkspaceAccess,
} from "../shared/workspaceSession";

type DeliverableLoad =
  | { status: "idle" | "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; session: Session; businessId: number; access: CampaignAccess[] };

function previewCampaigns(campaigns: Campaign[]) {
  const open = campaigns.filter((campaign) => campaign.status === "open");
  const drafts = campaigns.filter((campaign) => campaign.status === "draft");
  const ongoing = [...open, ...drafts];
  return (ongoing.length > 0 ? ongoing : campaigns.filter((campaign) => campaign.status === "closed")).slice(0, 3);
}

function closeFailure(error: unknown) {
  if (error instanceof CampaignApiError) {
    if (error.status === 403) return "You do not have permission to close this campaign. It is still shown as open.";
    if (error.status === 404) return "This campaign could not be found. It is still shown as open.";
    if (error.message === "The campaign was not confirmed as closed.") {
      return "Closing could not be confirmed. This campaign is still shown as open.";
    }
    return `${error.message} This campaign is still shown as open.`;
  }
  return "The close request did not finish. This campaign is still shown as open.";
}

export function CampaignGrid({
  campaigns,
  counties,
  session,
  selectedBusinessId,
  onClosed,
  preview = false,
  activeCampaignId = null,
}: {
  campaigns: Campaign[];
  counties: County[];
  session: Session;
  selectedBusinessId: number | null;
  onClosed: (campaign: Campaign) => void;
  preview?: boolean;
  activeCampaignId?: number | null;
}) {
  const navigate = useNavigate();
  const [pendingClose, setPendingClose] = useState<Campaign | null>(null);
  const [closeError, setCloseError] = useState("");
  const [closing, setClosing] = useState(false);
  // Block a second confirmation before React renders the disabled buttons.
  const closeLock = useRef(false);
  const lastCloseTarget = useRef<Campaign | null>(null);
  const confirmationScope = `${session.userId}:${session.accessToken}:${session.role}:${selectedBusinessId ?? ""}`;
  const confirmationScopeRef = useRef(confirmationScope);
  const [seenConfirmationScope, setSeenConfirmationScope] = useState(confirmationScope);
  confirmationScopeRef.current = confirmationScope;
  if (seenConfirmationScope !== confirmationScope) {
    setSeenConfirmationScope(confirmationScope);
    setPendingClose(null);
    setCloseError("");
    lastCloseTarget.current = null;
  }
  // Keep the campaign name in the dialog during its exit animation.
  const describedClose = pendingClose ?? lastCloseTarget.current;

  async function confirmClose() {
    const campaign = pendingClose;
    const scopeAtConfirm = confirmationScope;
    if (!campaign || closeLock.current || closing) return;
    if (campaign.status !== "open" || !verifiedBusinessIds(session).includes(campaign.business_id)) {
      setCloseError("This account cannot close this campaign. It is still shown as open.");
      return;
    }
    if (!closeTargetStillVisible(campaign, selectedBusinessId, campaigns)) {
      setCloseError("This campaign is not open for the selected business. It is still shown as open.");
      return;
    }
    closeLock.current = true;
    setClosing(true);
    setCloseError("");
    try {
      const updated = await closeCampaign(campaign.campaign_id, session.accessToken);
      const sessionCurrent = isCurrentSession(session);
      const scopeCurrent = confirmationScopeRef.current === scopeAtConfirm;
      if (!canApplyClosedCampaign(updated, campaign, verifiedBusinessIds(session), sessionCurrent)) {
        if (!sessionCurrent || !scopeCurrent) return;
        setCloseError("Closing could not be confirmed. This campaign is still shown as open.");
        return;
      }
      // A confirmed close can still update its campaign after the business selection changes.
      onClosed(updated);
      if (scopeCurrent) setPendingClose(null);
    } catch (error) {
      if (!isCurrentSession(session)) return;
      if (error instanceof CampaignApiError && error.status === 401) {
        expireSession(session);
        return;
      }
      if (confirmationScopeRef.current !== scopeAtConfirm) return;
      setCloseError(closeFailure(error));
    } finally {
      closeLock.current = false;
      setClosing(false);
    }
  }

  const rows = Array.from({ length: Math.ceil(campaigns.length / 2) }, (_, index) => (
    campaigns.slice(index * 2, index * 2 + 2)
  ));

  return (
    <>
      <div className="cg-campaign-rows">
        {rows.map((row) => (
          <div key={row.map((campaign) => campaign.campaign_id).join("-")} className="cg-campaign-pair">
            {row.map((campaign) => {
              const draft = campaign.status === "draft";
              const open = campaign.status === "open";
              const closed = campaign.status === "closed";
              return (
                <CampaignCard
                  key={campaign.campaign_id}
                  aligned
                  title={campaign.name}
                  description={campaign.description?.trim() || "No description was provided."}
                  status={statusLabel(campaign.status)}
                  location={countyLabel(campaign.county_ids, counties)}
                  date={dateLabel(campaign)}
                  offer={campaign.offer_type}
                  note={requirementsLabel(campaign.deliverable_requirements)}
                  anchorId={`campaign-${campaign.campaign_id}`}
                  current={activeCampaignId === campaign.campaign_id}
                  titleHref={preview ? businessPath("/dashboard/business/campaigns", selectedBusinessId, {
                    status: campaign.status,
                    campaign: campaign.campaign_id,
                  }) : undefined}
                  actions={(draft || open || closed) && (
                    <>
                      <AppButton
                        variant="secondary"
                        onPress={() => navigate(`/campaigns/${campaign.campaign_id}/edit`)}
                      >
                        <Pencil aria-hidden="true" className="size-4!" />
                        {draft ? "Edit draft" : "Edit campaign"}
                      </AppButton>
                      {open && (
                        <AppButton
                          variant="neutral"
                          isDisabled={closing}
                          onPress={() => {
                            setCloseError("");
                            lastCloseTarget.current = campaign;
                            setPendingClose(campaign);
                          }}
                        >
                          <CircleX aria-hidden="true" className="size-4!" />
                          Close campaign
                        </AppButton>
                      )}
                    </>
                  )}
                >
                  {!draft && !preview && (
                    <CampaignApplications
                      key={`${session.userId}:${session.accessToken}`}
                      campaignId={campaign.campaign_id}
                      businessId={campaign.business_id}
                      session={session}
                    />
                  )}
                </CampaignCard>
              );
            })}
          </div>
        ))}
      </div>
      <ConfirmDialog
        open={pendingClose != null}
        title="Close campaign"
        description={describedClose
          ? `Closing ${describedClose.name} removes it from public opportunities. The campaign record, applications, and deliverables are kept.`
          : "Closing removes this campaign from public opportunities. The campaign record, applications, and deliverables are kept."}
        confirmLabel={closing ? "Closing..." : "Close campaign"}
        confirmDisabled={closing}
        onClose={() => {
          if (closing) return;
          setPendingClose(null);
          setCloseError("");
        }}
        onConfirm={() => void confirmClose()}
      >
        {closeError && (
          <div className="mt-4">
            <AppNotice tone="error" message={closeError} />
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}

export default function BusinessDashboard() {
  const { session, account, accountState, accountError, retry } = useWorkspaceSession();
  const ids = session?.role === "business" ? verifiedBusinessIds(session) : [];
  const hasBusinesses = ids.length > 0;
  const ready = accountState === "ready" && session?.role === "business";
  const { selected, choose } = useSelectedBusiness(session?.userId ?? null, ids, session?.businessId ?? null, ready);
  const names = useBusinessNames(ready && ids.length > 1 ? ids : []);
  const {
    load: campaignLoad,
    retry: retryCampaigns,
    applyConfirmedClose,
  } = useBusinessCampaigns(ready ? session : null);
  const [counties, setCounties] = useState<County[]>([]);
  const ownBusiness = useOwnProfile(ready ? session : null, "business", true);
  const profile = useWorkspaceProfile(session, ready ? account : null, selected, ownBusiness);
  const [deliverables, setDeliverables] = useState<DeliverableLoad>({ status: "idle" });
  const [deliverableAttempt, setDeliverableAttempt] = useState(0);
  const deliverableGeneration = useRef(0);
  const deliverableFlight = useRef<AbortController | null>(null);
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

  async function readDeliverables(signal: AbortSignal, quiet: boolean, seen: number) {
    if (!session || selected == null || !selectedCampaigns) return;
    const businessId = selected;
    const campaigns = selectedCampaigns;
    if (!quiet) setDeliverables({ status: "loading" });
    try {
      const access = await loadCampaignDeliverables(campaigns, session, signal);
      if (signal.aborted || seen !== deliverableGeneration.current || !isCurrentSession(session)) return;
      setDeliverables({ status: "ready", session, businessId, access });
    } catch (error: unknown) {
      if (signal.aborted || seen !== deliverableGeneration.current || !isCurrentSession(session)) return;
      if (error instanceof CollaborationApiError && error.status === 401) {
        expireSession(session);
        setDeliverables({ status: "idle" });
        return;
      }
      if (quiet) return;
      setDeliverables({ status: "error", message: collaborationErrorMessage(error) });
    }
  }

  useEffect(() => {
    if (!ready || !session || selected == null || !selectedCampaigns) {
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
    const quiet = deliverables.status === "ready" && deliverables.session === session && deliverables.businessId === selected;
    void readDeliverables(controller.signal, quiet, seen).finally(() => {
      if (deliverableFlight.current === controller) deliverableFlight.current = null;
    });
    return () => controller.abort();
  }, [ready, session, selected, selectedCampaigns, deliverableAttempt]);

  useVisibleRefresh((signal) => {
    if (deliverableFlight.current && !deliverableFlight.current.signal.aborted) return;
    const controller = new AbortController();
    deliverableFlight.current = controller;
    const seen = deliverableGeneration.current;
    return readDeliverables(AbortSignal.any([signal, controller.signal]), true, seen).finally(() => {
      if (deliverableFlight.current === controller) deliverableFlight.current = null;
    });
  }, ready && selected != null && selectedCampaigns != null);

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
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-5">
        <div className="max-w-2xl">
          <h1 className={`break-words ${titleClass}`}>
            {ready && knownName ? `Welcome, ${knownName}` : "Welcome"}
          </h1>
          {profile?.description?.trim() && (
            <p className="mt-2 text-sm leading-6 text-[var(--cg-muted)]">{profile.description.trim()}</p>
          )}
        </div>
        {ready && (
          <BusinessSwitcher ids={ids} names={names} selected={selected} onChange={choose} />
        )}

        <AccountCheck state={accountState} message={accountError} onRetry={retry} />
        {ready && (
          <BusinessApprovalNotice profile={ownBusiness} businessId={selected} />
        )}

        {ready && ids.length === 0 && (
          <AppNotice
            tone="info"
            message="This account is not linked to a business, so there are no campaigns to show."
          />
        )}

        {ready && ids.length > 0 && (
          <section aria-label="Summary">
            <div className="grid gap-3 sm:grid-cols-3">
              <DashboardStatCard
                label="Open campaigns"
                value={openCount ?? "-"}
                href={businessPath("/dashboard/business/campaigns", selected, { status: "open" })}
                icon={<Megaphone size={20} aria-hidden="true" />}
              />
              <DashboardStatCard
                label="Your campaigns"
                value={campaignLoad.status === "ready" ? campaigns.length : "-"}
                href={businessPath("/dashboard/business/campaigns", selected)}
                icon={<List size={20} aria-hidden="true" />}
              />
              <DashboardStatCard
                label="Submitted deliverables"
                value={submittedCount ?? "-"}
                href={businessPath("/dashboard/business/review", selected, { status: "submitted" })}
                icon={<ClipboardList size={20} aria-hidden="true" />}
              />
            </div>
          </section>
        )}
      </div>

      {ready && ids.length > 0 && (
        <div className="flex flex-col gap-8">
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className={sectionTitleClass}>My Campaigns</h2>
              <Link to={`/dashboard/business/campaigns${query}`} className={textLinkClass}>
                View campaigns
              </Link>
            </div>
            {campaignLoad.status === "loading" && (
              <div aria-busy="true">
                <p className="text-sm text-[var(--cg-muted)]" role="status">Loading campaigns</p>
                <div className="mt-3 grid gap-4 md:grid-cols-2">
                  <LoadingSkeleton variant="card" decorative />
                  <div className="hidden md:block"><LoadingSkeleton variant="card" decorative /></div>
                </div>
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
              <CampaignGrid
                campaigns={previewCampaigns(campaigns)}
                counties={counties}
                session={session}
                selectedBusinessId={selected}
                onClosed={applyConfirmedClose}
                preview
              />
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
              priority={["submitted", "revision_requested", "draft", "approved"]}
              campaignHref={(entry) => businessPath("/dashboard/business/review", selected, {
                status: preferredStatus(
                  entry.deliverables.map((deliverable) => deliverable.status),
                  ["submitted", "revision_requested", "draft", "approved"],
                ),
                campaign: entry.campaign.campaign_id,
              })}
              deliverableHref={(entry, deliverable) => businessPath("/dashboard/business/review", selected, {
                status: deliverable.status,
                campaign: entry.campaign.campaign_id,
                deliverable: deliverable.deliverable_id,
              })}
            />
          </section>
        </div>
      )}
    </div>
  );
}
