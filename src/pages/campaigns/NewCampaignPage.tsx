import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { AppButton, AppNotice, AppSelect, LoadingSkeleton } from "../../components";
import { AuthError, verifiedBusinessIds } from "../../api/auth";
import {
  editorRequestCurrent,
  expireSession,
  isCurrentSession,
  readSession,
  readSessionExpired,
  refreshSession,
  sameSessionIdentity,
  useExpiredSessionRedirect,
  useVerifiedAccount,
  watchSession,
  type Session,
} from "../auth/session";
import { useOwnProfile } from "../auth/workspaceProfile";
import { businessSearch, readRememberedBusiness, rememberBusiness, useBusinessNames } from "../dashboard/shared/selectedBusiness";
import { getCounties, type County } from "../../api/directory";
import {
  CampaignApiError,
  submitCampaign,
  verifyDraftForSave,
  type Campaign,
  type SavedCampaign,
} from "../../api/campaigns";
import { publicationFor, usePublishedRequirements, type PublicationFeedback } from "./publicationResult";
import CampaignForm, {
  campaignInputFromForm,
  campaignToFormValues,
  emptyCampaignForm,
  hasCampaignErrors,
  validateCampaignForm,
  type CampaignFormErrors,
} from "./CampaignForm";

function failureMessage(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  return "The campaign could not be saved.";
}

function partialMessage(campaign: Campaign, target: "draft" | "open", detail: string, created: boolean) {
  const verb = created ? "created" : "saved";
  return `${campaign.name} was ${verb} with status ${campaign.status}. Changing it to ${target} failed: ${detail}`;
}

