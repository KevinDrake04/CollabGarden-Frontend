/// <reference types="vite/client" />

// Campaign contract from the CollabGarden OpenAPI spec.
// POST /api/v1/campaigns requires a bearer token. The body needs business_id,
// name, and deliverable_requirements (at least one). Status is not part of create.
// Each requirement is { deliverable_type: post | story | reel, quantity }, and
// quantity must be an integer greater than zero.
// PATCH /api/v1/campaigns/{campaign_id} treats every present key as a change,
// including a value that matches the saved campaign.
// Drafts can change every field. Status can move to open or closed.
// Open campaigns can change description and status only. Status can move to
// closed, and cannot move back to draft. Publishing means status "open".
// Closed campaigns can change every field. Status can move back to open, and
// cannot move back to draft. This editor saves closed campaigns in place and
// does not change their status.
// GET /api/v1/campaigns/{campaign_id} reads one campaign. Callers must still
// reject a campaign whose business_id is outside the signed-in account's
// business ids. A draft missing from that read is taken from the authenticated
// list when the same id is present. Updating an existing id uses PATCH only.
// GET /api/v1/campaigns accepts an optional status and an optional bearer token.
// There is no business_id filter. Callers must keep only campaigns for a business
// the signed-in account is allowed to view.
// GET /api/v1/campaigns?status=open is the public discovery list.
// This is separate from the creator deliverable submission API.

import { reportIfOnboardingRequired } from "./onboardingRequired";

export type OfferType = "gifted" | "dining" | "paid";
export type CampaignStatus = "draft" | "open" | "closed";
export type DeliverableType = "post" | "story" | "reel";

export type DeliverableRequirement = {
  deliverable_type: DeliverableType;
  quantity: number;
};

export type Campaign = {
  campaign_id: number;
  business_id: number;
  name: string;
  description: string | null;
  status: CampaignStatus;
  offer_type: OfferType | null;
  starts_on: string | null;
  ends_on: string | null;
  county_ids: number[];
  deliverable_requirements?: DeliverableRequirement[];
};

export type CampaignInput = {
  name: string;
  description: string;
  offer_type: OfferType;
  starts_on: string;
  ends_on: string;
  county_ids: number[];
  deliverable_requirements?: DeliverableRequirement[];
};

export type ApplicationStatus = "pending" | "accepted" | "rejected" | "withdrawn";

export type CampaignCreator = {
  creator_id: number;
  display_name: string;
  photo_url?: string | null;
};

export type ApplicationCampaignSummary = {
  campaign_id?: number | null;
  business_id?: number | null;
  name?: string | null;
  status?: CampaignStatus | null;
  offer_type?: OfferType | null;
  starts_on?: string | null;
  ends_on?: string | null;
};

export type CampaignApplication = {
  application_id: number;
  campaign_id: number;
  creator_id: number;
  status: ApplicationStatus;
  message?: string | null;
  business_id?: number;
  creator?: CampaignCreator | null;
  campaign?: ApplicationCampaignSummary | null;
};

export function applicationBusinessId(item: Pick<CampaignApplication, "business_id" | "campaign">) {
  if (typeof item.business_id === "number" && Number.isInteger(item.business_id) && item.business_id > 0) {
    return item.business_id;
  }
  const nested = item.campaign?.business_id;
  if (typeof nested === "number" && Number.isInteger(nested) && nested > 0) return nested;
  return null;
}

export const applicationMessageLimit = 1000;

export class CampaignApiError extends Error {
  readonly status: number;
  readonly campaign?: Campaign;

  constructor(status: number, message: string, campaign?: Campaign) {
    super(message);
    this.name = "CampaignApiError";
    this.status = status;
    this.campaign = campaign;
  }
}

export function shouldRecheckApplication(error: unknown) {
  return !(error instanceof CampaignApiError) || error.status === 408 || error.status === 409 || error.status >= 500
    || (error.status >= 200 && error.status < 300);
}

type RequestOptions = {
  method?: string;
  body?: string;
  token?: string | null;
  signal?: AbortSignal;
  cache?: RequestCache;
};

function baseUrl() {
  const url = import.meta.env.VITE_API_URL?.replace(/\/$/, "");
  if (!url) throw new CampaignApiError(0, "Missing VITE_API_URL in .env.local");
  return url;
}

