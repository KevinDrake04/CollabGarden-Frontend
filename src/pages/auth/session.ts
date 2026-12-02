import { useEffect, useState, useSyncExternalStore } from "react";
import { useLocation, useNavigate } from "react-router";
import { AuthError, fetchAccount, roleOf, type AccountProfile, type AccountRole, type Session, type VerifiedSession } from "../../api/auth";

const storageKey = "collabgarden.session";
const expiredKey = "collabgarden.session-expired";
const sessionEvent = "collabgarden-session";
let verified: VerifiedSession | null = null;

export type { AccountRole, Session };

function storedBusinessId(value: Partial<Session>) {
  return typeof value.businessId === "number" && Number.isInteger(value.businessId)
    ? value.businessId
    : null;
}

function storedBusinessIds(value: Partial<Session>) {
  if (!Object.prototype.hasOwnProperty.call(value, "businessIds") || value.businessIds == null) {
    return null;
  }
  if (!Array.isArray(value.businessIds)) return null;
  if (!value.businessIds.every((id) => typeof id === "number" && Number.isInteger(id))) return null;
  return value.businessIds;
}

function notify() {
  window.dispatchEvent(new Event(sessionEvent));
}

export function readSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session>;
    const role = roleOf(parsed.role);
    if (!parsed.accessToken || !parsed.userId || !parsed.email || !role) return null;
    const session: Session = {
      accessToken: parsed.accessToken,
      userId: parsed.userId,
      email: parsed.email,
      role,
      businessId: storedBusinessId(parsed),
      businessIds: storedBusinessIds(parsed),
    };
    if (typeof parsed.refreshToken === "string" && parsed.refreshToken) {
      session.refreshToken = parsed.refreshToken;
    }
    return session;
  } catch {
    return null;
  }
}

export function writeSession(session: Session, account?: AccountProfile) {
  if (account) verified = { session, account };
  else if (verified && !sameSessionIdentity(verified.session, session)) verified = null;
  sessionStorage.setItem(storageKey, JSON.stringify(session));
  sessionStorage.removeItem(expiredKey);
  notify();
}

export function clearSession() {
  verified = null;
  sessionStorage.removeItem(storageKey);
  sessionStorage.removeItem(expiredKey);
  notify();
}

// A rejected token is removed and remembered so login can explain it.
export function expireSession(session?: Session) {
  if (session && !isCurrentSession(session)) return;
  verified = null;
  sessionStorage.removeItem(storageKey);
  sessionStorage.setItem(expiredKey, "1");
  notify();
}

export function sameSessionIdentity(left: Session | null, right: Session | null) {
  return left?.userId === right?.userId && left?.accessToken === right?.accessToken && left?.role === right?.role;
}

export function isCurrentSession(session: Session) {
  return sameSessionIdentity(session, readSession());
}

// Navigation or an account switch can make a late save or visibility response irrelevant.
export function editorRequestCurrent(
  signal: AbortSignal,
  session: Session,
  requestCampaignId: number | null,
  routeCampaignId: number | null,
) {
  return !signal.aborted
    && requestCampaignId === routeCampaignId
    && isCurrentSession(session);
}

export function readSessionExpired() {
  return sessionStorage.getItem(expiredKey) === "1";
}

export function takeSessionExpired() {
  const expired = readSessionExpired();
  if (expired) sessionStorage.removeItem(expiredKey);
  return expired;
}

export function watchSession(onChange: () => void) {
  window.addEventListener(sessionEvent, onChange);
  return () => window.removeEventListener(sessionEvent, onChange);
}

export function dashboardPath(role: AccountRole) {
  if (role === "business") return "/dashboard/business";
  if (role === "creator") return "/dashboard/creator";
  return "/dashboard/admin";
}