function isAbort(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

// An open campaign stays open even if it was first saved from the draft form.
export function campaignSaveTarget(
  saved: SavedCampaign | null,
  requested: "draft" | "open",
): "draft" | "open" | null {
  if (saved?.status === "closed") return null;
  if (saved?.status === "open") return "open";
  return requested;
}

export function campaignBusinessId(
  saved: SavedCampaign | null,
  selectedBusinessId: number | null,
  businessIds: readonly number[],
) {
  if (saved) return businessIds.includes(saved.businessId) ? saved.businessId : null;
  if (businessIds.length === 1) return businessIds[0];
  if (selectedBusinessId != null && businessIds.includes(selectedBusinessId)) return selectedBusinessId;
  return null;
}

// The business chosen before the first save stays put. After that, the saved
// record owns the business id even if the account's other businesses change.
export function nextBusinessSelection(
  current: number | null,
  saved: SavedCampaign | null,
  businessIds: readonly number[],
  remembered: number | null,
  accountBusinessId: number | null,
) {
  if (saved) return saved.businessId;
  if (current != null && businessIds.includes(current)) return current;
  if (businessIds.length === 1) return businessIds[0];
  if (remembered != null && businessIds.includes(remembered)) return remembered;
  if (accountBusinessId != null && businessIds.includes(accountBusinessId)) return accountBusinessId;
  return businessIds[0] ?? null;
}

type SavedEditorCampaign = SavedCampaign & { requirementsVerified: boolean };

export default function NewCampaignPage() {
  const navigate = useNavigate();
  useExpiredSessionRedirect();
  const [counties, setCounties] = useState<County[]>([]);
  const [loadStatus, setLoadStatus] = useState<"loading" | "ready" | "error">("loading");
  const [retry, setRetry] = useState(0);
  const [values, setValues] = useState(emptyCampaignForm);
  const [errors, setErrors] = useState<CampaignFormErrors>({});
  const [submitting, setSubmitting] = useState<"draft" | "open" | null>(null);
  const [saved, setSaved] = useState<SavedEditorCampaign | null>(null);
  const [apiError, setApiError] = useState("");
  const [publication, setPublication] = useState<PublicationFeedback | null>(null);
  const [session, setSession] = useState<Session | null>(() => readSession());
  const [accountCheck, setAccountCheck] = useState<"pending" | "ready" | "error">(
    () => (readSession() ? "pending" : "ready"),
  );
  const [accountError, setAccountError] = useState("");
  const [accountAttempt, setAccountAttempt] = useState(0);
  const [selectedBusinessId, setSelectedBusinessId] = useState<number | null>(null);
  const [businessError, setBusinessError] = useState("");
  const request = useRef<AbortController | null>(null);
  const savedRef = useRef<SavedEditorCampaign | null>(null);
  const sessionSeen = useRef<Session | null>(session);
  const openCampaign = saved?.status === "open";
  const businessSelectionDisabled = submitting !== null || saved != null;

  const businessIds = session?.role === "business" ? verifiedBusinessIds(session) : [];
  const businessNames = useBusinessNames(businessIds);
  const account = useVerifiedAccount(session?.role === "business" ? session : null);
  const ownBusiness = useOwnProfile(session?.role === "business" ? session : null, "business");

  useEffect(() => {
    const controller = new AbortController();
    setLoadStatus("loading");
    getCounties(controller.signal)
      .then((data) => {
        setCounties(data);
        setLoadStatus(data.length === 0 ? "error" : "ready");
      })
      .catch((error: Error) => {
        if (error.name !== "AbortError") setLoadStatus("error");
      });
    return () => controller.abort();
  }, [retry]);

  useEffect(() => watchSession(() => setSession(readSession())), []);

  useEffect(() => {
    const controller = new AbortController();
    const stored = readSession();
    if (!stored) {
      setAccountCheck("ready");
      setAccountError("");
      return () => controller.abort();
    }

    setAccountCheck("pending");
    setAccountError("");
    refreshSession(controller.signal)
      .then((next) => {
        if (controller.signal.aborted || !isCurrentSession(stored)) return;
        if (!next) return;
        setAccountCheck("ready");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbort(error) || !isCurrentSession(stored)) return;
        if (error instanceof AuthError && error.status === 401) {
          expireSession(stored);
          return;
        }
        setAccountCheck("error");
        setAccountError(failureMessage(error));
      });
    return () => controller.abort();
  }, [accountAttempt]);

  useEffect(() => {
    const next = session;
    const previous = sessionSeen.current;
    sessionSeen.current = next;
    if (sameSessionIdentity(previous, next)) return;
    request.current?.abort();
    if (next) setAccountAttempt((value) => value + 1);
    else setAccountCheck("ready");
    if (previous?.userId !== next?.userId) {
      savedRef.current = null;
      setSaved(null);
      setPublication(null);
      setApiError("");
      setSubmitting(null);
    }
  }, [session]);

  useEffect(() => {
    if (!session || session.role !== "business") {
      if (!savedRef.current) setSelectedBusinessId(null);
      return;
    }
    const ids = verifiedBusinessIds(session);
    setSelectedBusinessId((current) => nextBusinessSelection(
      current,
      savedRef.current,
      ids,
      readRememberedBusiness(session.userId, ids),
      session.businessId,
    ));
  }, [session, saved]);

  useEffect(() => () => request.current?.abort(), []);

  function businessLabel(id: number) {
    const profileName = ownBusiness?.business_id === id ? ownBusiness.name.trim() : "";
    if (profileName) return profileName;
    const listedName = businessNames.get(id);
    if (listedName) return listedName;
    const accountName = account?.displayName?.trim() ?? "";
    if (accountName && (id === account?.businessId || businessIds.length < 2)) return accountName;
    return `Business ${id}`;
  }

  function remember(campaign: Campaign) {
    const previous = savedRef.current;
    // An ordinary edit may omit requirements we already verified when it opened.
    const alreadyVerified = previous?.campaignId === campaign.campaign_id && previous.requirementsVerified;
    const hasRequirements = Array.isArray(campaign.deliverable_requirements);
    const next = {
      campaignId: campaign.campaign_id,
      businessId: campaign.business_id,
      status: campaign.status,
      requirementsVerified: campaign.status !== "draft" && (alreadyVerified || hasRequirements),
    };
    if (next.status !== "draft" && !alreadyVerified && (hasRequirements || next.status === "closed")) {
      const requirements = hasRequirements ? campaignToFormValues(campaign).requirements : [];
      setValues((current) => ({ ...current, requirements }));
    }
    savedRef.current = next;
    setSaved(next);
  }

  function saveStillCurrent(signal: AbortSignal, active: Session, requestCampaignId: number | null) {
    return editorRequestCurrent(signal, active, requestCampaignId, savedRef.current?.campaignId ?? null);
  }

  const requirementsCheck = usePublishedRequirements(openCampaign && !saved.requirementsVerified ? saved : null, (record) => {
    if (savedRef.current?.campaignId !== record.campaign_id) return;
    remember(record);
    if (record.status === "closed") setApiError("This campaign is closed. Edit it from My Campaigns.");
  });

  async function submit(target: "draft" | "open") {
    if (submitting || requirementsCheck?.status === "loading") return;
    const current = savedRef.current;
    const requested = campaignSaveTarget(current, target);
    if (!requested) {
      setApiError("This campaign is closed. Edit it from My Campaigns.");
      return;
    }
    const includeRequirements = current?.status !== "open";
    const nextErrors = validateCampaignForm(values, includeRequirements);
    setErrors(nextErrors);
    setApiError("");
    setPublication(null);
    setBusinessError("");
    if (hasCampaignErrors(nextErrors)) return;

    const input = campaignInputFromForm(values, includeRequirements);
    if (!input) return;

    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setSubmitting(requested);
    const requestCampaignId = current?.campaignId ?? null;
    const existed = requestCampaignId != null;
    const started = readSession();
    let fresh: Session | null = null;
    let businessId: number | null = null;
    let leaving = false;

    try {
      fresh = await refreshSession(controller.signal);
      if (controller.signal.aborted) return;
      if (!fresh) {
        if (readSession()) return;
        if (!readSessionExpired()) {
          setApiError("Sign in with a business account before saving or publishing.");
        }
        return;
      }
      if (!saveStillCurrent(controller.signal, fresh, requestCampaignId)) return;
      if (fresh.role !== "business") {
        setApiError("Creator accounts cannot post campaigns.");
        return;
      }

      const ids = verifiedBusinessIds(fresh);
      businessId = campaignBusinessId(savedRef.current, selectedBusinessId, ids);
      if (ids.length === 0) {
        setApiError("This account is not linked to a business, so the campaign was not sent.");
        return;
      }
      if (businessId == null) {
        if (savedRef.current) setApiError("This account cannot edit a campaign for that business.");
        else setBusinessError("Select which business is creating this campaign.");
        return;
      }
      if (requestCampaignId != null && includeRequirements) {
        await verifyDraftForSave(requestCampaignId, businessId, fresh.accessToken, controller.signal);
        if (!saveStillCurrent(controller.signal, fresh, requestCampaignId)) return;
      }

      const campaign = await submitCampaign({
        input,
        target: requested,
        token: fresh.accessToken,
        businessId,
        campaignId: requestCampaignId,
        status: current?.status ?? null,
        signal: controller.signal,
      });
      if (!saveStillCurrent(controller.signal, fresh, requestCampaignId)) return;
      if (campaign.business_id !== businessId || (requestCampaignId != null && campaign.campaign_id !== requestCampaignId)) {
        setApiError("The server did not update this campaign.");
        return;
      }
      remember(campaign);
      if (campaign.status === "closed") {
        setApiError("This campaign is closed. Edit it from My Campaigns.");
        return;
      }
      if (campaign.status !== requested) {
        setApiError(partialMessage(
          campaign,
          requested,
          "The campaign status did not match the requested status.",
          !existed,
        ));
        return;
      }
      const feedback = await publicationFor(campaign, controller.signal);
      if (!saveStillCurrent(controller.signal, fresh, campaign.campaign_id)) return;
      leaving = true;
      navigate(`/dashboard/business/campaigns${businessSearch(campaign.business_id)}`, {
        replace: true,
        state: {
          campaignCreated: {
            status: campaign.status,
            success: feedback.success,
            notice: feedback.notice,
          },
        },
      });
    } catch (error) {
      if (controller.signal.aborted || isAbort(error)) return;
      if (started && !isCurrentSession(started)) return;
      if (fresh && !isCurrentSession(fresh)) return;
      if (fresh && (error instanceof AuthError || error instanceof CampaignApiError) && error.status === 401) {
        expireSession(fresh);
        return;
      }
      if (fresh && !saveStillCurrent(controller.signal, fresh, requestCampaignId)) return;
      if (error instanceof CampaignApiError && error.campaign) {
        if (error.campaign.business_id !== businessId) return;
        if (requestCampaignId != null && error.campaign.campaign_id !== requestCampaignId) return;
        remember(error.campaign);
        setApiError(partialMessage(error.campaign, requested, error.message, !existed));
        return;
      }
      setApiError(failureMessage(error));
    } finally {
      if (!leaving && request.current === controller) setSubmitting(null);
    }
  }

  const banner = (
    <div className="space-y-3">
      {apiError && (
        <AppNotice tone="error" message={apiError} onClose={() => setApiError("")} />
      )}
      {publication?.success && (
        <AppNotice
          tone="success"
          message={publication.success}
          onClose={() => setPublication((current) => (current ? { ...current, success: "" } : null))}
        />
      )}
      {publication?.notice && (
        <AppNotice
          tone="info"
          message={publication.notice}
          onClose={() => setPublication((current) => (current ? { ...current, notice: null } : null))}
        />
      )}
      {openCampaign && (
        <Link
          to="/discover?type=campaign"
          className="inline-flex text-sm font-semibold text-[var(--cg-primary-dark)] no-underline"
        >
          View open campaigns
        </Link>
      )}
    </div>
  );

  const authorizedBusiness = session?.role === "business"
    && accountCheck === "ready"
    && businessIds.length > 0;
  const actionsDisabled = saved?.status === "closed" || !authorizedBusiness;

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl flex-1 px-4 py-10 text-[var(--cg-text)] md:px-8 md:py-14">
        <Link
          to="/discover?type=campaign"
          className="text-sm font-semibold text-[var(--cg-primary-dark)] no-underline"
        >
          Open campaigns
        </Link>
        <div className="mt-4 max-w-2xl">
          <h1 className="text-3xl font-bold tracking-tight text-[var(--cg-primary-dark)] md:text-4xl">
            Post a campaign
          </h1>
          <p className="mt-3 text-base">
            Tell creators what you need, where the collaboration runs, and when it happens.
          </p>
        </div>

        {!session && readSessionExpired() && (
          <p className="mt-6 text-sm">Checking this account...</p>
        )}
        {!session && !readSessionExpired() && (
          <div className="mt-6 space-y-3">
            <AppNotice
              tone="info"
              message="Sign in with a business account to save a draft or publish."
            />
            <Link
              to="/login"
              state={{ from: "/campaigns/new" }}
              className="inline-flex text-sm font-semibold text-[var(--cg-primary-dark)] no-underline"
            >
              Log in
            </Link>
          </div>
        )}
        {session?.role === "creator" && (
          <div className="mt-6">
            <AppNotice
              tone="info"
              message="Creator accounts cannot post campaigns. Use a business account to save or publish."
            />
          </div>
        )}
        {session && accountCheck === "pending" && (
          <p className="mt-6 text-sm">Checking this account...</p>
        )}
        {accountCheck === "error" && (
          <div className="mt-6 space-y-3">
            <AppNotice tone="error" message={accountError || "Couldn't confirm this account."} />
            <AppButton variant="secondary" onPress={() => setAccountAttempt((value) => value + 1)}>
              Try again
            </AppButton>
          </div>
        )}
        {session?.role === "business" && accountCheck === "ready" && businessIds.length === 0 && (
          <div className="mt-6">
            <AppNotice
              tone="info"
              message="This account is not linked to a business, so a campaign cannot be saved or published."
            />
          </div>
        )}
        {session?.role === "business" && accountCheck === "ready" && businessIds.length === 1 && !saved && (
          <p className="mt-6 text-sm">
            This campaign will be created for {businessLabel(businessIds[0])}.
          </p>
        )}
        {session?.role === "business" && accountCheck === "ready" && saved && (
          <p className="mt-6 text-sm">
            This campaign belongs to {businessLabel(saved.businessId)}.
          </p>
        )}
        {session?.role === "business" && accountCheck === "ready" && businessIds.length > 1 && (
          <div className="mt-6 max-w-md">
            <AppSelect
              label="Business"
              name="campaign-business"
              value={selectedBusinessId == null ? "" : String(selectedBusinessId)}
              disabled={businessSelectionDisabled}
              onChange={(value) => {
                if (businessSelectionDisabled) return;
                const id = Number(value);
                if (!businessIds.includes(id)) {
                  setSelectedBusinessId(null);
                  setBusinessError("");
                  return;
                }
                setSelectedBusinessId(id);
                setBusinessError("");
                if (session) rememberBusiness(session.userId, id);
              }}
              options={businessIds.map((id) => ({ value: String(id), label: businessLabel(id) }))}
              placeholder="Select a business"
              helper={saved
                ? "This campaign stays with the business it was saved for."
                : "Choose which business is creating this campaign."}
              error={businessError}
              required
            />
          </div>
        )}

        <div className="mt-8">
          {loadStatus === "loading" ? (
            <div className="space-y-4" aria-label="Loading campaign form">
              <LoadingSkeleton lines={4} />
              <LoadingSkeleton lines={2} />
            </div>
          ) : loadStatus === "error" ? (
            <div role="alert" className="space-y-3">
              <AppNotice tone="error" message="Couldn't load counties. Please try again." />
              <AppButton variant="secondary" onPress={() => setRetry((value) => value + 1)}>
                Try again
              </AppButton>
            </div>
          ) : (
            <CampaignForm
              variant="page"
              values={values}
              errors={errors}
              counties={counties}
              submitting={submitting}
              actionsDisabled={actionsDisabled}
              requirementsLocked={openCampaign}
              fieldsLocked={openCampaign}
              requirementsCheck={requirementsCheck}
              saveMode={saved?.status === "closed" ? "closed" : openCampaign ? "open" : "draft"}
              banner={apiError || publication || openCampaign ? banner : null}
              onChange={(next) => {
                setValues(next);
                setErrors({});
                setPublication(null);
                if (!openCampaign) {
                  setApiError("");
                }
              }}
              onSaveDraft={() => submit("draft")}
              onPublish={() => submit("open")}
            />
          )}
        </div>
    </div>
  );
}
