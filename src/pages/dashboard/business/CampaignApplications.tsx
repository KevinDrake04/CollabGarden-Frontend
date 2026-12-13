import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import {
  CampaignApiError,
  decideApplication,
  listCampaignApplications,
  listCampaignCreators,
  shouldRecheckApplication,
  type CampaignApplication,
  type CampaignCreator,
} from "../../../api/campaigns";
import { AppAvatar, AppButton, AppNotice, ConfirmDialog, LoadingSkeleton } from "../../../components";
import { expireSession, isCurrentSession, type Session } from "../../auth/session";
import { ApplicationStatusChip } from "../../campaigns/ApplicationStatus";
import { useVisibleRefresh } from "../../../utils/useVisibleRefresh";
import { textLinkClass } from "../shared/workspaceSession";
import { profileReturnFromLocation } from "../../profiles/ProfileChrome";
import {
  BusinessReviewLink,
  PrivateContactNote,
  PublicCreatorSocialLinks,
} from "../shared/collaborationGuidance";

type Load<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; items: T[] };

function getErrorMessage(error: unknown, fallback: string, session: Session) {
  if (error instanceof CampaignApiError) {
    if (error.status === 401) expireSession(session);
    return error.message;
  }
  return fallback;
}

export function CampaignApplications({
  campaignId,
  businessId,
  session,
}: {
  campaignId: number;
  businessId: number;
  session: Session;
}) {
  const location = useLocation();
  const profileState = profileReturnFromLocation(location);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  return (
    <details className="cg-applications border-t border-[var(--cg-border)] pt-3" onToggle={(event) => {
      const next = event.currentTarget.open;
      setOpen(next);
      if (next) setMounted(true);
    }}>
      <summary className="cg-focus flex w-fit cursor-pointer items-center gap-1.5 rounded-lg py-1 text-sm font-semibold text-[var(--cg-primary-dark)]">
        Applications and creators
      </summary>
      {mounted && (
        <CampaignApplicationPanel
          campaignId={campaignId}
          businessId={businessId}
          session={session}
          active={open}
          profileState={profileState}
        />
      )}
    </details>
  );
}