const campaignFieldLabels: Record<string, string> = {
  name: "campaign title",
  description: "description",
  offer_type: "offer type",
  starts_on: "start date",
  ends_on: "end date",
  county_ids: "counties",
  deliverable_requirements: "deliverable requirements",
  deliverable_type: "deliverable type",
  quantity: "quantity",
  status: "status",
  business_id: "business",
};

function campaignFieldLabel(field: string) {
  return campaignFieldLabels[field] ?? field.replaceAll("_", " ");
}

function joinFieldLabels(labels: string[]) {
  if (labels.length === 0) return "other details";
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")}, and ${labels[labels.length - 1]}`;
}

function listedCampaignFields(serialized: string) {
  return [...serialized.matchAll(/['"]([A-Za-z_][A-Za-z0-9_]*)['"]/g)].map((match) => (
    campaignFieldLabel(match[1])
  ));
}

export function readableCampaignDetail(detail: string) {
  const text = detail.trim().replace(/^Value error,\s*/i, "");
  const locked = text.match(
    /^Open campaigns can only change description and status\. Close the campaign to change:\s*(\[[\s\S]*\])\s*$/,
  );
  if (locked) {
    return `Published campaigns can only change the description. Close the campaign before changing ${joinFieldLabels(listedCampaignFields(locked[1]))}.`;
  }
  if (text === "ends_on cannot be before starts_on") {
    return "The end date must be on or after the start date.";
  }
  const empty = text.match(/^([a-z_]+) cannot be null$/);
  if (empty && campaignFieldLabels[empty[1]]) {
    const label = campaignFieldLabel(empty[1]);
    const article = /^[aeiou]/i.test(label) ? "an" : "a";
    return `Enter ${article} ${label}.`;
  }
  const transition = text.match(/^Cannot change status from ([a-z]+) to ([a-z]+)$/);
  if (transition) {
    const from = transition[1];
    const to = transition[2];
    if (to === "draft") return `A ${from} campaign cannot be changed back to a draft.`;
    return `A ${from} campaign cannot be changed to ${to}.`;
  }
  if (text.startsWith("Unknown county_id")) return "One of the selected counties is not available.";
  return text
    .replaceAll(/\bdeliverable_requirements\b/g, "deliverable requirements")
    .replaceAll(/\bdeliverable_type\b/g, "deliverable type")
    .replaceAll(/\boffer_type\b/g, "offer type")
    .replaceAll(/\bcounty_ids\b/g, "counties")
    .replaceAll(/\bstarts_on\b/g, "start date")
    .replaceAll(/\bends_on\b/g, "end date")
    .replaceAll(/\bbusiness_id\b/g, "business");
}

function validationMessage(item: unknown) {
  if (!item || typeof item !== "object" || !("msg" in item)) return [];
  const message = item.msg;
  if (typeof message !== "string" || !message.trim()) return [];
  const readable = readableCampaignDetail(message);
  const loc = "loc" in item && Array.isArray(item.loc) ? item.loc : [];
  const field = [...loc].reverse().find((part): part is string => (
    typeof part === "string" && part !== "body" && part !== "query" && part !== "path"
  ));
  if (!field) return [readable];
  const label = campaignFieldLabel(field);
  if (readable.toLowerCase().includes(label)) return [readable];
  return [`${label.charAt(0).toUpperCase()}${label.slice(1)}: ${readable}`];
}

function errorMessage(status: number, body: unknown) {
  if (!body || typeof body !== "object" || !("detail" in body)) {
    return `API request failed: ${status}`;
  }

  const detail = body.detail;
  if (typeof detail === "string" && detail.trim()) return readableCampaignDetail(detail);

  if (Array.isArray(detail)) {
    const messages = detail.flatMap(validationMessage);
    if (messages.length > 0) return messages.join(" ");
  }

  return `API request failed: ${status}`;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body) headers["Content-Type"] = "application/json";
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  const response = await fetch(`${baseUrl()}${path}`, {
    method: options.method ?? "GET",
    body: options.body,
    headers,
    signal: options.signal,
    cache: options.cache,
  });

  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      throw new CampaignApiError(response.status, `API request failed: ${response.status}`);
    }
  }

  if (!response.ok) {
    const message = errorMessage(response.status, body);
    reportIfOnboardingRequired(response.status, message, options.token);
    throw new CampaignApiError(response.status, message);
  }

  return body as T;
}

