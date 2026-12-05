import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { Link } from "react-router";
import { Modal } from "@heroui/react";
import { X } from "lucide-react";
import {
  applicationMessageLimit,
  applyToCampaign,
  CampaignApiError,
  listMyApplications,
  shouldRecheckApplication,
  type ApplicationStatus,
  type CampaignApplication,
} from "../../api/campaigns";
import {
  AppAvatar,
  AppButton,
  AppNotice,
  AppTextarea,
  CampaignMetadata,
  DashboardEmptyState,
  type OpportunityCardProps,
} from "../../components";
import {
  expireSession, isCurrentSession, readVerifiedAccount, sameSessionIdentity, useVerifiedAccount, watchSession, type Session,
} from "../auth/session";
import { textLinkClass } from "../dashboard/shared/workspaceSession";
import { useVisibleRefresh } from "../../utils/useVisibleRefresh";
import { ApplicationStatusChip } from "./ApplicationStatus";

type ApplicationLoad =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; items: CampaignApplication[] };

type ApplicationMutation =
  | { phase: "submitting" | "checking" | "needs-check"; message: string; error?: string }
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
    const items = creatorId == null ? load.items : load.items.filter((item) => item.creator_id === creatorId);
    const listed = new Set(items.map((item) => item.campaign_id));
    // A list read may have started before a confirmed application was saved.
    const confirmed = [...mutations.values()].flatMap((mutation) =>
      mutation.phase === "confirmed" && !listed.has(mutation.application.campaign_id) &&
      (creatorId == null || mutation.application.creator_id === creatorId) ? [mutation.application] : []);
    load = { status: "ready", items: [...confirmed, ...items] };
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
      mutation.phase === "submitting" || mutation.phase === "checking");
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

type CreatorApplicationActionProps = Pick<
  OpportunityCardProps,
  "businessName" | "imageUrl" | "title" | "location" | "date" | "offer" | "requirements"
> & {
  campaignId: number;
  session: Session;
  application?: CampaignApplication;
  mutation?: ApplicationMutation;
  reload: () => Promise<CampaignApplication[] | undefined>;
};

export function CreatorApplicationAction({
  campaignId, businessName, imageUrl, title, location, date, offer, requirements,
  session, application, mutation, reload,
}: CreatorApplicationActionProps) {
  const [open, setOpen] = useState(false);
  const unfinished = mutation?.phase === "confirmed" ? undefined : mutation;
  const [message, setMessage] = useState(unfinished?.message ?? "");
  const [error, setError] = useState<string>();
  const statusRef = useRef<HTMLDivElement>(null);
  const restoreFocusToStatus = useRef(false);
  const phase = unfinished?.phase;
  const working = phase === "submitting" || phase === "checking";
  const needsStatusCheck = phase === "needs-check";
  const triggerPending = working && !open;
  const progressLabel = phase === "checking" ? "Checking..." : "Submitting...";
  const formError = unfinished?.error ?? error;
  const trimmedMessage = message.trim();
  const messageError = Array.from(trimmedMessage).length > applicationMessageLimit
    ? `Use ${applicationMessageLimit.toLocaleString("en-US")} characters or fewer.`
    : undefined;

  useEffect(() => {
    if (application && restoreFocusToStatus.current) {
      // The application status replaces the Apply button after confirmation.
      restoreFocusToStatus.current = false;
      setOpen(false);
      statusRef.current?.focus();
    }
  }, [application]);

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
      const confirmed = items.find((item) => item.campaign_id === campaignId &&
        (creatorId == null || item.creator_id === creatorId));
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
    if (!scope || scope.campaigns.has(campaignId) || application || messageError) return;
    setError(undefined);
    setMutation(scope, campaignId, { phase: "submitting", message });
    try {
      const updated = await applyToCampaign(campaignId, trimmedMessage, session.accessToken);
      const creatorId = readVerifiedAccount(session)?.creatorId;
      if (creatorId != null && updated.creator_id !== creatorId) {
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
    }
  }

  if (application) {
    return (
      <div ref={statusRef} tabIndex={-1} aria-live="polite" className="cg-focus rounded-lg">
        <ApplicationStatusChip status={application.status} showContext />
      </div>
    );
  }

  return (
    <Modal isOpen={open} onOpenChange={changeOpen}>
      <AppButton isPending={triggerPending}>
        {triggerPending ? progressLabel : "Apply"}
      </AppButton>
      <Modal.Backdrop isDismissable={false} isKeyboardDismissDisabled={working}>
        <Modal.Container size="md" placement="center">
          <Modal.Dialog className="p-4 sm:p-6">
            <Modal.Header className="shrink-0 pr-8">
              <Modal.Heading className="text-lg font-bold text-[var(--cg-primary-dark)]">
                Apply to campaign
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

function ApplicationCards({
  items,
  dense = false,
  embedded = false,
}: {
  items: CampaignApplication[];
  dense?: boolean;
  embedded?: boolean;
}) {
  if (dense) {
    return (
      <ul className="divide-y divide-[var(--cg-border)] overflow-hidden rounded-2xl border border-[var(--cg-border)] bg-white">
        {items.map((item) => (
          <li key={item.application_id}>
            <Link
              to={applicationPath(item)}
              id={`application-${item.application_id}`}
              className="cg-focus flex items-start gap-3 px-4 py-3 text-inherit no-underline hover:bg-[var(--cg-background)]"
            >
              <ApplicationRow item={item} />
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  const cards = items.map((item) => (
    <article key={item.application_id} className="min-w-0 rounded-2xl border border-[var(--cg-border)] bg-white shadow-sm">
      <Link
        to={applicationPath(item)}
        id={`application-${item.application_id}`}
        className="cg-focus flex scroll-mt-24 items-start gap-3 rounded-2xl p-4 text-inherit no-underline hover:bg-[var(--cg-background)]"
      >
        <span className="min-w-0 flex-1 wrap-anywhere text-lg leading-snug font-semibold text-[var(--cg-text)]">
          {item.campaign?.name || `Campaign ${item.campaign_id}`}
        </span>
        <span className="shrink-0">
          <ApplicationStatusChip status={item.status} showContext />
        </span>
      </Link>
    </article>
  ));
  if (embedded) return cards;
  return <div className="grid items-start gap-3 md:grid-cols-2">{cards}</div>;
}

export function CreatorApplicationHistory({ items, focus, limit, moreHref, embedded = false }: {
  items: CampaignApplication[];
  focus?: readonly ApplicationStatus[];
  limit?: number;
  moreHref?: string;
  embedded?: boolean;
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
        <ApplicationCards items={shown} dense />
        {remaining > 0 && (
          moreHref
            ? <Link to={moreHref} className={textLinkClass}>{remaining} more</Link>
            : <p className="text-sm text-[var(--cg-muted)]">{remaining} more</p>
        )}
      </div>
    );
  }

  return <ApplicationCards items={items} embedded={embedded} />;
}