function allowedPath(pathname: string, role: AccountRole) {
  if (
    pathname === "/"
    || pathname === "/discover"
    || pathname === "/campaigns"
    || pathname === "/signup"
    || pathname === "/terms"
    || pathname === "/privacy"
    || pathname === "/contact"
  ) {
    return true;
  }
  if (/^\/businesses\/\d+$/.test(pathname) || /^\/creators\/\d+$/.test(pathname)) return true;
  if (role === "business") {
    return pathname === "/dashboard/business"
      || pathname === "/dashboard/business/campaigns"
      || pathname === "/dashboard/business/review"
      || pathname === "/dashboard/business/account"
      || pathname === "/campaigns/new"
      || /^\/campaigns\/\d+\/edit$/.test(pathname);
  }
  if (role === "creator") {
    return pathname === "/dashboard/creator"
      || pathname === "/dashboard/creator/opportunities"
      || pathname === "/dashboard/creator/deliverables"
      || pathname === "/dashboard/creator/account";
  }
  return pathname === "/dashboard/admin"
    || pathname === "/dashboard/admin/approvals"
    || pathname === "/dashboard/admin/accounts"
    || pathname === "/dashboard/admin/founding-members"
    || pathname === "/dashboard/admin/campaigns"
    || pathname === "/dashboard/admin/messages";
}

function safeReturnPath(value: unknown) {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048) return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\") || value.includes("://")) return null;
  if (/[\u0000-\u001F\u007F]/.test(value)) return null;
  let url: URL;
  try {
    url = new URL(value, "http://collabgarden.local");
  } catch {
    return null;
  }
  if (url.origin !== "http://collabgarden.local" || url.username || url.password) return null;
  if (!url.pathname.startsWith("/") || url.pathname.includes("//")) return null;
  return url;
}

// Only return to a same-site route this role is allowed to open.
export function pathAfterLogin(from: unknown, role: AccountRole) {
  const fallback = dashboardPath(role);
  const target = safeReturnPath(from);
  if (!target || !allowedPath(target.pathname, role)) return fallback;
  return `${target.pathname}${target.search}${target.hash}`;
}

// Send an expired workspace session to login and remember this page.
export function useExpiredSessionRedirect() {
  const navigate = useNavigate();
  const location = useLocation();
  const from = `${location.pathname}${location.search}${location.hash}`;

  useEffect(() => {
    const leave = () => {
      if (readSession() || !readSessionExpired()) return;
      navigate("/login", { replace: true, state: { expired: true, from } });
    };
    leave();
    return watchSession(leave);
  }, [navigate, from]);
}

export function useLiveSession() {
  const { pathname } = useLocation();
  const [session, setSession] = useState<Session | null>(() => readSession());

  useEffect(() => {
    function syncSession() {
      const next = readSession();
      setSession((current) => current && next && sameSession(current, next) ? current : next);
    }
    syncSession();
    return watchSession(syncSession);
  }, [pathname]);

  return session;
}

export function readVerifiedAccount(session: Session | null) {
  return verified && sameSessionIdentity(verified.session, session) ? verified.account : null;
}

export function useVerifiedAccount(session: Session | null) {
  return useSyncExternalStore(watchSession, () => readVerifiedAccount(session));
}

function sameSession(left: Session, right: Session) {
  return left.accessToken === right.accessToken
    && left.refreshToken === right.refreshToken
    && left.userId === right.userId
    && left.email === right.email
    && left.role === right.role
    && left.businessId === right.businessId
    && JSON.stringify(left.businessIds) === JSON.stringify(right.businessIds);
}

// Reload role and business membership from /auth/me.
// A 401 clears the session and marks it expired. Other failures leave it in place.
export async function verifySession(signal?: AbortSignal) {
  const current = readSession();
  if (!current) return null;

  try {
    const account = await fetchAccount(current.accessToken, signal);
    const stored = readSession();
    if (signal?.aborted || !stored || !sameSessionIdentity(current, stored)) return null;
    if (account.id !== current.userId) {
      throw new AuthError(200, "The account response did not match the signed-in user.");
    }
    const next: Session = {
      accessToken: current.accessToken,
      userId: account.id,
      email: account.email || stored.email,
      role: account.role,
      businessId: account.businessId,
      businessIds: account.businessIds,
    };
    if (stored.refreshToken) next.refreshToken = stored.refreshToken;
    if (!sameSession(stored, next)) writeSession(next, account);
    else if (!verified || !sameSessionIdentity(verified.session, next) || JSON.stringify(verified.account) !== JSON.stringify(account)) {
      verified = { session: next, account };
      notify();
    }
    return { session: next, account };
  } catch (error) {
    if (signal?.aborted) throw error;
    if (!isCurrentSession(current)) return null;
    if (error instanceof AuthError && error.status === 401) {
      expireSession(current);
      return null;
    }
    throw error;
  }
}

export async function refreshSession(signal?: AbortSignal): Promise<Session | null> {
  return (await verifySession(signal))?.session ?? null;
}
