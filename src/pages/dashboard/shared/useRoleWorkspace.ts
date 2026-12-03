import { useEffect, useRef, useState } from "react";
import { verifiedBusinessIds, type AccountRole, type Session } from "../../../api/auth";
import { CampaignApiError } from "../../../api/campaigns";
import { ProfileRequestError } from "../../../api/profileRequest";
import {
  CollaborationApiError,
  collaborationErrorMessage,
  listCreatorNames,
  loadCampaignDeliverables,
  loadCreatorCampaignDeliverables,
  type CollaborationWorkspace,
} from "../../../api/collaborations";
import { expireSession, isCurrentSession, readSessionExpired } from "../../auth/session";
import { resolveCreatorId, useOwnProfile } from "../../auth/workspaceProfile";
import { useVisibleRefresh } from "../../../utils/useVisibleRefresh";
import { useBusinessCampaigns } from "../business/useBusinessCampaigns";
import { useSelectedBusiness } from "./selectedBusiness";
import { useWorkspaceSession } from "./workspaceSession";

type RoleWorkspaceView =
  | { kind: "checking" }
  | { kind: "signed-out"; expired: boolean }
  | { kind: "wrong-role"; role: AccountRole }
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; workspace: CollaborationWorkspace };

export function clearSessionIfUnauthorized(error: unknown, session: Session) {
  if (!(error instanceof CollaborationApiError || error instanceof CampaignApiError || error instanceof ProfileRequestError) || error.status !== 401) {
    return false;
  }
  expireSession(session);
  return true;
}

type WorkspaceLoad = { kind: "error"; message: string }
  | { kind: "ready"; access: CollaborationWorkspace["access"]; creatorId?: number; incomplete?: boolean };

export function useRoleWorkspace(expectedRole: "creator" | "business") {
  const account = useWorkspaceSession();
  const session = account.session;
  const active = account.accountState === "ready" && session?.role === expectedRole ? session : null;
  const business = active?.role === "business" ? active : null;
  const ids = business ? verifiedBusinessIds(business) : [];
  const { selected, choose } = useSelectedBusiness(business?.userId ?? null, ids, business?.businessId ?? null, !!business);
  const { load: campaignLoad, retry: retryCampaigns } = useBusinessCampaigns(business);
  const campaigns = campaignLoad.status === "ready" ? campaignLoad.campaigns : null;
  const [retry, setRetry] = useState(0);
  const generation = useRef(0);
  const flight = useRef<AbortController | null>(null);
  const [result, setResult] = useState<{ session: Session; businessId: number | null; load: WorkspaceLoad } | null>(null);
  const [names, setNames] = useState<{ session: Session; items: CollaborationWorkspace["creatorNames"] } | null>(null);
  const load = result?.session === active && result.businessId === selected ? result.load : null;
  const hasBusiness = selected != null;
  const creatorId = account.account?.creatorId ?? null;
  const ownCreator = useOwnProfile(active?.role === "creator" ? active : null, "creator");

  useEffect(() => {
    if (!business || !hasBusiness) return;
    const controller = new AbortController();
    listCreatorNames(controller.signal).then((items) => {
      if (!controller.signal.aborted && isCurrentSession(business)) setNames({ session: business, items });
    }).catch(() => {});
    return () => controller.abort();
  }, [business, hasBusiness]);

  async function loadWorkspace(signal: AbortSignal, seen: number) {
    if (!active || (active.role === "business" && (!campaigns || selected == null))) return;
    const request = campaigns && active.role === "business"
      ? loadCampaignDeliverables(campaigns.filter((campaign) => campaign.business_id === selected), active, signal)
        .then((access) => ({ access }))
      : resolveCreatorId(active, creatorId).then((id) => loadCreatorCampaignDeliverables(active, id, signal));
    try {
      const data = await request;
      if (signal.aborted || !isCurrentSession(active) || seen !== generation.current) return;
      setResult({ session: active, businessId: selected, load: { kind: "ready", ...data } });
    } catch (error: unknown) {
      if (signal.aborted || !isCurrentSession(active) || seen !== generation.current || clearSessionIfUnauthorized(error, active)) return;
      setResult((current) => current?.session === active && current.businessId === selected && current.load.kind === "ready"
        ? current
        : { session: active, businessId: selected, load: { kind: "error", message: collaborationErrorMessage(error) } });
    }
  }

  useEffect(() => {
    if (!active || (active.role === "business" && (!campaigns || selected == null))) {
      generation.current += 1;
      flight.current?.abort();
      flight.current = null;
      return;
    }
    const controller = new AbortController();
    flight.current?.abort();
    flight.current = controller;
    const seen = ++generation.current;
    void loadWorkspace(controller.signal, seen).finally(() => {
      if (flight.current === controller) flight.current = null;
    });
    return () => controller.abort();
  }, [active, campaigns, selected, retry, creatorId]);

  useVisibleRefresh((signal) => {
    if (flight.current && !flight.current.signal.aborted) return;
    const controller = new AbortController();
    flight.current = controller;
    const seen = generation.current;
    return loadWorkspace(AbortSignal.any([signal, controller.signal]), seen).finally(() => {
      if (flight.current === controller) flight.current = null;
    });
  }, active != null && (active.role === "creator" || (campaigns != null && selected != null)));

  function updateAccess(
    update: (access: CollaborationWorkspace["access"]) => CollaborationWorkspace["access"],
  ) {
    if (!active || !isCurrentSession(active)) return;
    generation.current += 1;
    flight.current?.abort();
    setResult((current) => current?.session === active && current.businessId === selected && current.load.kind === "ready"
      ? { ...current, load: { ...current.load, access: update(current.load.access) } }
      : current);
  }

  function reload() {
    generation.current += 1;
    flight.current?.abort();
    setResult(null);
    if (account.accountState === "error") account.retry();
    else if (business) retryCampaigns();
    else setRetry((value) => value + 1);
  }

  let view: RoleWorkspaceView;
  if (!session) view = { kind: "signed-out", expired: readSessionExpired() };
  else if (account.accountState === "pending") view = { kind: "checking" };
  else if (account.accountState === "error") view = { kind: "error", message: account.accountError };
  else if (!active) view = { kind: "wrong-role", role: session.role };
  else if (business && campaignLoad.status === "error") view = { kind: "error", message: campaignLoad.message };
  else if (load?.kind === "error") view = load;
  else if (load?.kind === "ready" || (business && !hasBusiness)) {
    const ownName = ownCreator?.display_name.trim() || account.account?.displayName;
    const creatorNames = names?.session === session ? names.items : {};
    view = {
      kind: "ready",
      workspace: {
        session,
        access: load?.access ?? [],
        creatorId: load?.creatorId,
        incomplete: load?.incomplete,
        creatorNames: load?.creatorId != null && ownName ? { [load.creatorId]: ownName } : creatorNames,
      },
    };
  } else view = { kind: "loading" };

  return { view, reload, updateAccess, active, ids, selected, choose };
}
