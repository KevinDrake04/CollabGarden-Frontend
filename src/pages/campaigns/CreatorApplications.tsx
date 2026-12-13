import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { Link } from "react-router";
import { Modal } from "@heroui/react";
import { X } from "lucide-react";
import {
  applicationBusinessId,
  applicationMessageLimit,
  applyToCampaign,
  CampaignApiError,
  listMyApplications,
  shouldRecheckApplication,
  withdrawApplication,
  type ApplicationStatus,
  type CampaignApplication,
} from "../../api/campaigns";
import {
  AppAvatar,
  AppButton,
  AppNotice,
  AppTextarea,
  CampaignMetadata,
  ConfirmDialog,
  DashboardEmptyState,
  type OpportunityCardProps,
} from "../../components";
import {
  BusinessMapSearch,
  BusinessProfileLink,
  CreatorDeliverableLink,
  PrivateContactNote,
  savedTermsNote,
} from "../dashboard/shared/collaborationGuidance";
import {
  expireSession, isCurrentSession, readVerifiedAccount, sameSessionIdentity, useVerifiedAccount, watchSession, type Session,
} from "../auth/session";
import { dateLabel } from "../dashboard/shared/campaignLabels";
import { textLinkClass } from "../dashboard/shared/workspaceSession";
import { campaignEndHasPassed } from "../../utils/campaignAvailability";
import { useVisibleRefresh } from "../../utils/useVisibleRefresh";
import { ApplicationStatusChip } from "./ApplicationStatus";

function campaignAcceptsReapply(campaign: { status?: string | null; ends_on?: string | null } | null | undefined) {
  return campaign?.status === "open" && !campaignEndHasPassed(campaign.ends_on);
}

type ApplicationLoad =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; items: CampaignApplication[] };

type ApplicationMutation =
  | { phase: "submitting" | "checking" | "needs-check"; message: string; error?: string }
  | { phase: "withdrawing"; error?: string }
  | { phase: "confirmed"; application: CampaignApplication };

type MutationScope = { session: Session; campaigns: ReadonlyMap<number, ApplicationMutation> };

// Only writes and their outcomes outlive an application entry point.
const emptyMutations: ReadonlyMap<number, ApplicationMutation> = new Map();
const mutationListeners = new Set<() => void>();
let mutationScope: MutationScope | null = null;

function subscribeToMutations(listener: () => void) {
  mutationListeners.add(listener);
  return () => { mutationListeners.delete(listener); };
}

function notifyMutations() {
  for (const listener of mutationListeners) listener();
}

watchSession(() => {
  if (mutationScope && !isCurrentSession(mutationScope.session)) {
    mutationScope = null;
    notifyMutations();
  }
});

function currentMutationScope(session: Session) {
  if (session.role !== "creator" || !isCurrentSession(session)) return null;
  if (!mutationScope || !sameSessionIdentity(mutationScope.session, session)) {
    mutationScope = { session, campaigns: emptyMutations };
  }
  return mutationScope;
}

function setMutation(scope: MutationScope, campaignId: number, mutation?: ApplicationMutation) {
  if (mutationScope !== scope || !isCurrentSession(scope.session)) return;
  const campaigns = new Map(scope.campaigns);
  if (mutation) campaigns.set(campaignId, mutation);
  else campaigns.delete(campaignId);
  scope.campaigns = campaigns;
  notifyMutations();
}