function campaignBody(input: CampaignInput, businessId: number) {
  return {
    business_id: businessId,
    name: input.name,
    description: input.description,
    offer_type: input.offer_type,
    starts_on: input.starts_on,
    ends_on: input.ends_on,
    county_ids: input.county_ids,
    deliverable_requirements: input.deliverable_requirements,
  };
}

function updateBody(input: Partial<CampaignInput> & { status?: CampaignStatus }) {
  const body: Partial<CampaignInput> & { status?: CampaignStatus } = {};
  if (input.name !== undefined) body.name = input.name;
  if (input.description !== undefined) body.description = input.description;
  if (input.offer_type !== undefined) body.offer_type = input.offer_type;
  if (input.starts_on !== undefined) body.starts_on = input.starts_on;
  if (input.ends_on !== undefined) body.ends_on = input.ends_on;
  if (input.county_ids !== undefined) body.county_ids = input.county_ids;
  if (input.deliverable_requirements !== undefined) {
    body.deliverable_requirements = input.deliverable_requirements;
  }
  if (input.status !== undefined) body.status = input.status;
  return body;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function parseRequirements(value: unknown): DeliverableRequirement[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const requirements: DeliverableRequirement[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const deliverableType = item.deliverable_type;
    const quantity = item.quantity;
    if (deliverableType !== "post" && deliverableType !== "story" && deliverableType !== "reel") continue;
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1) continue;
    requirements.push({ deliverable_type: deliverableType, quantity });
  }
  return requirements;
}

function parseCampaign(value: unknown, options?: { allowIncomplete?: boolean }): Campaign | null {
  if (!isRecord(value)) return null;
  const campaignId = value.campaign_id;
  const businessId = value.business_id;
  const rawName = value.name;
  const status = value.status;
  if (typeof campaignId !== "number" || !Number.isInteger(campaignId)) return null;
  if (typeof businessId !== "number" || !Number.isInteger(businessId)) return null;
  const name = typeof rawName === "string"
    ? rawName
    : options?.allowIncomplete && rawName == null
      ? ""
      : null;
  if (name == null) return null;
  if (!options?.allowIncomplete && !name.trim()) return null;
  if (status !== "draft" && status !== "open" && status !== "closed") return null;

  const offer = value.offer_type;
  const description = value.description;
  const startsOn = value.starts_on;
  const endsOn = value.ends_on;
  return {
    campaign_id: campaignId,
    business_id: businessId,
    name,
    description: typeof description === "string" ? description : null,
    status,
    offer_type: offer === "gifted" || offer === "dining" || offer === "paid" ? offer : null,
    starts_on: typeof startsOn === "string" ? startsOn : null,
    ends_on: typeof endsOn === "string" ? endsOn : null,
    county_ids: Array.isArray(value.county_ids)
      ? value.county_ids.filter((id): id is number => typeof id === "number" && Number.isInteger(id))
      : [],
    deliverable_requirements: parseRequirements(value.deliverable_requirements),
  };
}

export function listCampaigns(options: {
  signal?: AbortSignal;
  token?: string | null;
  status?: CampaignStatus;
  cache?: RequestCache;
} = {}) {
  const query = options.status ? `?status=${encodeURIComponent(options.status)}` : "";
  return request<unknown>(`/api/v1/campaigns${query}`, {
    signal: options.signal,
    token: options.token || undefined,
    cache: options.cache,
  }).then((body) => {
    if (!Array.isArray(body)) {
      throw new CampaignApiError(200, "Campaign list was not in the expected format.");
    }
    const campaigns = body.flatMap((item) => {
      const campaign = parseCampaign(item);
      return campaign ? [campaign] : [];
    });
    if (body.length > 0 && campaigns.length === 0) {
      throw new CampaignApiError(200, "Campaign list was not in the expected format.");
    }
    return campaigns;
  });
}

// Only anonymous discovery results are shared across routes and accounts.
let openCampaignsCache: { campaigns: Campaign[]; savedAt: number } | null = null;
let openCampaignsRequest: Promise<Campaign[]> | null = null;
let openCampaignsGeneration = 0;
const openCampaignsListeners = new Set<() => void>();
const OPEN_CAMPAIGNS_CACHE_MS = 60_000;

