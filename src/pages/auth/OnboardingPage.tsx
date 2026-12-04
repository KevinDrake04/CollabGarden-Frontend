import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { legalConsentRequiredMessage } from "../../components";
import {
  AuthError,
  completeOnboarding,
  fetchAccount,
  sessionForAccount,
  type AccountProfile,
} from "../../api/auth";
import { AuthFrame } from "./AuthFrame";
import { GoogleOnboarding } from "./GoogleOnboarding";
import type { GoogleEntry } from "./googleAuth";
import type { CompletedProfile } from "./ProfileCompletionForm";
import { parseSignupRole, type SignupRole } from "./RoleSelectModal";
import {
  dashboardPath,
  expireSession,
  isCurrentSession,
  readSession,
  useLiveSession,
  verifySession,
  writeSession,
  type Session,
} from "./session";

function readReturnTo(state: unknown): GoogleEntry {
  if (!state || typeof state !== "object" || !("returnTo" in state)) return "/login";
  return state.returnTo === "/signup" ? "/signup" : "/login";
}

function readSelectedRole(state: unknown): SignupRole | null {
  if (!state || typeof state !== "object" || !("selectedRole" in state)) return null;
  const selectedRole = state.selectedRole;
  return parseSignupRole(typeof selectedRole === "string" ? selectedRole : null);
}

function submissionError(error: unknown) {
  if (error instanceof AuthError) {
    if (error.status === 401) return "Your session expired. Log in to continue.";
    const text = error.message.trim();
    if (text === "Unknown county_id") return "Choose a county from the list, or leave county blank.";
    if (text === "Input should be True" || text.includes("Terms of Use and Privacy Policy")) {
      return legalConsentRequiredMessage;
    }
    if (text.includes("Creators need at least one")) {
      return "Add an Instagram, TikTok, YouTube, or Facebook link to continue.";
    }
    if (text === "social_links are only allowed for creators") return "Business profiles don't include social links.";
    if (text) return text;
  }
  if (error instanceof Error && error.message) return error.message;
  return "We couldn't submit your profile. Please try again.";
}

// Keep a finished login, a logout, or a different login ahead of a late response.
function storedAccount(current: Session, account: AccountProfile) {
  if (!isCurrentSession(current)) {
    const latest = readSession();
    if (
      latest
      && latest.userId === current.userId
      && latest.accessToken === current.accessToken
      && !latest.needsOnboarding
    ) {
      return latest;
    }
    if (latest) throw new Error("Your session changed. Submit your profile again.");
    return null;
  }
  if (account.id !== current.userId) {
    throw new AuthError(200, "The account response did not match the signed-in user.");
  }
  const next = sessionForAccount(account, {
    accessToken: current.accessToken,
    refreshToken: current.refreshToken,
    fallbackEmail: current.email,
  });
  writeSession(next, account);
  return next;
}

function openDashboard(next: Session, navigate: ReturnType<typeof useNavigate>) {
  if (next.needsOnboarding) {
    throw new AuthError(200, "The account response did not include an id and role.");
  }
  navigate(dashboardPath(next.role), { replace: true });
}

// Reuse the in-flight request for this access token so a remount cannot submit twice.
let onboardingFlight: { token: string; promise: Promise<void> } | null = null;

async function finishOnboarding(
  role: SignupRole,
  profile: CompletedProfile,
  navigate: ReturnType<typeof useNavigate>,
) {
  const current = readSession();
  if (!current) throw new Error("Your session expired. Log in to continue.");
  if (onboardingFlight?.token === current.accessToken) return onboardingFlight.promise;
  const promise = runOnboarding(current, role, profile, navigate).finally(() => {
    if (onboardingFlight?.promise === promise) onboardingFlight = null;
  });
  onboardingFlight = { token: current.accessToken, promise };
  return promise;
}

async function runOnboarding(
  current: Session,
  role: SignupRole,
  profile: CompletedProfile,
  navigate: ReturnType<typeof useNavigate>,
) {
  try {
    const account = await completeOnboarding(current.accessToken, {
      role,
      name: profile.name,
      countyId: profile.countyId,
      agreed: profile.agreed,
      ...(role === "creator" ? { socialLinks: profile.socialLinks } : {}),
    });
    const next = storedAccount(current, account);
    if (!next) return;
    openDashboard(next, navigate);
  } catch (error) {
    if (error instanceof AuthError && error.status === 401) {
      expireSession(current);
      if (readSession()) throw new Error("Your session changed. Submit your profile again.");
      return;
    }
    if (error instanceof AuthError && error.status === 409) {
      try {
        const account = await fetchAccount(current.accessToken);
        const next = storedAccount(current, account);
        if (!next) return;
        if (next.needsOnboarding) {
          throw new AuthError(409, "Onboarding is already complete, but this account still needs a profile.");
        }
        openDashboard(next, navigate);
        return;
      } catch (followUp) {
        if (followUp instanceof AuthError && followUp.status === 401) {
          expireSession(current);
          if (readSession()) throw new Error("Your session changed. Submit your profile again.");
          return;
        }
        throw new Error(submissionError(followUp));
      }
    }
    throw new Error(submissionError(error));
  }
}

export default function OnboardingPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const session = useLiveSession();
  const userId = session?.userId;
  const accessToken = session?.accessToken;

  useEffect(() => {
    const controller = new AbortController();
    verifySession(controller.signal).catch(() => {});
    return () => controller.abort();
  }, [userId, accessToken]);

  if (!session?.needsOnboarding) return null;

  return (
    <AuthFrame>
      <GoogleOnboarding
        returnTo={readReturnTo(location.state)}
        initialRole={readSelectedRole(location.state)}
        email={session.email}
        submitProfile={(role, profile) => finishOnboarding(role, profile, navigate)}
      />
    </AuthFrame>
  );
}
