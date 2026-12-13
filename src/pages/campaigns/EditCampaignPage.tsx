import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import { AppButton, AppNotice, LoadingSkeleton } from "../../components";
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
  watchSession,
  type Session,
} from "../auth/session";
import { getCounties, loadBusinesses, type County } from "../../api/directory";
import { businessSearch } from "../dashboard/shared/selectedBusiness";
import {
  CampaignApiError,
  campaignKeepingLockedRequirements,
  getCampaign,
  saveExistingCampaign,
  verifyCampaignStatusForSave,
  verifyDraftForSave,
  type Campaign,
} from "../../api/campaigns";
import { publicationFor, usePublishedRequirements, type PublicationFeedback } from "./publicationResult";
import CampaignForm, {
  campaignInputFromForm,
  campaignToFormValues,
  emptyCampaignForm,
  hasCampaignErrors,
  validateCampaignForm,
  type CampaignFormErrors,
  type CampaignFormValues,
} from "./CampaignForm";

type Editor =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "wrong-role"; role: Session["role"] }
  | { status: "no-business" }
  | { status: "error"; message: string }
  | { status: "denied" }
  | { status: "ready"; counties: County[]; businessName: string; campaign: Campaign };

function isAbort(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

function failureMessage(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  return "The campaign could not be saved.";
}

function loadFailure(error: unknown) {
  if (error instanceof CampaignApiError) {
    if (error.status === 403) return "You do not have permission to edit this campaign.";
    if (error.status === 404) {
      return "This campaign could not be found, or this account cannot open it.";
    }
  }
  if (error instanceof Error && error.message) return error.message;
  return "This campaign could not be loaded.";
}

function partialMessage(campaign: Campaign, detail: string) {
  const name = campaign.name.trim() || "This campaign";
  const savedAs = campaign.status === "draft" ? "a draft" : campaign.status;
  return `${name} was saved as ${savedAs}. Publishing failed: ${detail}`;
}

function roleNotice(role: Session["role"]) {
  if (role === "creator") {
    return "Creator accounts cannot edit campaigns. Use a business account that owns this campaign.";
  }
  if (role === "admin") return "Administrator accounts cannot edit campaigns.";
  if (role == null) return "Finish setting up your account before editing campaigns.";
  return "This account cannot edit campaigns.";
}

async function loadCounties(signal: AbortSignal) {
  try {
    const counties = await getCounties(signal);
    if (signal.aborted) return [];
    if (counties.length === 0) {
      throw new Error("Couldn't load counties, so this campaign cannot be edited yet.");
    }
    return counties;
  } catch (error) {
    if (isAbort(error) || signal.aborted) throw error;
    if (error instanceof Error && error.message.startsWith("Couldn't load counties")) throw error;
    throw new Error("Couldn't load counties, so this campaign cannot be edited yet.");
  }
}

async function loadBusinessName(businessId: number) {
  try {
    const businesses = await loadBusinesses();
    const name = businesses.find((business) => business.business_id === businessId)?.name.trim();
    return name || `Business ${businessId}`;
  } catch {
    return `Business ${businessId}`;
  }
}

export default function EditCampaignPage() {
  useExpiredSessionRedirect();
  const { search } = useLocation();
  const params = useParams();
  const campaignId = Number(params.campaignId);
  const idIsValid = Number.isInteger(campaignId) && campaignId > 0;
  const idKey = idIsValid ? String(campaignId) : params.campaignId ?? "";
  const [seenKey, setSeenKey] = useState(idKey);
  const [retry, setRetry] = useState(0);
  const [editor, setEditor] = useState<Editor>({ status: "loading" });
  const [values, setValues] = useState<CampaignFormValues>(emptyCampaignForm);
  const [errors, setErrors] = useState<CampaignFormErrors>({});
  const [submitting, setSubmitting] = useState<"draft" | "open" | "closed" | null>(null);
  const [apiError, setApiError] = useState("");
  const [publication, setPublication] = useState<PublicationFeedback | null>(null);
  const request = useRef<AbortController | null>(null);
  const campaignRef = useRef<Campaign | null>(null);
  const routeCampaignId = useRef<number | null>(idIsValid ? campaignId : null);
  const sessionSeen = useRef<Session | null>(readSession());
  const [sessionKey, setSessionKey] = useState(() => {
    const current = readSession();
    return current ? `${current.userId}:${current.role}:${current.accessToken}` : "";
  });
  routeCampaignId.current = idIsValid ? campaignId : null;

  if (seenKey !== idKey) {
    setSeenKey(idKey);
    setEditor({ status: "loading" });
    setValues(emptyCampaignForm());
    setErrors({});
    setApiError("");
    setPublication(null);
    setSubmitting(null);
  }

  const view: Editor = seenKey === idKey ? editor : { status: "loading" };
  const ready = view.status === "ready" ? view : null;
  campaignRef.current = ready?.campaign ?? null;

  useEffect(() => watchSession(() => {
    const next = readSession();
    const previous = sessionSeen.current;
    sessionSeen.current = next;
    if (!sameSessionIdentity(previous, next)) request.current?.abort();
    const nextKey = next ? `${next.userId}:${next.role}:${next.accessToken}` : "";
    setSessionKey(nextKey);
  }), []);

  useEffect(() => () => {
    request.current?.abort();
  }, [campaignId, sessionKey]);

  useEffect(() => {
    if (!idIsValid) return;
    const controller = new AbortController();
    const started = readSession();
    setEditor({ status: "loading" });
    setApiError("");
    setPublication(null);

    async function load() {
      let session: Session | null = null;
      try {
        session = await refreshSession(controller.signal);
        if (controller.signal.aborted || routeCampaignId.current !== campaignId) return;
        if (started && !isCurrentSession(started) && (!session || !isCurrentSession(session))) return;
        if (!session) {
          if (readSession()) return;
          if (!readSessionExpired()) setEditor({ status: "signed-out" });
          return;
        }
        if (!isCurrentSession(session)) return;
        if (session.role !== "business") {
          setEditor({ status: "wrong-role", role: session.role });
          return;
        }
        const businessIds = verifiedBusinessIds(session);
        if (businessIds.length === 0) {
          setEditor({ status: "no-business" });
          return;
        }

        const campaign = await getCampaign(campaignId, session.accessToken, controller.signal);
        if (!editorRequestCurrent(controller.signal, session, campaignId, routeCampaignId.current)) return;
        if (!businessIds.includes(campaign.business_id)) {
          setEditor({ status: "denied" });
          return;
        }

        const [counties, businessName] = await Promise.all([
          loadCounties(controller.signal),
          loadBusinessName(campaign.business_id),
        ]);
        if (!editorRequestCurrent(controller.signal, session, campaignId, routeCampaignId.current)) return;
        setValues(campaignToFormValues(campaign));
        setErrors({});
        setEditor({ status: "ready", counties, businessName, campaign });
      } catch (error) {
        if (controller.signal.aborted || isAbort(error)) return;
        if (started && !isCurrentSession(started)) return;
        if (session && !isCurrentSession(session)) return;
        if (routeCampaignId.current !== campaignId) return;
        if ((error instanceof CampaignApiError || error instanceof AuthError) && error.status === 401 && session) {
          expireSession(session);
          return;
        }
        setEditor({ status: "error", message: loadFailure(error) });
      }
    }

    load();
    return () => controller.abort();
  }, [campaignId, idIsValid, retry, sessionKey]);

  function saveStillCurrent(signal: AbortSignal, session: Session, existingId: number) {
    return editorRequestCurrent(signal, session, existingId, routeCampaignId.current);
  }

  function remember(campaign: Campaign) {
    if (campaign.status !== "draft" && Array.isArray(campaign.deliverable_requirements)) {
      const { requirements } = campaignToFormValues(campaign);
      setValues((current) => ({ ...current, requirements }));
    }
    setEditor((current) => (
      current.status === "ready" && current.campaign.campaign_id === campaign.campaign_id
        ? { ...current, campaign }
        : current
    ));
  }

  const pendingRequirements = ready?.campaign.status === "open" && !Array.isArray(ready.campaign.deliverable_requirements)
    ? { campaignId: ready.campaign.campaign_id, businessId: ready.campaign.business_id }
    : null;
  const requirementsCheck = usePublishedRequirements(pendingRequirements, (record) => {
    const campaign = campaignRef.current;
    if (campaign?.campaign_id !== record.campaign_id || routeCampaignId.current !== record.campaign_id) return;
    remember({ ...campaign, status: record.status, deliverable_requirements: record.deliverable_requirements });
  });

  async function submit(target: "draft" | "open") {
    const loadedCampaign = campaignRef.current;
    if (submitting || requirementsCheck?.status === "loading" || !loadedCampaign) return;
    const status = loadedCampaign.status;
    const publishing = status === "draft" && target === "open";
    const requested = status === "draft" ? target : status;
    const existingId = loadedCampaign.campaign_id;
    const businessId = loadedCampaign.business_id;
    const descriptionOnly = status === "open";

    const nextErrors = validateCampaignForm(values, !descriptionOnly);
    setErrors(nextErrors);
    setApiError("");
    setPublication(null);
    if (hasCampaignErrors(nextErrors)) return;

    const input = campaignInputFromForm(values, !descriptionOnly);
    if (!input) return;

    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setSubmitting(status === "draft" ? target : status);
    const started = readSession();
    let fresh: Session | null = null;

    try {
      fresh = await refreshSession(controller.signal);
      if (controller.signal.aborted || routeCampaignId.current !== existingId) return;
      if (!fresh) {
        if (readSession()) return;
        if (!readSessionExpired()) {
          setApiError("Sign in with a business account before saving or publishing.");
        }
        return;
      }
      if (!saveStillCurrent(controller.signal, fresh, existingId)) return;
      if (fresh.role !== "business") {
        setApiError("This account cannot edit campaigns.");
        return;
      }
      const businessIds = verifiedBusinessIds(fresh);
      if (!businessIds.includes(businessId)) {
        setApiError("This account cannot edit a campaign for that business.");
        return;
      }
      if (status === "draft") {
        await verifyDraftForSave(existingId, businessId, fresh.accessToken, controller.signal);
      } else if (status === "closed") {
        await verifyCampaignStatusForSave(existingId, businessId, "closed", fresh.accessToken, controller.signal);
      }
      if (!saveStillCurrent(controller.signal, fresh, existingId)) return;

      const campaign = await saveExistingCampaign({
        campaignId: existingId,
        input,
        status,
        publish: publishing,
        token: fresh.accessToken,
        signal: controller.signal,
      });
      if (!saveStillCurrent(controller.signal, fresh, existingId)) return;
      if (campaign.campaign_id !== existingId || campaign.business_id !== businessId) {
        setApiError("The server did not update this campaign.");
        return;
      }
      const nextCampaign = descriptionOnly
        ? campaignKeepingLockedRequirements(loadedCampaign, campaign)
        : campaign;
      remember(nextCampaign);
      if (nextCampaign.status !== requested) {
        setApiError(publishing
          ? partialMessage(nextCampaign, "The campaign status did not match the requested status.")
          : "This campaign changed. Refresh it from My Campaigns before editing again.");
        return;
      }
      const feedback = await publicationFor(nextCampaign, controller.signal);
      if (!saveStillCurrent(controller.signal, fresh, existingId)) return;
      setPublication(feedback);
    } catch (error) {
      // An error from the old editor must not clear a newer session or appear on another campaign.
      if (controller.signal.aborted || isAbort(error)) return;
      if (routeCampaignId.current !== existingId) return;
      if (started && !isCurrentSession(started)) return;
      if (fresh && !isCurrentSession(fresh)) return;
      if (fresh && (error instanceof AuthError || error instanceof CampaignApiError) && error.status === 401) {
        expireSession(fresh);
        return;
      }
      if (error instanceof CampaignApiError && error.campaign?.campaign_id === existingId && error.campaign.business_id === businessId) {
        const kept = error.campaign;
        const nextCampaign = descriptionOnly
          ? campaignKeepingLockedRequirements(loadedCampaign, kept)
          : kept;
        remember(nextCampaign);
        setApiError(publishing ? partialMessage(nextCampaign, error.message) : failureMessage(error));
        return;
      }
      setApiError(failureMessage(error));
    } finally {
      if (request.current === controller) setSubmitting(null);
    }
  }

  const published = ready?.campaign.status === "open";
  const campaignsTo = `/dashboard/business/campaigns${
    search || businessSearch(ready?.campaign.business_id ?? null)
  }`;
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
      {published && (
        <Link
          to="/discover?type=campaign"
          className="inline-flex text-sm font-semibold text-[var(--cg-primary-dark)] no-underline"
        >
          View open campaigns
        </Link>
      )}
    </div>
  );

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl flex-1 px-4 py-10 text-[var(--cg-text)] md:px-8 md:py-14">
        <Link
          to={campaignsTo}
          className="text-sm font-semibold text-[var(--cg-primary-dark)] no-underline"
        >
          My Campaigns
        </Link>
        <div className="mt-4 max-w-2xl">
          <h1 className="text-3xl font-bold tracking-tight text-[var(--cg-primary-dark)] md:text-4xl">
            {ready?.campaign.status === "draft" ? "Edit draft" : "Edit campaign"}
          </h1>
          <p className="mt-3 text-base">
            {published
              ? "Update the description for this published campaign."
              : ready?.campaign.status === "closed"
                ? "Update this closed campaign. Saving keeps it closed, and it is not listed publicly."
                : ready?.campaign.status === "draft"
                  ? "Update this saved draft, then save it or publish it. Saving and publishing update this campaign."
                  : "Drafts can be saved or published. A published campaign can only change its description. A closed campaign can be updated and stays closed."}
          </p>
        </div>

        {!idIsValid && (
          <div className="mt-6">
            <AppNotice tone="error" message="This campaign link is not valid." />
          </div>
        )}

        {idIsValid && view.status === "loading" && !readSessionExpired() && (
          <div className="mt-8 space-y-4" aria-label="Loading campaign">
            <LoadingSkeleton lines={4} />
            <LoadingSkeleton lines={2} />
          </div>
        )}

        {idIsValid && readSessionExpired() && view.status !== "ready" && (
          <p className="mt-6 text-sm">Checking this account...</p>
        )}
        {idIsValid && view.status === "signed-out" && !readSessionExpired() && (
          <div className="mt-6 space-y-3">
            <AppNotice
              tone="info"
              message="Sign in with a business account to edit this campaign."
            />
            <Link
              to="/login"
              state={{ from: `/campaigns/${campaignId}/edit` }}
              className="inline-flex text-sm font-semibold text-[var(--cg-primary-dark)] no-underline"
            >
              Log in
            </Link>
          </div>
        )}

        {idIsValid && view.status === "wrong-role" && (
          <div className="mt-6">
            <AppNotice tone="info" message={roleNotice(view.role)} />
          </div>
        )}

        {idIsValid && view.status === "no-business" && (
          <div className="mt-6">
            <AppNotice
              tone="info"
              message="This account is not linked to a business, so this campaign cannot be edited."
            />
          </div>
        )}

        {idIsValid && view.status === "denied" && (
          <div className="mt-6">
            <AppNotice
              tone="error"
              message="This campaign belongs to a business this account cannot manage."
            />
          </div>
        )}

        {idIsValid && view.status === "error" && (
          <div className="mt-6 space-y-3">
            <AppNotice tone="error" message={view.message} />
            <AppButton
              variant="secondary"
              onPress={() => {
                setEditor({ status: "loading" });
                setRetry((value) => value + 1);
              }}
            >
              Try again
            </AppButton>
          </div>
        )}

        {seenKey === idKey && ready && ready.campaign.campaign_id === campaignId && (
          <>
            <p className="mt-6 text-sm">
              {ready.campaign.status === "draft"
                ? `This draft belongs to ${ready.businessName}.`
                : `This campaign belongs to ${ready.businessName}.`}
            </p>
            <div className="mt-8">
              <CampaignForm
                variant="page"
                values={values}
                errors={errors}
                counties={ready.counties}
                submitting={submitting}
                saveMode={ready.campaign.status}
                fieldsLocked={published}
                requirementsLocked={published}
                requirementsCheck={requirementsCheck}
                banner={apiError || publication?.success || publication?.notice || published ? banner : null}
                onChange={(next) => {
                  setValues(next);
                  setErrors({});
                  setPublication(null);
                  if (!published) {
                    setApiError("");
                  }
                }}
                onSaveDraft={() => submit("draft")}
                onPublish={() => submit("open")}
              />
            </div>
          </>
        )}
    </div>
  );
}