export function getOpenCampaignsGeneration() {
  return openCampaignsGeneration;
}

export function watchOpenCampaigns(listener: () => void) {
  openCampaignsListeners.add(listener);
  return () => { openCampaignsListeners.delete(listener); };
}

function invalidateOpenCampaigns() {
  openCampaignsGeneration += 1;
  openCampaignsCache = null;
  openCampaignsRequest = null;
  for (const listener of openCampaignsListeners) listener();
}

export function listOpenCampaigns(force = false, signal?: AbortSignal): Promise<Campaign[]> {
  if (!signal && !force && openCampaignsCache && Date.now() - openCampaignsCache.savedAt < OPEN_CAMPAIGNS_CACHE_MS) {
    return Promise.resolve(openCampaignsCache.campaigns);
  }
  if (!signal && !force && openCampaignsRequest) return openCampaignsRequest;

  // A write can invalidate this request before it returns. Wait for the new list in that case.
  const generation = openCampaignsGeneration;
  const pending = listCampaigns({ status: "open", cache: "no-store", signal })
    .then((campaigns) => {
      signal?.throwIfAborted();
      if (generation !== openCampaignsGeneration) return listOpenCampaigns(false, signal);
      const open = campaigns.filter((campaign) => campaign.status === "open");
      if (signal || openCampaignsRequest === pending) {
        openCampaignsCache = { campaigns: open, savedAt: Date.now() };
      }
      return open;
    }, (error: unknown) => {
      if (generation !== openCampaignsGeneration && !signal?.aborted) return listOpenCampaigns(false, signal);
      throw error;
    })
    .finally(() => {
      if (openCampaignsRequest === pending) openCampaignsRequest = null;
    });
  if (!signal) openCampaignsRequest = pending;
  return pending;
}

async function requestList<T>(path: string, token: string, signal?: AbortSignal) {
  const items = await request<T[]>(path, { token, signal, cache: "no-store" });
  if (!Array.isArray(items)) throw new CampaignApiError(200, "Couldn't read the response. Please try again.");
  return items;
}

function isPositiveId(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isCampaignApplication(value: unknown): value is CampaignApplication {
  if (!isRecord(value)) return false;
  const { application_id, campaign_id, creator_id, status, message, creator, campaign } = value;
  if (!isPositiveId(application_id) || !isPositiveId(campaign_id) || !isPositiveId(creator_id) ||
      (status !== "pending" && status !== "accepted" && status !== "rejected" && status !== "withdrawn") ||
      (message != null && typeof message !== "string")) return false;
  if (creator != null && (!isRecord(creator) || creator.creator_id !== creator_id ||
      typeof creator.display_name !== "string" ||
      (creator.photo_url != null && typeof creator.photo_url !== "string"))) return false;
  return campaign == null || (isRecord(campaign) &&
    (campaign.campaign_id == null || campaign.campaign_id === campaign_id) &&
    (campaign.name == null || typeof campaign.name === "string") && (campaign.status == null ||
      campaign.status === "draft" || campaign.status === "open" || campaign.status === "closed"));
}

function optionalDate(value: unknown) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
}

function cleanCreator(creator: CampaignApplication["creator"]): CampaignApplication["creator"] {
  if (!creator) return creator;
  return {
    creator_id: creator.creator_id,
    display_name: creator.display_name,
    ...(typeof creator.photo_url === "string" ? { photo_url: creator.photo_url } : {}),
  };
}

// Keep the public application fields the screens render. Extra response fields,
// including any contact details, are not copied onto the object passed to the UI.
function cleanApplication(item: CampaignApplication): CampaignApplication {
  const rawCampaign = item.campaign;
  const businessId = isPositiveId(item.business_id)
    ? item.business_id
    : rawCampaign && isPositiveId(rawCampaign.business_id)
      ? rawCampaign.business_id
      : undefined;
  const offer = rawCampaign?.offer_type;
  const campaign = rawCampaign == null ? rawCampaign : {
    campaign_id: rawCampaign.campaign_id,
    name: rawCampaign.name,
    status: rawCampaign.status,
    ...(isPositiveId(rawCampaign.business_id) ? { business_id: rawCampaign.business_id } : {}),
    ...(offer === "gifted" || offer === "dining" || offer === "paid" ? { offer_type: offer } : {}),
    ...(optionalDate(rawCampaign.starts_on) ? { starts_on: optionalDate(rawCampaign.starts_on) } : {}),
    ...(optionalDate(rawCampaign.ends_on) ? { ends_on: optionalDate(rawCampaign.ends_on) } : {}),
  };
  return {
    application_id: item.application_id,
    campaign_id: item.campaign_id,
    creator_id: item.creator_id,
    status: item.status,
    message: item.message,
    ...(businessId ? { business_id: businessId } : {}),
    creator: cleanCreator(item.creator),
    campaign,
  };
}

