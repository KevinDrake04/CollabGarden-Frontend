import type { SupabaseClient } from "@supabase/supabase-js";
import { sessionFromTokens } from "../../api/auth";
import type { SignupRole } from "./RoleSelectModal";

const callbackPath = "/auth/callback";
const attemptKey = "collabgarden.google-sign-in";
const sdkStorageKey = "collabgarden.google-oauth";
const verifierKey = `${sdkStorageKey}-code-verifier`;
const expiredMessage = "This Google sign-in link is incomplete or expired. Start again from login or signup.";

export type GoogleEntry = "/login" | "/signup";

// A signup choice carried through the redirect. It is not an account role.
function formRole(value: unknown): SignupRole | null {
  return value === "business" || value === "creator" ? value : null;
}

function rememberAttempt(returnTo: GoogleEntry, role: SignupRole | null) {
  const value = role ? `${returnTo}?${new URLSearchParams({ role })}` : returnTo;
  sessionStorage.setItem(attemptKey, value);
}

function readAttempt(stored: string | null): { returnTo: GoogleEntry; role: SignupRole | null } | null {
  if (!stored) return null;
  const splitAt = stored.indexOf("?");
  const path = splitAt === -1 ? stored : stored.slice(0, splitAt);
  if (path !== "/login" && path !== "/signup") return null;
  if (path !== "/signup" || splitAt === -1) return { returnTo: path, role: null };
  const role = formRole(new URLSearchParams(stored.slice(splitAt + 1)).get("role"));
  return { returnTo: path, role };
}

function readGoogleConfig() {
  // Stay off on insecure pages, and unless the flag, origin, and publishable key are all present.
  if (import.meta.env.VITE_GOOGLE_OAUTH_ENABLED !== "true" || !globalThis.isSecureContext) return null;
  const url = import.meta.env.VITE_SUPABASE_URL?.trim();
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return null;
  try {
    const project = new URL(url);
    if (project.protocol !== "https:" || project.href !== `${project.origin}/`) return null;
    return { url: project.origin, key };
  } catch {
    return null;
  }
}

const googleConfig = readGoogleConfig();
export const googleOAuthAvailable = googleConfig !== null;

let client: Promise<SupabaseClient> | undefined;

function googleClient() {
  if (!googleConfig) throw new Error("Google sign-in is unavailable right now.");
  const { url, key } = googleConfig;
  client ??= import("@supabase/supabase-js").then(({ createClient }) => createClient(url, key, {
    auth: {
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: sdkStorageKey,
      // The SDK needs storage across the redirect. Only persist the PKCE verifier here.
      storage: {
        getItem: (name) => name === verifierKey ? sessionStorage.getItem(name) : null,
        setItem: (name, value) => {
          if (name === verifierKey) sessionStorage.setItem(name, value);
        },
        removeItem: (name) => {
          if (name === verifierKey) sessionStorage.removeItem(name);
        },
      },
    },
  }));
  return client;
}

export async function startGoogleSignIn(returnTo: GoogleEntry, role?: SignupRole | null) {
  const supabase = await googleClient();
  const selected = returnTo === "/signup" ? formRole(role) : null;
  rememberAttempt(returnTo, selected);
  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: new URL(callbackPath, window.location.origin).href },
    });
    if (error) throw error;
  } catch {
    sessionStorage.removeItem(attemptKey);
    sessionStorage.removeItem(verifierKey);
    throw new Error("We couldn't start Google sign-in.");
  }
}

async function exchangeGoogleCode(callbackUrl: URL, entry: GoogleEntry | null) {
  try {
    if (!googleOAuthAvailable) throw new Error("Google sign-in is unavailable right now.");
    const query = callbackUrl.searchParams;
    // A provider failure can arrive in the query string or the hash.
    const fragment = new URLSearchParams(callbackUrl.hash.slice(1));
    const error = query.get("error") ?? fragment.get("error");
    const errorCode = query.get("error_code") ?? fragment.get("error_code");
    if (error === "access_denied" || errorCode === "access_denied") {
      throw new Error("Google sign-in was cancelled.");
    }
    if (error || errorCode || query.has("error_description") || fragment.has("error_description")) {
      throw new Error("Google sign-in failed. Please try again.");
    }

    const code = query.get("code");
    if (!code || !entry) throw new Error(expiredMessage);

    // A thrown client error is treated as a failed exchange. An expired verifier has its own message.
    const result = await googleClient()
      .then((supabase) => supabase.auth.exchangeCodeForSession(code))
      .catch(() => null);
    if (result?.error?.code === "flow_state_expired") throw new Error(expiredMessage);
    if (!result?.data.session || result.error) {
      throw new Error("We couldn't complete Google sign-in. Please try again.");
    }
    return result.data.session;
  } finally {
    try {
      sessionStorage.removeItem(verifierKey);
    } catch {
      // The browser may block session storage.
    }
  }
}

async function verifyGoogleSession(callbackUrl: URL, entry: GoogleEntry | null) {
  const providerSession = await exchangeGoogleCode(callbackUrl, entry);
  try {
    if (!providerSession.user?.id) throw new Error();
    const verified = await sessionFromTokens({
      accessToken: providerSession.access_token,
      refreshToken: providerSession.refresh_token,
      expectedUserId: providerSession.user.id,
      fallbackEmail: providerSession.user.email ?? "",
    });
    if (!verified.session.email) throw new Error();
    return verified;
  } catch {
    throw new Error("We couldn't verify your CollabGarden account. Try again or use email and password.");
  }
}

export function consumeGoogleCallback() {
  const callbackUrl = new URL(window.location.href);
  // The code can be exchanged once. Remove it from the address bar before that exchange.
  window.history.replaceState(window.history.state, "", callbackPath);

  let entry: GoogleEntry | null = null;
  let role: SignupRole | null = null;
  try {
    const stored = sessionStorage.getItem(attemptKey);
    sessionStorage.removeItem(attemptKey);
    const attempt = readAttempt(stored);
    if (attempt) {
      entry = attempt.returnTo;
      role = attempt.role;
    }
  } catch {
    // Missing attempt context is handled like an expired sign-in link.
  }

  return { returnTo: entry ?? "/login", role, session: verifyGoogleSession(callbackUrl, entry) };
}
