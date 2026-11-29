/// <reference types="vite/client" />

// Campaign contract from the CollabGarden OpenAPI spec.
// POST /api/v1/campaigns requires a bearer token. The body needs business_id,
// name, and deliverable_requirements (at least one). Status is not part of create.
// Each requirement is { deliverable_type: post | story | reel, quantity }, and
// quantity must be an integer greater than zero.
// PATCH /api/v1/campaigns/{campaign_id} can set status to draft, open, or closed.
// Publishing means status "open". There is no "published" status.
// Deliverable requirements are omitted from updates once a campaign is open.
// GET /api/v1/campaigns/{campaign_id} reads one campaign. Callers must still
// reject a campaign whose business_id is outside the signed-in account's
// business ids. A draft missing from that read is taken from the authenticated
// list when the same id is present. Updating an existing id uses PATCH only.
// GET /api/v1/campaigns accepts an optional status and an optional bearer token.
// There is no business_id filter. Callers must keep only campaigns for a business
// the signed-in account is allowed to view.
// GET /api/v1/campaigns?status=open is the public discovery list.
// This is separate from the creator deliverable submission API.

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
  deliverable_requirements: DeliverableRequirement[];
};

export type ApplicationStatus = "pending" | "accepted" | "rejected" | "withdrawn";

export type CampaignCreator = {
  creator_id: number;
  display_name: string;
  photo_url?: string | null;
};

export type CampaignApplication = {
  application_id: number;
  campaign_id: number;
  creator_id: number;
  status: ApplicationStatus;
  message?: string | null;
  creator?: CampaignCreator | null;
  campaign?: { campaign_id?: number | null; name?: string | null; status?: CampaignStatus | null } | null;
};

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

function errorMessage(status: number, body: unknown) {
  if (!body || typeof body !== "object" || !("detail" in body)) {
    return `API request failed: ${status}`;
  }

  const detail = body.detail;
  if (typeof detail === "string" && detail.trim()) return detail;

  if (Array.isArray(detail)) {
    const messages = detail.flatMap((item) => {
      if (!item || typeof item !== "object" || !("msg" in item)) return [];
      if (typeof item.msg !== "string" || !item.msg.trim()) return [];
      return [item.msg];
    });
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
    throw new CampaignApiError(response.status, errorMessage(response.status, body));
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
const OPEN_CAMPAIGNS_CACHE_MS = 60_000;

function invalidateOpenCampaigns() {
  openCampaignsCache = null;
  openCampaignsRequest = null;
}

export function listOpenCampaigns(force = false) {
  if (!force && openCampaignsCache && Date.now() - openCampaignsCache.savedAt < OPEN_CAMPAIGNS_CACHE_MS) {
    return Promise.resolve(openCampaignsCache.campaigns);
  }
  if (openCampaignsRequest) return openCampaignsRequest;

  const pending = listCampaigns({ status: "open", cache: "no-store" })
    .then((campaigns) => {
      const open = campaigns.filter((campaign) => campaign.status === "open");
      if (openCampaignsRequest === pending) openCampaignsCache = { campaigns: open, savedAt: Date.now() };
      return open;
    })
    .finally(() => {
      if (openCampaignsRequest === pending) openCampaignsRequest = null;
    });
  openCampaignsRequest = pending;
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

async function requestApplications(path: string, token: string, signal?: AbortSignal) {
  const items = await requestList<unknown>(path, token, signal);
  if (!items.every(isCampaignApplication)) {
    throw new CampaignApiError(200, "Couldn't read the application list. Please try again.");
  }
  return items;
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
  return application;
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
  return updated;
}

export function listCampaignCreators(campaignId: number, token: string, signal?: AbortSignal) {
  return requestList<CampaignCreator>(`/api/v1/campaigns/${campaignId}/creators`, token, signal);
}

export async function readCampaign(campaignId: number, token: string, signal?: AbortSignal) {
  const body = await request<unknown>(`/api/v1/campaigns/${campaignId}`, { token, signal });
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
    const listed = await listCampaigns({ token, signal });
    const match = listed.find((campaign) => campaign.campaign_id === campaignId);
    if (!match) throw error;
    return match;
  }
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

// Fields and status for a campaign that already exists. This never calls POST.
export async function saveExistingCampaign(options: {
  campaignId: number;
  input: CampaignInput;
  target: "draft" | "open";
  token: string;
  includeRequirements: boolean;
  signal?: AbortSignal;
}) {
  const { campaignId, input, target, token, includeRequirements, signal } = options;
  if (!Number.isInteger(campaignId) || campaignId < 1) {
    throw new CampaignApiError(404, "This draft could not be found.");
  }
  const fields: Partial<CampaignInput> = {
    name: input.name,
    description: input.description,
    offer_type: input.offer_type,
    starts_on: input.starts_on,
    ends_on: input.ends_on,
    county_ids: input.county_ids,
  };
  if (includeRequirements) fields.deliverable_requirements = input.deliverable_requirements;

  if (includeRequirements && target === "open") {
    const saved = await updateCampaign(campaignId, fields, token, signal);
    if (saved.status === "open") return saved;
    try {
      return await updateCampaign(campaignId, { status: "open" }, token, signal);
    } catch (error) {
      if (error instanceof CampaignApiError) {
        throw new CampaignApiError(error.status, error.message, saved);
      }
      throw error;
    }
  }

  return updateCampaign(campaignId, { ...fields, status: target }, token, signal);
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
  includeRequirements: boolean;
  signal?: AbortSignal;
}) {
  const { input, target, token, businessId, campaignId, includeRequirements, signal } = options;

  if (!token || businessId == null) {
    throw new CampaignApiError(401, "Sign in with a business account before saving a campaign.");
  }

  if (campaignId == null) {
    const created = await createCampaign(input, businessId, token, signal);
    if (created.status === target) return created;
    try {
      return await updateCampaign(created.campaign_id, { status: target }, token, signal);
    } catch (error) {
      if (error instanceof CampaignApiError) {
        throw new CampaignApiError(error.status, error.message, created);
      }
      throw error;
    }
  }

  return saveExistingCampaign({
    campaignId,
    input,
    target,
    token,
    includeRequirements,
    signal,
  });
}