async function requestApplications(path: string, token: string, signal?: AbortSignal) {
  const items = await requestList<unknown>(path, token, signal);
  if (!items.every(isCampaignApplication)) {
    throw new CampaignApiError(200, "Couldn't read the application list. Please try again.");
  }
  return items.map(cleanApplication);
}

export function listMyApplications(token: string, signal?: AbortSignal) {
  return requestApplications("/api/v1/creators/me/applications", token, signal);
}

export async function listCampaignApplications(campaignId: number, token: string, signal?: AbortSignal) {
  const items = await requestApplications(`/api/v1/campaigns/${campaignId}/applications`, token, signal);
  return items.filter((item) => item.campaign_id === campaignId);
}

export async function applyToCampaign(campaignId: number, message: string, token: string) {
  const application = await request<unknown>(`/api/v1/campaigns/${campaignId}/applications`, {
    method: "POST",
    body: message ? JSON.stringify({ message }) : undefined,
    token,
  });
  if (!isCampaignApplication(application) || application.campaign_id !== campaignId) {
    throw new CampaignApiError(201, "Couldn't confirm your application.");
  }
  return cleanApplication(application);
}

export async function withdrawApplication(campaignId: number, token: string) {
  const body = await request<unknown>(`/api/v1/campaigns/${campaignId}/applications/me`, {
    method: "DELETE",
    token,
  });
  if (body == null) return null;
  if (!isCampaignApplication(body) || body.campaign_id !== campaignId || body.status !== "withdrawn") {
    throw new CampaignApiError(200, "Couldn't confirm the withdrawal.");
  }
  return cleanApplication(body);
}

export async function decideApplication(application: CampaignApplication, decision: "accept" | "reject", token: string) {
  const updated = await request<unknown>(`/api/v1/applications/${application.application_id}/${decision}`, {
    method: "POST", token,
  });
  const expectedStatus = decision === "accept" ? "accepted" : "rejected";
  if (!isCampaignApplication(updated) || updated.application_id !== application.application_id ||
      updated.campaign_id !== application.campaign_id || updated.creator_id !== application.creator_id ||
      updated.status !== expectedStatus) {
    throw new CampaignApiError(200, "Couldn't confirm the application decision.");
  }
  return cleanApplication({
    ...updated,
    creator: updated.creator ?? application.creator,
    message: updated.message ?? application.message,
    business_id: updated.business_id ?? application.business_id,
    campaign: updated.campaign ?? application.campaign,
  });
}

export function listCampaignCreators(campaignId: number, token: string, signal?: AbortSignal) {
  return requestList<CampaignCreator>(`/api/v1/campaigns/${campaignId}/creators`, token, signal);
}

export async function readCampaign(campaignId: number, token: string, signal?: AbortSignal) {
  const body = await request<unknown>(`/api/v1/campaigns/${campaignId}`, { token, signal, cache: "no-store" });
  const campaign = parseCampaign(body, { allowIncomplete: true });
  if (!campaign || campaign.campaign_id !== campaignId) {
    throw new CampaignApiError(200, "Campaign was not in the expected format.");
  }
  return campaign;
}

export async function getCampaign(campaignId: number, token: string, signal?: AbortSignal) {
  if (!Number.isInteger(campaignId) || campaignId < 1) {
    throw new CampaignApiError(404, "This draft could not be found.");
  }
  try {
    return await readCampaign(campaignId, token, signal);
  } catch (error) {
    if (!(error instanceof CampaignApiError) || error.status !== 404) throw error;
    const listed = await listCampaigns({ token, signal, cache: "no-store" });
    const match = listed.find((campaign) => campaign.campaign_id === campaignId);
    if (!match) throw error;
    return match;
  }
}