export function useCreatorApplications(session: Session | null) {
  const [result, setResult] = useState<{ session: Session; load: ApplicationLoad } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const request = useRef<AbortController | null>(null);
  const creatorId = useVerifiedAccount(session)?.creatorId ?? null;
  const mutations = useSyncExternalStore(subscribeToMutations, () =>
    mutationScope && sameSessionIdentity(mutationScope.session, session) ? mutationScope.campaigns : emptyMutations);
  let load: ApplicationLoad = result && session && sameSessionIdentity(result.session, session)
    ? result.load
    : { status: "loading" };

  if (load.status === "ready") {
    const owned = creatorId == null ? load.items : load.items.filter((item) => item.creator_id === creatorId);
    const replaced = owned.map((item) => {
      const mutation = mutations.get(item.campaign_id);
      if (mutation?.phase !== "confirmed" || mutation.application.campaign_id !== item.campaign_id) return item;
      const sameRow = mutation.application.application_id === item.application_id;
      // A reused withdrawn row must replace that card instead of adding another.
      const resumedWithdrawal = item.status === "withdrawn" && mutation.application.status !== "withdrawn";
      if (!sameRow && !resumedWithdrawal) return item;
      return {
        ...item,
        ...mutation.application,
        creator: mutation.application.creator ?? item.creator,
        campaign: mutation.application.campaign ?? item.campaign,
        message: mutation.application.message ?? item.message,
      };
    });
    const listed = new Set(replaced.map((item) => item.campaign_id));
    // A list read may have started before a confirmed application was saved.
    const confirmed = [...mutations.values()].flatMap((mutation) =>
      mutation.phase === "confirmed" && !listed.has(mutation.application.campaign_id) &&
      (creatorId == null || mutation.application.creator_id === creatorId) ? [mutation.application] : []);
    load = { status: "ready", items: [...confirmed, ...replaced] };
  }

  const reload = useCallback(async (signal?: AbortSignal) => {
    if (!session || !isCurrentSession(session)) return;
    const scope = mutationScope;
    const stillCurrent = () => !signal?.aborted && isCurrentSession(session) && (signal != null || mutationScope === scope);
    try {
      const items = await listMyApplications(session.accessToken, signal);
      if (!stillCurrent()) return;
      if (scope && sameSessionIdentity(scope.session, session)) {
        const creatorId = readVerifiedAccount(session)?.creatorId;
        for (const item of items) {
          if (scope.campaigns.get(item.campaign_id)?.phase === "needs-check" &&
              (creatorId == null || item.creator_id === creatorId)) {
            setMutation(scope, item.campaign_id, { phase: "confirmed", application: item });
          }
        }
      }
      setResult((current) => {
        if (signal || !current || !sameSessionIdentity(current.session, session) || current.load.status !== "ready") {
          return { session, load: { status: "ready", items } };
        }
        // An explicit status check can return a stale snapshot of other applications.
        const listed = new Set(items.map((item) => item.campaign_id));
        const recent = current.load.items.filter((item) => !listed.has(item.campaign_id));
        return { session, load: { status: "ready", items: [...recent, ...items] } };
      });
      return items;
    } catch (error) {
      if (!stillCurrent()) return;
      if (error instanceof CampaignApiError && error.status === 401) {
        expireSession(session);
        return;
      }
      throw error;
    }
  }, [session]);

  useEffect(() => {
    if (!session) {
      request.current?.abort();
      request.current = null;
      setResult(null);
      return;
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    reload(controller.signal).catch((error: unknown) => {
      if (controller.signal.aborted || !isCurrentSession(session)) return;
      const message = error instanceof CampaignApiError ? error.message : "Couldn't load your applications.";
      setResult({ session, load: { status: "error", message } });
    }).finally(() => {
      if (request.current === controller) request.current = null;
    });
    return () => controller.abort();
  }, [session, reload, attempt]);

  useVisibleRefresh((signal) => {
    const paused = [...mutations.values()].some((mutation) =>
      mutation.phase === "submitting" || mutation.phase === "checking" || mutation.phase === "withdrawing");
    if (!session || paused || (request.current && !request.current.signal.aborted)) return;
    const controller = new AbortController();
    request.current = controller;
    return reload(AbortSignal.any([signal, controller.signal])).finally(() => {
      if (request.current === controller) request.current = null;
    });
  }, session != null);

  return {
    load, mutations, reload,
    retry: () => {
      setResult(null);
      setAttempt((current) => current + 1);
    },
  };
}

export function CreatorApplicationFeedback({ applications }: {
  applications: ReturnType<typeof useCreatorApplications>;
}) {
  if (applications.load.status === "ready") return null;
  if (applications.load.status === "loading") {
    return <p role="status" className="text-sm text-[var(--cg-muted)]">Loading your applications...</p>;
  }
  return (
    <div className="space-y-3">
      <AppNotice tone="error" message={applications.load.message} />
      <AppButton variant="secondary" onPress={applications.retry}>Retry applications</AppButton>
    </div>
  );
}

export function WithdrawApplicationButton({
  application,
  session,
  mutation,
  reload,
}: {
  application: CampaignApplication;
  session: Session;
  mutation?: ApplicationMutation;
  reload: () => Promise<CampaignApplication[] | undefined>;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const lock = useRef(false);
  const withdrawing = mutation?.phase === "withdrawing";
  const shownError = (mutation?.phase === "withdrawing" ? mutation.error : undefined) ?? error;
  const name = application.campaign?.name?.trim() || `Campaign ${application.campaign_id}`;

  async function confirm() {
    const scope = currentMutationScope(session);
    if (!scope || lock.current || application.status !== "pending") return;
    const current = scope.campaigns.get(application.campaign_id);
    if (current?.phase === "withdrawing" || current?.phase === "submitting" || current?.phase === "checking") return;
    lock.current = true;
    setError(undefined);
    setMutation(scope, application.campaign_id, { phase: "withdrawing" });
    try {
      const updated = await withdrawApplication(application.campaign_id, session.accessToken);
      if (mutationScope !== scope || !isCurrentSession(session)) return;
      const withdrawn = updated ?? { ...application, status: "withdrawn" as const };
      if (withdrawn.campaign_id !== application.campaign_id || withdrawn.status !== "withdrawn") {
        throw new CampaignApiError(200, "Couldn't confirm the withdrawal.");
      }
      setMutation(scope, application.campaign_id, {
        phase: "confirmed",
        application: {
          ...application,
          ...withdrawn,
          status: "withdrawn",
          creator: withdrawn.creator ?? application.creator,
          campaign: withdrawn.campaign ?? application.campaign,
          message: withdrawn.message ?? application.message,
        },
      });
      setOpen(false);
      void reload();
    } catch (failure) {
      if (mutationScope !== scope || !isCurrentSession(session)) return;
      if (failure instanceof CampaignApiError && failure.status === 401) {
        expireSession(session);
        return;
      }
      const failureMessage = failure instanceof CampaignApiError
        ? failure.message
        : "Couldn't withdraw your application.";
      if (shouldRecheckApplication(failure)) {
        try {
          const items = await reload();
          const creatorId = readVerifiedAccount(session)?.creatorId;
          const currentItem = items?.find((item) => item.application_id === application.application_id
            && (creatorId == null || item.creator_id === creatorId));
          if (currentItem && currentItem.status !== "pending") {
            setMutation(scope, application.campaign_id, { phase: "confirmed", application: currentItem });
            setOpen(false);
            return;
          }
        } catch {
          // The notice below asks the creator to try again.
        }
      }
      setError(failureMessage);
      setMutation(scope, application.campaign_id);
    } finally {
      lock.current = false;
    }
  }

  if (application.status !== "pending") return null;

  return (
    <>
      <AppButton
        variant="neutral"
        isDisabled={withdrawing}
        onPress={() => {
          setError(undefined);
          setOpen(true);
        }}
      >
        {withdrawing ? "Withdrawing..." : "Withdraw"}
      </AppButton>
      <ConfirmDialog
        open={open}
        title="Withdraw application"
        description={`Withdraw your application to ${name}? The business will no longer see it as pending. Accepted and rejected applications stay in your history.`}
        confirmLabel={withdrawing ? "Withdrawing..." : "Withdraw application"}
        confirmVariant="destructive"
        confirmDisabled={withdrawing}
        onConfirm={() => { void confirm(); }}
        onClose={() => {
          if (withdrawing) return;
          setOpen(false);
        }}
      >
        {shownError && <div className="mt-3"><AppNotice tone="error" message={shownError} /></div>}
      </ConfirmDialog>
    </>
  );
}

type CreatorApplicationActionProps = Pick<
  OpportunityCardProps,
  "businessName" | "imageUrl" | "title" | "location" | "date" | "offer" | "requirements"
> & {
  campaignId: number;
  businessId?: number;
  countyIds?: number[];
  ended?: boolean;
  session: Session;
  application?: CampaignApplication;
  mutation?: ApplicationMutation;
  reload: () => Promise<CampaignApplication[] | undefined>;
  hideStatus?: boolean;
};

export function CreatorApplicationAction({
  campaignId, businessId, countyIds, ended = false, businessName, imageUrl, title, location, date, offer, requirements,
  session, application, mutation, reload, hideStatus = false,
}: CreatorApplicationActionProps) {
  const [open, setOpen] = useState(false);
  const unfinished = mutation?.phase === "confirmed" ? undefined : mutation;
  const [message, setMessage] = useState(unfinished && "message" in unfinished ? unfinished.message : "");
  const [error, setError] = useState<string>();
  const statusRef = useRef<HTMLDivElement>(null);
  const restoreFocusToStatus = useRef(false);
  const lock = useRef(false);
  const phase = unfinished?.phase;
  const working = phase === "submitting" || phase === "checking";
  const needsStatusCheck = phase === "needs-check";
  const triggerPending = working && !open;
  const progressLabel = phase === "checking" ? "Checking..." : "Submitting...";
  const formError = (unfinished && "error" in unfinished ? unfinished.error : undefined) ?? error;
  const trimmedMessage = message.trim();
  const messageError = Array.from(trimmedMessage).length > applicationMessageLimit
    ? `Use ${applicationMessageLimit.toLocaleString("en-US")} characters or fewer.`
    : undefined;
  const canReapply = application?.status === "withdrawn" && !ended;
  const settledApplication = application && application.status !== "withdrawn"
    ? `${application.application_id}:${application.status}`
    : "";

  useEffect(() => {
    if (settledApplication && restoreFocusToStatus.current) {
      // The application status replaces the Apply button after confirmation.
      restoreFocusToStatus.current = false;
      setOpen(false);
      statusRef.current?.focus();
    }
  }, [settledApplication]);

  function changeOpen(next: boolean) {
    if (!next && working) return;
    restoreFocusToStatus.current = next;
    setOpen(next);
  }

  async function checkStatus(scope: MutationScope, draft: string, failureMessage?: string) {
    setMutation(scope, campaignId, { phase: "checking", message: draft, error: failureMessage });
    try {
      const items = await reload();
      if (!items || mutationScope !== scope || !isCurrentSession(session)) return;
      const creatorId = readVerifiedAccount(session)?.creatorId;
      const found = items.find((item) => item.campaign_id === campaignId &&
        (creatorId == null || item.creator_id === creatorId));
      // A withdrawn row is still waiting to be submitted again.
      const confirmed = found && found.status !== "withdrawn" ? found : undefined;
      setError(confirmed ? undefined : failureMessage);
      setMutation(scope, campaignId, confirmed ? { phase: "confirmed", application: confirmed } : undefined);
    } catch {
      setMutation(scope, campaignId, { phase: "needs-check", message: draft, error: failureMessage });
    }
  }

  function retryStatusCheck() {
    const scope = currentMutationScope(session);
    const pending = scope?.campaigns.get(campaignId);
    if (scope && pending?.phase === "needs-check") {
      void checkStatus(scope, pending.message, pending.error);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const scope = currentMutationScope(session);
    const current = scope?.campaigns.get(campaignId);
    const inFlight = current != null && current.phase !== "confirmed";
    const alreadySubmitted = current?.phase === "confirmed" && current.application.status !== "withdrawn";
    const blocked = application != null && application.status !== "withdrawn";
    if (!scope || inFlight || alreadySubmitted || blocked || messageError || lock.current) return;
    lock.current = true;
    setError(undefined);
    setMutation(scope, campaignId, { phase: "submitting", message });
    try {
      const updated = await applyToCampaign(campaignId, trimmedMessage, session.accessToken);
      const creatorId = readVerifiedAccount(session)?.creatorId;
      if ((creatorId != null && updated.creator_id !== creatorId) || updated.status === "withdrawn") {
        throw new CampaignApiError(201, "Couldn't confirm your application.");
      }
      setMutation(scope, campaignId, { phase: "confirmed", application: updated });
    } catch (failure) {
      if (mutationScope !== scope || !isCurrentSession(session)) return;
      if (failure instanceof CampaignApiError && failure.status === 401) {
        expireSession(session);
        return;
      }
      const failureMessage = failure instanceof CampaignApiError ? failure.message : "Couldn't submit your application.";
      // A duplicate or an uncertain response can mean an application already exists.
      if (shouldRecheckApplication(failure)) {
        await checkStatus(scope, message, failureMessage);
      } else {
        setError(failureMessage);
        setMutation(scope, campaignId);
      }
    } finally {
      lock.current = false;
    }
  }

  const triggerLabel = canReapply ? "Reapply" : "Apply";
  const dialog = (
    <Modal isOpen={open} onOpenChange={changeOpen}>
      <AppButton isPending={triggerPending}>
        {triggerPending ? progressLabel : triggerLabel}
      </AppButton>
      <Modal.Backdrop isDismissable={false} isKeyboardDismissDisabled={working}>
        <Modal.Container size="md" placement="center">
          <Modal.Dialog className="p-4 sm:p-6">
            <Modal.Header className="shrink-0 pr-8">
              <Modal.Heading className="text-lg font-bold text-[var(--cg-primary-dark)]">
                {canReapply ? "Reapply to campaign" : "Apply to campaign"}
              </Modal.Heading>
              <Modal.CloseTrigger aria-label="Close application" isDisabled={working}>
                <X size={18} aria-hidden="true" />
              </Modal.CloseTrigger>
            </Modal.Header>
            <form className="mt-3 flex min-h-0 flex-col" onSubmit={submit}>
              <Modal.Body className="space-y-4">
                <div className="space-y-2 rounded-xl border border-[var(--cg-border)] bg-[var(--cg-background)] p-3">
                  <div className="flex items-center gap-2.5 text-sm font-semibold text-[var(--cg-primary)]">
                    <AppAvatar name={businessName} imageUrl={imageUrl} size="sm" decorative />
                    <span className="min-w-0 wrap-anywhere">{businessName}</span>
                  </div>
                  <p className="wrap-anywhere text-base font-bold text-[var(--cg-primary-dark)]">{title}</p>
                  <CampaignMetadata location={location} date={date} offer={offer} />
                  {requirements && <p className="wrap-anywhere text-xs text-[var(--cg-text)]">{requirements}</p>}
                </div>
                <AppTextarea
                  label="Application message (optional)"
                  value={message}
                  onChange={setMessage}
                  helper="Up to 1,000 characters."
                  error={messageError}
                  disabled={working || needsStatusCheck}
                  rows={3}
                />
                {formError && <AppNotice tone="error" message={formError} />}
                {needsStatusCheck && <p role="status" className="text-sm">Check your application status before submitting again.</p>}
              </Modal.Body>
              <Modal.Footer className="shrink-0 flex-wrap">
                <AppButton slot="close" variant="neutral" isDisabled={working}>Cancel</AppButton>
                {needsStatusCheck || phase === "checking" ? (
                  <AppButton isPending={working} onPress={retryStatusCheck}>
                    {working ? "Checking..." : "Check application status"}
                  </AppButton>
                ) : (
                  <AppButton type="submit" isPending={working} isDisabled={Boolean(messageError)}>
                    {working ? "Submitting..." : "Submit application"}
                  </AppButton>
                )}
              </Modal.Footer>
            </form>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );

  if (application && !canReapply) {
    if (hideStatus) return null;
    const profileBusinessId = businessId ?? applicationBusinessId(application);
    return (
      <div ref={statusRef} tabIndex={-1} aria-live="polite" className="cg-focus flex min-w-0 flex-col items-start gap-2 rounded-lg">
        <ApplicationStatusChip status={application.status} showContext />
        {application.status === "pending" && (
          <WithdrawApplicationButton application={application} session={session} mutation={mutation} reload={reload} />
        )}
        {ended && application.status === "pending" && (
          <p className="text-xs leading-5 text-[var(--cg-muted)]">
            This end date has passed, so the campaign is no longer listed as available. You can still withdraw this application.
          </p>
        )}
        {ended && application.status === "withdrawn" && (
          <p className="text-xs leading-5 text-[var(--cg-muted)]">
            This end date has passed, so this campaign is no longer open for a new application.
          </p>
        )}
        {application.status === "accepted" && (
          <>
            <CreatorDeliverableLink campaignId={campaignId} />
            {profileBusinessId != null && <BusinessProfileLink businessId={profileBusinessId} />}
            {profileBusinessId != null && (
              <BusinessMapSearch businessId={profileBusinessId} countyIds={countyIds} />
            )}
            <PrivateContactNote />
          </>
        )}
      </div>
    );
  }

  if (ended) {
    if (hideStatus) return null;
    return <p className="text-sm text-[var(--cg-muted)]">This campaign's end date has passed.</p>;
  }

  if (!application || application.status !== "withdrawn") {
    if (hideStatus) return null;
    return dialog;
  }

  if (hideStatus) return dialog;

  return (
    <div ref={statusRef} tabIndex={-1} aria-live="polite" className="cg-focus flex min-w-0 flex-col items-start gap-2 rounded-lg">
      <ApplicationStatusChip status={application.status} showContext />
      {dialog}
    </div>
  );
}

export const applicationTabs = [
  { id: "pending", label: "Pending", empty: "No pending applications.", attention: true },
  { id: "accepted", label: "Accepted", empty: "No accepted applications.", attention: false },
  { id: "rejected", label: "Rejected", empty: "No rejected applications.", attention: false },
  { id: "withdrawn", label: "Withdrawn", empty: "No withdrawn applications.", attention: false },
] as const satisfies readonly { id: ApplicationStatus; label: string; empty: string; attention: boolean }[];

function applicationsByStatus(items: CampaignApplication[], statuses: readonly ApplicationStatus[]) {
  return statuses.flatMap((status) => items.filter((item) => item.status === status));
}

export function applicationPath(item: Pick<CampaignApplication, "status" | "application_id">) {
  const params = new URLSearchParams({
    status: item.status,
    application: String(item.application_id),
  });
  return `/dashboard/creator/opportunities?${params}`;
}

function ApplicationRow({ item }: { item: CampaignApplication }) {
  return (
    <>
      <span className="min-w-0 flex-1 wrap-anywhere font-medium text-[var(--cg-text)]">
        {item.campaign?.name || `Campaign ${item.campaign_id}`}
      </span>
      <span className="shrink-0">
        <ApplicationStatusChip status={item.status} showContext />
      </span>
    </>
  );
}

function HistoryTerms({ item, explainMissingTerms }: { item: CampaignApplication; explainMissingTerms: boolean }) {
  const campaign = item.campaign;
  const date = campaign?.starts_on || campaign?.ends_on
    ? dateLabel({ starts_on: campaign.starts_on ?? null, ends_on: campaign.ends_on ?? null })
    : "";
  if (date || campaign?.offer_type) {
    return <CampaignMetadata date={date || undefined} offer={campaign?.offer_type} />;
  }
  if (!explainMissingTerms && campaign?.status === "open") return null;
  return <p className="text-sm leading-6 text-[var(--cg-muted)]">{savedTermsNote(campaign?.status)}</p>;
}

function ApplicationFollowUp({
  item,
  session,
  mutation,
  reload,
  explainMissingTerms,
}: {
  item: CampaignApplication;
  session: Session | null;
  mutation?: ApplicationMutation;
  reload?: () => Promise<CampaignApplication[] | undefined>;
  explainMissingTerms: boolean;
}) {
  const businessId = applicationBusinessId(item);
  const showWithdraw = item.status === "pending" && session != null && reload != null;
  const showAccepted = item.status === "accepted";
  const showReapply = item.status === "withdrawn" && session != null && reload != null && campaignAcceptsReapply(item.campaign);
  const showTerms = explainMissingTerms || item.campaign?.status !== "open" || Boolean(item.campaign?.starts_on || item.campaign?.ends_on || item.campaign?.offer_type);
  if (!showWithdraw && !showAccepted && !showTerms && !showReapply) return null;
  return (
    <div className="mt-3 flex flex-col items-start gap-2">
      <HistoryTerms item={item} explainMissingTerms={explainMissingTerms} />
      {item.status === "pending" && session && reload && (
        <WithdrawApplicationButton application={item} session={session} mutation={mutation} reload={reload} />
      )}
      {showReapply && session && reload && (
        <CreatorApplicationAction
          campaignId={item.campaign_id}
          businessId={businessId ?? undefined}
          ended={false}
          businessName={businessId != null ? `Business ${businessId}` : "Business"}
          title={item.campaign?.name || `Campaign ${item.campaign_id}`}
          date={item.campaign?.starts_on || item.campaign?.ends_on
            ? dateLabel({ starts_on: item.campaign.starts_on ?? null, ends_on: item.campaign.ends_on ?? null })
            : undefined}
          offer={item.campaign?.offer_type}
          session={session}
          application={item}
          mutation={mutation}
          reload={reload}
          hideStatus
        />
      )}
      {item.status === "accepted" && (
        <>
          <CreatorDeliverableLink campaignId={item.campaign_id} />
          {businessId != null && <BusinessProfileLink businessId={businessId} />}
          {businessId != null && <BusinessMapSearch businessId={businessId} />}
          <PrivateContactNote />
        </>
      )}
    </div>
  );
}

function ApplicationCards({
  items,
  dense = false,
  embedded = false,
  session,
  mutations,
  reload,
  explainMissingTerms,
}: {
  items: CampaignApplication[];
  dense?: boolean;
  embedded?: boolean;
  session: Session | null;
  mutations: ReadonlyMap<number, ApplicationMutation>;
  reload?: () => Promise<CampaignApplication[] | undefined>;
  explainMissingTerms: boolean;
}) {
  if (dense) {
    return (
      <ul className="divide-y divide-[var(--cg-border)] overflow-hidden rounded-2xl border border-[var(--cg-border)] bg-white">
        {items.map((item) => (
          <li key={item.application_id} className="px-4 py-3">
            <Link
              to={applicationPath(item)}
              id={`application-${item.application_id}`}
              className="cg-focus flex items-start gap-3 text-inherit no-underline hover:underline"
            >
              <ApplicationRow item={item} />
            </Link>
            <ApplicationFollowUp
              item={item}
              session={session}
              mutation={mutations.get(item.campaign_id)}
              reload={reload}
              explainMissingTerms={explainMissingTerms}
            />
          </li>
        ))}
      </ul>
    );
  }

  const cards = items.map((item) => (
    <article key={item.application_id} className="flex h-full min-w-0 flex-col rounded-2xl border border-[var(--cg-border)] bg-white p-4 shadow-sm">
      <Link
        to={applicationPath(item)}
        id={`application-${item.application_id}`}
        className="cg-focus flex scroll-mt-24 items-start gap-3 text-inherit no-underline hover:underline"
      >
        <span className="min-w-0 flex-1 wrap-anywhere text-lg leading-snug font-semibold text-[var(--cg-text)]">
          {item.campaign?.name || `Campaign ${item.campaign_id}`}
        </span>
        <span className="shrink-0">
          <ApplicationStatusChip status={item.status} showContext />
        </span>
      </Link>
      <ApplicationFollowUp
        item={item}
        session={session}
        mutation={mutations.get(item.campaign_id)}
        reload={reload}
        explainMissingTerms={explainMissingTerms}
      />
    </article>
  ));
  if (embedded) return cards;
  return <div className="grid items-stretch gap-3 md:grid-cols-2">{cards}</div>;
}

export function CreatorApplicationHistory({
  items,
  focus,
  limit,
  moreHref,
  embedded = false,
  session = null,
  reload,
  mutations,
  explainMissingTerms = false,
}: {
  items: CampaignApplication[];
  focus?: readonly ApplicationStatus[];
  limit?: number;
  moreHref?: string;
  embedded?: boolean;
  session?: Session | null;
  reload?: () => Promise<CampaignApplication[] | undefined>;
  mutations?: ReadonlyMap<number, ApplicationMutation>;
  explainMissingTerms?: boolean;
}) {
  if (items.length === 0) {
    return <DashboardEmptyState message="You haven't applied to any campaigns yet." />;
  }

  if (limit != null) {
    const shown = applicationsByStatus(items, focus ?? applicationTabs.map((tab) => tab.id)).slice(0, limit);
    if (shown.length === 0) {
      return <p className="text-sm text-[var(--cg-muted)]">No pending or accepted applications.</p>;
    }
    const remaining = items.length - shown.length;
    return (
      <div className="space-y-3">
        <ApplicationCards
          items={shown}
          dense
          session={session}
          reload={reload}
          mutations={mutations ?? emptyMutations}
          explainMissingTerms={explainMissingTerms}
        />
        {remaining > 0 && (
          moreHref
            ? <Link to={moreHref} className={textLinkClass}>{remaining} more</Link>
            : <p className="text-sm text-[var(--cg-muted)]">{remaining} more</p>
        )}
      </div>
    );
  }

  return (
    <ApplicationCards
      items={items}
      embedded={embedded}
      session={session}
      reload={reload}
      mutations={mutations ?? emptyMutations}
      explainMissingTerms={explainMissingTerms}
    />
  );
}