function CampaignApplicationPanel({
  campaignId,
  businessId,
  session,
  active,
  profileState,
}: {
  campaignId: number;
  businessId: number;
  session: Session;
  active: boolean;
  profileState?: { returnTo: string };
}) {
  const [applications, setApplications] = useState<Load<CampaignApplication>>({ status: "loading" });
  const [creators, setCreators] = useState<Load<CampaignCreator>>({ status: "loading" });
  const [applicationAttempt, setApplicationAttempt] = useState(0);
  const [creatorAttempt, setCreatorAttempt] = useState(0);
  const [saving, setSaving] = useState<{ id: number; decision: "accept" | "reject" } | null>(null);
  const [decisionError, setDecisionError] = useState<{ id: number; message: string } | null>(null);
  const [pendingDecision, setPendingDecision] = useState<{
    application: CampaignApplication;
    decision: "accept" | "reject";
  } | null>(null);
  const unconfirmed = useRef<{ id: number; message: string } | null>(null);
  const deciding = useRef(false);
  const stamp = useRef(0);
  const request = useRef<AbortController | null>(null);

  const loadApplications = useCallback(async (signal?: AbortSignal, background = false) => {
    const seen = stamp.current;
    try {
      const items = await listCampaignApplications(campaignId, session.accessToken, signal);
      if (signal?.aborted || !isCurrentSession(session)) return;
      if (background && seen !== stamp.current) return;
      const decision = unconfirmed.current;
      if (decision) {
        const updated = items.find((item) => item.application_id === decision.id);
        if (updated?.status === "accepted") setCreatorAttempt((current) => current + 1);
        setDecisionError(updated?.status === "pending" ? decision : null);
        unconfirmed.current = null;
      }
      setApplications({ status: "ready", items });
    } catch (error) {
      if (signal?.aborted || !isCurrentSession(session)) return;
      if (error instanceof CampaignApiError && error.status === 401) {
        expireSession(session);
        return;
      }
      if (background) return;
      const fallback = unconfirmed.current ? "Couldn't verify the application status." : "Couldn't load applications.";
      setApplications({ status: "error", message: getErrorMessage(error, fallback, session) });
    }
  }, [campaignId, session]);

  const loadCreators = useCallback(async (signal?: AbortSignal, background = false) => {
    const seen = stamp.current;
    if (!background) setCreators({ status: "loading" });
    try {
      const items = await listCampaignCreators(campaignId, session.accessToken, signal);
      if (signal?.aborted || !isCurrentSession(session)) return;
      if (background && seen !== stamp.current) return;
      setCreators({ status: "ready", items });
    } catch (error: unknown) {
      if (signal?.aborted || !isCurrentSession(session)) return;
      if (error instanceof CampaignApiError && error.status === 401) {
        expireSession(session);
        return;
      }
      if (background) return;
      setCreators({ status: "error", message: getErrorMessage(error, "Couldn't load assigned creators.", session) });
    }
  }, [campaignId, session]);

  useEffect(() => {
    if (!active || deciding.current || unconfirmed.current) return;
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    void loadApplications(controller.signal, applications.status === "ready").finally(() => {
      if (request.current === controller) request.current = null;
    });
    return () => controller.abort();
  }, [loadApplications, applicationAttempt, active]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void loadCreators(controller.signal, creators.status === "ready");
    return () => controller.abort();
  }, [loadCreators, creatorAttempt, active]);

  useVisibleRefresh((signal) => {
    if (deciding.current || unconfirmed.current || saving || (request.current && !request.current.signal.aborted)) return;
    const controller = new AbortController();
    request.current = controller;
    const linked = AbortSignal.any([signal, controller.signal]);
    return Promise.all([
      loadApplications(linked, true),
      loadCreators(linked, true),
    ]).finally(() => {
      if (request.current === controller) request.current = null;
    });
  }, active);

  async function decide(application: CampaignApplication, decision: "accept" | "reject") {
    if (deciding.current || unconfirmed.current || applications.status !== "ready" ||
        application.status !== "pending" || !isCurrentSession(session)) return;
    deciding.current = true;
    stamp.current += 1;
    const id = application.application_id;
    setSaving({ id, decision });
    setDecisionError(null);
    try {
      const updated = await decideApplication(application, decision, session.accessToken);
      if (!isCurrentSession(session)) return;
      setApplications({
        status: "ready",
        items: applications.items.map((item) => item.application_id === id
          ? { ...updated, creator: updated.creator ?? item.creator, message: updated.message ?? item.message }
          : item),
      });
      if (updated.status === "accepted") setCreatorAttempt((current) => current + 1);
    } catch (error) {
      if (!isCurrentSession(session)) return;
      const message = getErrorMessage(error, "Couldn't update the application.", session);
      if (shouldRecheckApplication(error)) {
        unconfirmed.current = { id, message };
        await loadApplications();
      } else {
        setDecisionError({ id, message });
      }
    } finally {
      stamp.current += 1;
      deciding.current = false;
      setSaving(null);
    }
  }

  return (
    <div className="mt-3 grid gap-5">
      <section className="space-y-2" aria-label="Campaign applications">
        <h3 className="font-semibold text-[var(--cg-primary-dark)]">Applications</h3>
        {applications.status === "loading" && <div aria-label="Loading applications"><LoadingSkeleton lines={2} /></div>}
        {applications.status === "error" && (
          <>
            <AppNotice tone="error" message={applications.message} />
            <AppButton variant="secondary" onPress={() => {
              setApplications({ status: "loading" });
              setApplicationAttempt((current) => current + 1);
            }}>Retry applications</AppButton>
          </>
        )}
        {applications.status === "ready" && (
          applications.items.length === 0 ? <p className="text-sm text-[var(--cg-muted)]">No applications yet.</p> : (
            <ul className="space-y-2">
              {applications.items.map((application) => {
                const name = application.creator?.display_name || `Creator ${application.creator_id}`;
                return (
                  <li key={application.application_id} className="space-y-3 rounded-xl border border-[var(--cg-border)] bg-[var(--cg-background)] px-3 py-2.5">
                    <div className="flex items-start gap-3">
                      <Link to={`/creators/${application.creator_id}`} state={profileState} className={`min-w-0 flex-1 break-words ${textLinkClass}`}>
                        {name}
                      </Link>
                      <div className="shrink-0" aria-live="polite"><ApplicationStatusChip status={application.status} /></div>
                    </div>
                    {application.message && <p className="whitespace-pre-wrap break-words text-sm">{application.message}</p>}
                    {decisionError?.id === application.application_id && application.status === "pending" && (
                      <AppNotice tone="error" message={decisionError.message} />
                    )}
                    {application.status === "pending" && (
                      <div className="flex flex-wrap gap-2">
                        <AppButton isDisabled={saving !== null} onPress={() => setPendingDecision({ application, decision: "accept" })}>
                          {saving?.id === application.application_id && saving.decision === "accept" ? "Accepting..." : "Accept"}
                        </AppButton>
                        <AppButton variant="destructive" isDisabled={saving !== null} onPress={() => setPendingDecision({ application, decision: "reject" })}>
                          {saving?.id === application.application_id && saving.decision === "reject" ? "Rejecting..." : "Reject"}
                        </AppButton>
                      </div>
                    )}
                    {application.status === "accepted" && (
                      <div className="flex flex-col items-start gap-2">
                        <BusinessReviewLink businessId={businessId} campaignId={campaignId} />
                        <PublicCreatorSocialLinks creatorId={application.creator_id} />
                        <PrivateContactNote />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )
        )}
      </section>

      <section className="space-y-2" aria-label="Assigned creators">
        <h3 className="font-semibold text-[var(--cg-primary-dark)]">Assigned creators</h3>
        {creators.status === "loading" && <div aria-label="Loading assigned creators"><LoadingSkeleton lines={2} /></div>}
        {creators.status === "error" && (
          <>
            <AppNotice tone="error" message={creators.message} />
            <AppButton variant="secondary" onPress={() => setCreatorAttempt((current) => current + 1)}>
              Retry assigned creators
            </AppButton>
          </>
        )}
        {creators.status === "ready" && (
          creators.items.length === 0 ? <p className="text-sm text-[var(--cg-muted)]">No assigned creators yet.</p> : (
            <ul className="space-y-2" aria-live="polite">
              {creators.items.map((creator) => (
                <li key={creator.creator_id} className="flex items-center gap-3">
                  <AppAvatar name={creator.display_name} imageUrl={creator.photo_url ?? undefined} size="sm" />
                  <div className="min-w-0">
                    <Link to={`/creators/${creator.creator_id}`} state={profileState} className={`break-words ${textLinkClass}`}>
                      {creator.display_name}
                    </Link>
                    <PublicCreatorSocialLinks creatorId={creator.creator_id} />
                  </div>
                </li>
              ))}
            </ul>
          )
        )}
        {creators.status === "ready" && creators.items.length > 0 && <PrivateContactNote />}
      </section>
      <ConfirmDialog
        open={pendingDecision != null}
        title={pendingDecision?.decision === "reject" ? "Reject application" : "Accept application"}
        description={pendingDecision?.decision === "reject"
          ? `Reject ${pendingDecision.application.creator?.display_name || "this creator"}? The application stays in the rejected history.`
          : `Accept ${pendingDecision?.application.creator?.display_name || "this creator"}? They can submit deliverables after acceptance. Private contact details are not shared.`}
        confirmLabel={pendingDecision?.decision === "reject" ? "Reject application" : "Accept application"}
        confirmVariant={pendingDecision?.decision === "reject" ? "destructive" : "primary"}
        confirmDisabled={saving !== null}
        onConfirm={() => {
          const choice = pendingDecision;
          setPendingDecision(null);
          if (choice) void decide(choice.application, choice.decision);
        }}
        onClose={() => {
          if (saving) return;
          setPendingDecision(null);
        }}
      />
    </div>
  );
}