const refreshBeforeEditing = "This campaign changed. Refresh it from My Campaigns before editing again.";

export async function verifyCampaignStatusForSave(
  campaignId: number,
  businessId: number,
  expected: CampaignStatus,
  token: string,
  signal?: AbortSignal,
) {
  const current = await getCampaign(campaignId, token, signal);
  if (current.business_id !== businessId) {
    throw new CampaignApiError(403, "This account cannot edit a campaign for that business.");
  }
  if (current.status !== expected) {
    throw new CampaignApiError(409, refreshBeforeEditing);
  }
}

export function verifyDraftForSave(campaignId: number, businessId: number, token: string, signal?: AbortSignal) {
  // Another editor may have published the draft since this form was loaded.
  return verifyCampaignStatusForSave(campaignId, businessId, "draft", token, signal);
}

// Open updates keep only the fields the backend accepts. Any other key is a
// change, even when the form still shows the saved value. Closed and draft
// updates can send the whole editable record. Status is a separate request.
export function campaignPatch(status: CampaignStatus, input: CampaignInput): Partial<CampaignInput> {
  if (status === "open") return { description: input.description };
  const patch: Partial<CampaignInput> = {
    name: input.name,
    description: input.description,
    offer_type: input.offer_type,
    starts_on: input.starts_on,
    ends_on: input.ends_on,
    county_ids: [...input.county_ids],
  };
  if (input.deliverable_requirements !== undefined) {
    patch.deliverable_requirements = input.deliverable_requirements.map((item) => ({ ...item }));
  }
  return patch;
}

function createCampaign(
  input: CampaignInput,
  businessId: number,
  token: string,
  signal?: AbortSignal,
) {
  return request<Campaign>("/api/v1/campaigns", {
    method: "POST",
    body: JSON.stringify(campaignBody(input, businessId)),
    token,
    signal,
  }).finally(invalidateOpenCampaigns);
}

function updateCampaign(
  campaignId: number,
  input: Partial<CampaignInput> & { status?: CampaignStatus },
  token: string,
  signal?: AbortSignal,
) {
  return request<Campaign>(`/api/v1/campaigns/${campaignId}`, {
    method: "PATCH",
    body: JSON.stringify(updateBody(input)),
    token,
    signal,
  }).finally(invalidateOpenCampaigns);
}

export async function saveExistingCampaign(options: {
  campaignId: number;
  input: CampaignInput;
  status: CampaignStatus;
  publish: boolean;
  token: string;
  signal?: AbortSignal;
}) {
  const { campaignId, input, status, publish, token, signal } = options;
  if (!Number.isInteger(campaignId) || campaignId < 1) {
    throw new CampaignApiError(404, "This campaign could not be found.");
  }
  // Field edits never include status. Publishing a draft is a second request,
  // and only while that save is still a draft. Open and closed saves stay put.
  const saved = await updateCampaign(campaignId, campaignPatch(status, input), token, signal);
  const shouldPublish = publish && status === "draft" && saved.campaign_id === campaignId && saved.status === "draft";
  if (!shouldPublish) return saved;
  try {
    return await updateCampaign(campaignId, { status: "open" }, token, signal);
  } catch (error) {
    if (error instanceof CampaignApiError) {
      throw new CampaignApiError(error.status, error.message, saved);
    }
    throw error;
  }
}

export type SavedCampaign = {
  campaignId: number;
  businessId: number;
  status: CampaignStatus;
};

export function campaignKeepingLockedRequirements(current: Campaign, saved: Campaign): Campaign {
  return {
    ...current,
    ...saved,
    deliverable_requirements: current.deliverable_requirements ?? saved.deliverable_requirements,
  };
}

export function closeTargetStillVisible(
  campaign: Campaign,
  selectedBusinessId: number | null,
  visibleCampaigns: readonly Campaign[],
) {
  return campaign.status === "open"
    && selectedBusinessId != null
    && campaign.business_id === selectedBusinessId
    && visibleCampaigns.some((item) => (
      item.campaign_id === campaign.campaign_id && item.business_id === selectedBusinessId
    ));
}

