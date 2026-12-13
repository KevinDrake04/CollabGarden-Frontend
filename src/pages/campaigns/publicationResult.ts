import { useEffect, useEffectEvent, useRef, useState } from "react";
import { verifiedBusinessIds } from "../../api/auth";
import {
  publishedCampaignVisibility,
  readCampaign,
  type Campaign,
  type PublicVisibility,
  type SavedCampaign,
} from "../../api/campaigns";
import { readSession, sameSessionIdentity, useLiveSession } from "../auth/session";
import { campaignEndHasPassed } from "../../utils/campaignAvailability";

export type PublicationFeedback = {
  success: string;
  notice: string | null;
};

function publicationFeedback(
  campaign: Campaign,
  visibility: PublicVisibility | null,
): PublicationFeedback {
  const name = campaign.name.trim() || "This campaign";
  if (campaign.status === "draft") {
    return {
      success: `${name} was saved as a draft. It is not listed publicly.`,
      notice: null,
    };
  }
  if (campaign.status === "closed") {
    return {
      success: `${name} was saved. It remains closed and is not listed publicly.`,
      notice: null,
    };
  }
  if (campaign.status !== "open") {
    return {
      success: `${name} was saved with status ${campaign.status}.`,
      notice: null,
    };
  }
  if (campaignEndHasPassed(campaign.ends_on)) {
    return {
      success: `${name} was saved with status open.`,
      notice: `${name} stays open in My Campaigns. This app hides it from discovery because its end date has passed. The API does not enforce that end date.`,
    };
  }
  if (visibility === "visible") {
    return {
      success: `${name} was saved with status open and appears in public discovery.`,
      notice: null,
    };
  }
  return {
    success: `${name} was saved with status open.`,
    notice: visibility === "absent"
      ? `${name} does not appear in the public open campaign list. Visitors and creators may not see it yet.`
      : `Public discovery could not be checked, so ${name} is not confirmed to be publicly visible.`,
  };
}

export async function publicationFor(campaign: Campaign, signal?: AbortSignal) {
  if (campaign.status !== "open" || campaignEndHasPassed(campaign.ends_on)) {
    return publicationFeedback(campaign, null);
  }
  return publicationFeedback(campaign, await publishedCampaignVisibility(campaign.campaign_id, signal));
}

export type PublishedRequirementsCheck = { status: "loading" | "error"; retry: () => void };

export function usePublishedRequirements(
  scope: Pick<SavedCampaign, "campaignId" | "businessId"> | null,
  onRead: (campaign: Campaign) => void,
): PublishedRequirementsCheck | null {
  const session = useLiveSession();
  const campaignId = scope?.campaignId;
  const businessId = scope?.businessId;
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const active = useRef({ campaignId, businessId, session, attempt });
  const scopeChanged = active.current.campaignId !== campaignId
    || active.current.businessId !== businessId
    || active.current.session !== session
    || active.current.attempt !== attempt;
  active.current = { campaignId, businessId, session, attempt };
  if (scopeChanged && failed) setFailed(false);
  const canRead = session?.role === "business" && businessId != null && verifiedBusinessIds(session).includes(businessId);
  // The editor can switch campaigns while the GET is pending.
  const applyToCurrentEditor = useEffectEvent((campaign: Campaign) => {
    if (campaign.campaign_id === campaignId && campaign.business_id === businessId) onRead(campaign);
  });

  useEffect(() => {
    if (!canRead || campaignId == null || !session) return;
    const controller = new AbortController();
    const current = () => {
      const stored = readSession();
      return !controller.signal.aborted && stored != null && sameSessionIdentity(session, stored)
        && verifiedBusinessIds(stored).includes(businessId);
    };
    // A finished read belongs only to the campaign and session that started it.
    const stillThisRequest = () => {
      const latest = active.current;
      return latest.campaignId === campaignId
        && latest.businessId === businessId
        && latest.session === session
        && latest.attempt === attempt;
    };
    // Another editor could change requirements before a status-only publication.
    readCampaign(campaignId, session.accessToken, controller.signal).then((campaign) => {
      if (!current() || !stillThisRequest()) return;
      if (campaign.business_id === businessId && (campaign.status === "closed" ||
        (campaign.status === "open" && campaign.deliverable_requirements !== undefined))) {
        applyToCurrentEditor(campaign);
      } else setFailed(true);
    }).catch(() => {
      if (current() && stillThisRequest()) setFailed(true);
    });
    return () => controller.abort();
  }, [campaignId, businessId, canRead, session, attempt]);

  if (!scope) return null;
  return {
    status: !canRead || failed ? "error" : "loading",
    retry: () => setAttempt((value) => value + 1),
  };
}
