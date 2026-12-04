/// <reference types="vite/client" />

import { legalAgreementVersion } from "../components/LegalConsent";
import type { SignupSocialLink } from "../utils/socialLinks";

export type AccountRole = "business" | "creator" | "admin";

type SessionFields = {
  accessToken: string;
  refreshToken?: string;
  userId: string;
  email: string;
  businessId: number | null;
  businessIds: number[] | null;
};

export type Session = SessionFields & (
  | { role: AccountRole; needsOnboarding: false }
  | { role: null; needsOnboarding: true }
);

// signed-in: signup returned a token and /auth/me confirmed the account.
// created: the account exists, but no session could be opened from the response.
type SignupResult =
  | { status: "signed-in"; session: Session }
  | { status: "created" };

export class AuthError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

function apiUrl() {
  const url = import.meta.env.VITE_API_URL?.replace(/\/$/, "");
  if (!url) throw new AuthError(0, "Missing VITE_API_URL in .env.local");
  return url;
}

function postAuth(endpoint: "login" | "signup", body: object) {
  return fetch(`${apiUrl()}/auth/${endpoint}`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function cleanDetail(message: string) {
  return message.replace(/^Value error,\s*/i, "").trim();
}

function errorMessage(status: number, body: unknown) {
  if (body && typeof body === "object" && "detail" in body) {
    const detail = body.detail;
    if (typeof detail === "string" && detail.trim()) return cleanDetail(detail);
    if (Array.isArray(detail)) {
      const messages = detail.flatMap((item) => {
        if (!item || typeof item !== "object" || typeof item.msg !== "string") return [];
        const message = cleanDetail(item.msg);
        return message ? [message] : [];
      });
      if (messages.length > 0) return messages.join(" ");
    }
  }
  return `API request failed: ${status}`;
}

async function readBody(response: Response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new AuthError(response.status, `API request failed: ${response.status}`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

export function roleOf(value: unknown): AccountRole | null {
  return value === "business" || value === "creator" || value === "admin" ? value : null;
}

function integerId(value: unknown) {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function accountRecord(body: unknown) {
  if (!isRecord(body)) return null;
  if ("role" in body || "business_id" in body || "business_ids" in body || "id" in body) return body;
  return isRecord(body.user) ? body.user : body;
}

export type AccountProfile = {
  id: string;
  email: string;
  role: AccountRole | null;
  needsOnboarding: boolean;
  businessId: number | null;
  businessIds: number[] | null;
  creatorId: number | null;
  displayName: string | null;
};

export type VerifiedSession = { session: Session; account: AccountProfile };

export function parseAccount(body: unknown): AccountProfile {
  const account = accountRecord(body);
  if (!account) {
    throw new AuthError(200, "The account response did not include this user.");
  }

  const id = typeof account.id === "string" ? account.id : "";
  const email = typeof account.email === "string" ? account.email : "";
  const role = roleOf(account.role);
  const hasOnboardingFlag = "needs_onboarding" in account;
  if (hasOnboardingFlag && typeof account.needs_onboarding !== "boolean") {
    throw new AuthError(200, "The account response did not include an id and role.");
  }
  // A missing flag means an older payload: a role is complete, and no role stays incomplete.
  const needsOnboarding = hasOnboardingFlag ? account.needs_onboarding === true : role === null;
  if (!id || needsOnboarding !== (role === null)) {
    throw new AuthError(200, "The account response did not include an id and role.");
  }

  if ("business_id" in account && account.business_id != null && integerId(account.business_id) == null) {
    throw new AuthError(200, "The account response included an invalid business id.");
  }
  const businessId = integerId(account.business_id);

  let businessIds: number[] | null = null;
  if ("business_ids" in account && account.business_ids != null) {
    if (!Array.isArray(account.business_ids)) {
      throw new AuthError(200, "The account response included an invalid business list.");
    }
    businessIds = account.business_ids.map((item) => {
      const idValue = integerId(item);
      if (idValue == null) {
        throw new AuthError(200, "The account response included an invalid business id.");
      }
      return idValue;
    });
  }

  let creatorId: number | null = null;
  if ("creator_id" in account && account.creator_id != null) {
    creatorId = integerId(account.creator_id);
  }
  const displayName = typeof account.display_name === "string" && account.display_name.trim()
    ? account.display_name.trim()
    : null;

  return { id, email, role, needsOnboarding, businessId, businessIds, creatorId, displayName };
}

export function sessionForAccount(
  account: AccountProfile,
  tokens: { accessToken: string; refreshToken?: string; fallbackEmail?: string },
): Session {
  if (account.needsOnboarding !== (account.role === null)) {
    throw new AuthError(200, "The account response did not include an id and role.");
  }
  const refreshToken = tokens.refreshToken || undefined;
  const shared = {
    accessToken: tokens.accessToken,
    userId: account.id,
    email: account.email || tokens.fallbackEmail || "",
    ...(refreshToken ? { refreshToken } : {}),
  };
  if (account.role) {
    return {
      ...shared,
      role: account.role,
      needsOnboarding: false,
      businessId: account.businessId,
      businessIds: account.businessIds,
    };
  }
  return {
    ...shared,
    role: null,
    needsOnboarding: true,
    businessId: null,
    businessIds: [],
  };
}

// Ids the account is allowed to use. Nothing is added that /auth/me did not return.
export function verifiedBusinessIds(account: {
  businessId: number | null;
  businessIds: number[] | null;
}) {
  const ids: number[] = [];
  const seen = new Set<number>();
  const add = (id: number | null) => {
    if (id == null || seen.has(id)) return;
    seen.add(id);
    ids.push(id);
  };

  if (account.businessIds) {
    for (const id of account.businessIds) add(id);
  }
  add(account.businessId);
  return ids;
}

export async function fetchAccount(token: string, signal?: AbortSignal) {
  const response = await fetch(`${apiUrl()}/auth/me`, {
    headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal,
  });
  const body = await readBody(response);
  if (!response.ok) throw new AuthError(response.status, errorMessage(response.status, body));
  return parseAccount(body);
}

function authPayload(body: unknown) {
  const record = isRecord(body) ? body : null;
  const accessToken = record && typeof record.access_token === "string" ? record.access_token : "";
  const refreshToken = record && typeof record.refresh_token === "string" ? record.refresh_token : "";
  const user = record && isRecord(record.user) ? record.user : null;
  const userId = user && typeof user.id === "string" ? user.id : "";
  const email = user && typeof user.email === "string" ? user.email : "";
  return { accessToken, refreshToken, userId, email };
}

export async function sessionFromTokens(input: {
  accessToken: string;
  refreshToken: string;
  fallbackEmail: string;
  expectedUserId: string;
}): Promise<VerifiedSession> {
  const account = await fetchAccount(input.accessToken);
  if (input.expectedUserId && account.id !== input.expectedUserId) {
    throw new AuthError(200, "The account response did not match the signed-in user.");
  }

  return {
    session: sessionForAccount(account, {
      accessToken: input.accessToken,
      refreshToken: input.refreshToken,
      fallbackEmail: input.fallbackEmail,
    }),
    account,
  };
}

export async function login(email: string, password: string): Promise<VerifiedSession> {
  const response = await postAuth("login", { email, password });
  const body = await readBody(response);
  if (!response.ok) throw new AuthError(response.status, errorMessage(response.status, body));

  const parsed = authPayload(body);
  if (!parsed.accessToken || !parsed.userId) {
    throw new AuthError(response.status, "The login response did not include an access token and account.");
  }

  return sessionFromTokens({
    accessToken: parsed.accessToken,
    refreshToken: parsed.refreshToken,
    fallbackEmail: parsed.email || email,
    expectedUserId: parsed.userId,
  });
}

function positiveCountyId(value: number | null | undefined) {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}

export type OnboardingInput = {
  role: "business" | "creator";
  name: string;
  countyId?: number | null;
  agreed: boolean;
  socialLinks?: SignupSocialLink[];
};

export function onboardingRequestBody(input: OnboardingInput) {
  const county = positiveCountyId(input.countyId);
  const consent = {
    accept_terms: input.agreed === true,
    accept_privacy: input.agreed === true,
    legal_version: legalAgreementVersion,
  };
  if (input.role === "business") {
    return {
      role: input.role,
      business_name: input.name,
      ...(county ? { county_id: county } : {}),
      ...consent,
    };
  }
  return {
    role: input.role,
    display_name: input.name,
    ...(county ? { county_id: county } : {}),
    social_links: input.socialLinks ?? [],
    ...consent,
  };
}

export async function completeOnboarding(token: string, input: OnboardingInput) {
  const response = await fetch(`${apiUrl()}/auth/complete-onboarding`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
    body: JSON.stringify(onboardingRequestBody(input)),
  });
  const body = await readBody(response);
  if (!response.ok) throw new AuthError(response.status, errorMessage(response.status, body));
  return parseAccount(body);
}

type SignupInput = {
  email: string;
  password: string;
  name: string;
  countyId?: number | null;
  agreed: boolean;
} & (
  | { role: "business" }
  | { role: "creator"; socialLinks: SignupSocialLink[] }
);

type SignupBody = {
  email: string;
  password: string;
  role: "business" | "creator";
  business_name?: string;
  display_name?: string;
  county_id?: number;
  social_links?: SignupSocialLink[];
  accept_terms?: true;
  accept_privacy?: true;
  legal_version?: typeof legalAgreementVersion;
};

export function signupRequestBody(input: SignupInput): SignupBody {
  const body: SignupBody = {
    email: input.email,
    password: input.password,
    role: input.role,
  };

  if (input.role === "business") {
    body.business_name = input.name;
  } else {
    body.display_name = input.name;
    body.social_links = input.socialLinks;
  }

  const county = positiveCountyId(input.countyId);
  if (county) body.county_id = county;

  if (input.agreed) {
    body.accept_terms = true;
    body.accept_privacy = true;
    body.legal_version = legalAgreementVersion;
  }

  return body;
}

export async function signup(input: SignupInput): Promise<SignupResult> {
  const response = await postAuth("signup", signupRequestBody(input));

  // A successful response can mean the account exists even if we cannot open a session.
  let body: unknown;
  try {
    body = await readBody(response);
  } catch (error) {
    if (response.ok) return { status: "created" };
    throw error;
  }
  if (!response.ok) throw new AuthError(response.status, errorMessage(response.status, body));

  const parsed = authPayload(body);
  if (!parsed.accessToken) return { status: "created" };

  try {
    const { session } = await sessionFromTokens({
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken,
      fallbackEmail: parsed.email || input.email,
      expectedUserId: parsed.userId,
    });
    return { status: "signed-in", session };
  } catch {
    return { status: "created" };
  }
}
