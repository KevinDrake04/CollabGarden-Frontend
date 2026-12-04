import { useEffect, useRef, useState } from "react";
import { verifiedBusinessIds, type Session } from "../../../api/auth";
import {
  CampaignApiError,
  listCampaigns,
  withConfirmedClosure,
  type Campaign,
} from "../../../api/campaigns";
import { expireSession, isCurrentSession } from "../../auth/session";

type CampaignLoad =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; campaigns: Campaign[] };

type CampaignResult = { session: Session; load: CampaignLoad };

export function confirmClosedCampaigns(campaigns: readonly Campaign[], confirmed: Campaign) {
  let changed = false;
  const next = campaigns.map((campaign) => {
    const closed = withConfirmedClosure(campaign, confirmed);
    if (!closed) return campaign;
    changed = true;
    return closed;
  });
  return changed ? next : null;
}

export function useBusinessCampaigns(session: Session | null) {
  const [result, setResult] = useState<CampaignResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const resultRef = useRef(result);
  resultRef.current = result;

  useEffect(() => {
    if (!session) {
      setResult(null);
      resultRef.current = null;
      return;
    }
    const ids = verifiedBusinessIds(session);
    if (ids.length === 0) {
      const next: CampaignResult = { session, load: { status: "ready", campaigns: [] } };
      resultRef.current = next;
      setResult(next);
      return;
    }
    const controller = new AbortController();
    const requestGeneration = ++generation.current;
    listCampaigns({ signal: controller.signal, token: session.accessToken, cache: "no-store" })
      .then((campaigns) => {
        if (controller.signal.aborted || !isCurrentSession(session)) return;
        const owned = campaigns
          .filter((campaign) => ids.includes(campaign.business_id))
          .sort((left, right) => left.campaign_id - right.campaign_id);
        setResult((current) => {
          // A list response applies only when no newer load or confirmed close has started.
          if (requestGeneration !== generation.current) return current;
          const next: CampaignResult = { session, load: { status: "ready", campaigns: owned } };
          resultRef.current = next;
          return next;
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || !isCurrentSession(session)) return;
        if (requestGeneration !== generation.current) return;
        if (error instanceof CampaignApiError && error.status === 401) {
          expireSession(session);
          return;
        }
        const message = error instanceof Error ? error.message : "Couldn't load campaigns.";
        setResult((current) => {
          if (requestGeneration !== generation.current) return current;
          return current?.session === session && current.load.status === "ready"
            ? current
            : { session, load: { status: "error", message } };
        });
      });
    return () => controller.abort();
  }, [session, attempt]);

  const load: CampaignLoad = result?.session === session ? result.load : { status: "loading" };

  function applyConfirmedClose(campaign: Campaign) {
    const current = resultRef.current;
    if (!session || !current || current.session !== session || current.load.status !== "ready") return;
    if (!verifiedBusinessIds(session).includes(campaign.business_id)) return;
    const campaigns = confirmClosedCampaigns(current.load.campaigns, campaign);
    if (!campaigns) return;
    generation.current += 1;
    const next = { session, load: { status: "ready" as const, campaigns } };
    resultRef.current = next;
    setResult(next);
  }

  return {
    load,
    applyConfirmedClose,
    retry: () => {
      setResult(null);
      resultRef.current = null;
      setAttempt((value) => value + 1);
    },
  };
}