// Confirmed closure changes status only. A partial close body must not wipe
// requirements, description, dates, or counties already on the record.
export function withConfirmedClosure(existing: Campaign, confirmed: Campaign): Campaign | null {
  if (confirmed.status !== "closed") return null;
  if (existing.campaign_id !== confirmed.campaign_id || existing.business_id !== confirmed.business_id) return null;
  return { ...existing, status: "closed" };
}

// Publication can succeed before the campaign appears in discovery.
export type PublicVisibility = "visible" | "absent" | "unknown";

export async function publishedCampaignVisibility(
  campaignId: number,
  signal?: AbortSignal,
): Promise<PublicVisibility> {
  try {
    const campaigns = await listOpenCampaigns(true, signal);
    return campaigns.some((campaign) => campaign.campaign_id === campaignId)
      ? "visible"
      : "absent";
  } catch (error) {
    if (signal?.aborted || (error instanceof Error && error.name === "AbortError")) throw error;
    return "unknown";
  }
}

const unconfirmedClose = "The campaign was not confirmed as closed.";

// A failed or incomplete response can hide a close the server already saved.
function uncertainCloseResponse(error: unknown) {
  if (error instanceof Error && error.name === "AbortError") return false;
  if (!(error instanceof CampaignApiError)) return true;
  return error.status === 0 || error.status === 408 || error.status === 409 || error.status >= 500
    || (error.status >= 200 && error.status < 300);
}

export function canApplyClosedCampaign(
  recovered: Campaign,
  source: { campaign_id: number; business_id: number },
  businessIds: readonly number[],
  sessionStillCurrent: boolean,
) {
  return sessionStillCurrent
    && recovered.campaign_id === source.campaign_id
    && recovered.business_id === source.business_id
    && recovered.status === "closed"
    && businessIds.includes(recovered.business_id);
}

export async function closeCampaign(campaignId: number, token: string, signal?: AbortSignal) {
  if (!Number.isInteger(campaignId) || campaignId < 1) {
    throw new CampaignApiError(404, "This campaign could not be found.");
  }

  let closed: Campaign | undefined;
  let failure: unknown;
  try {
    const body = await request<unknown>(`/api/v1/campaigns/${campaignId}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "closed" }),
      token,
      signal,
    });
    const campaign = parseCampaign(body);
    if (campaign?.campaign_id === campaignId && campaign.status === "closed") closed = campaign;
    else {
      failure = new CampaignApiError(
        200,
        unconfirmedClose,
        campaign?.campaign_id === campaignId ? campaign : undefined,
      );
    }
  } catch (error) {
    failure = error;
  } finally {
    invalidateOpenCampaigns();
  }

  if (closed) return closed;
  if (!failure || !uncertainCloseResponse(failure)) throw failure;

  // Check the saved status with one authenticated GET before reporting an uncertain close.
  let current: Campaign;
  try {
    current = await readCampaign(campaignId, token, signal);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw failure;
  }
  if (current.status !== "closed") {
    throw new CampaignApiError(200, unconfirmedClose, current);
  }
  // Discovery may have refreshed while the close was being confirmed.
  invalidateOpenCampaigns();
  return current;
}

// Create sends no status. A follow-up update sets draft or open when the
// created campaign comes back with a different status. Requirements stay on
// the create body, and on later drafts, until the campaign is open.
export async function submitCampaign(options: {
  input: CampaignInput;
  target: "draft" | "open";
  token: string | null;
  businessId: number | null;
  campaignId: number | null;
  status: CampaignStatus | null;
  signal?: AbortSignal;
}) {
  const { input, target, token, businessId, campaignId, status, signal } = options;

  if (!token || businessId == null) {
    throw new CampaignApiError(401, "Sign in with a business account before saving a campaign.");
  }

  if (campaignId == null) {
    const created = await createCampaign(input, businessId, token, signal);
    if (created.status === target || created.status === "closed") return created;
    try {
      return await updateCampaign(created.campaign_id, { status: target }, token, signal);
    } catch (error) {
      if (error instanceof CampaignApiError) {
        throw new CampaignApiError(error.status, error.message, created);
      }
      throw error;
    }
  }

  if (status == null || status === "closed") {
    throw new CampaignApiError(409, refreshBeforeEditing);
  }

  return saveExistingCampaign({
    campaignId,
    input,
    status,
    publish: target === "open",
    token,
    signal,
  });
}
