import { useState } from "react";
import { AppButton, AppNotice } from "../../components";
import { googleOAuthAvailable, startGoogleSignIn, type GoogleEntry } from "./googleAuth";
import type { SignupRole } from "./RoleSelectModal";

export function GoogleSignInButton({
  returnTo,
  role = null,
  isDisabled = false,
  onComingSoon,
}: {
  returnTo: GoogleEntry;
  role?: SignupRole | null;
  isDisabled?: boolean;
  // Signup keeps the existing placeholder until Google sign-in is turned on.
  onComingSoon?: () => void;
}) {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");

  if (!googleOAuthAvailable && !onComingSoon) return null;

  async function onPress() {
    if (!googleOAuthAvailable) {
      onComingSoon?.();
      return;
    }
    setStarting(true);
    setError("");
    try {
      await startGoogleSignIn(returnTo, role);
    } catch {
      setError("We couldn't start Google sign-in. Please try again or use email and password.");
    } finally {
      setStarting(false);
    }
  }

  return (
    <>
      <div className="mt-4 flex items-center gap-3 text-xs text-[var(--cg-muted)]">
        <span className="h-px flex-1 bg-[var(--cg-border)]" />
        or
        <span className="h-px flex-1 bg-[var(--cg-border)]" />
      </div>
      <AppButton
        type="button"
        variant="secondary"
        className="mt-4 h-auto min-h-10 w-full gap-2 whitespace-normal border border-[var(--cg-border)] bg-white text-[var(--cg-primary-dark)]"
        isDisabled={isDisabled || starting}
        onPress={onPress}
      >
        <img src="/icons/social/google.svg" alt="" width={18} height={18} className="h-4 w-4 shrink-0" />
        {starting ? "Connecting to Google..." : "Continue with Google"}
        {!googleOAuthAvailable && (
          <span className="rounded-full bg-[var(--cg-background)] px-2 py-0.5 text-xs font-semibold text-[var(--cg-primary-dark)]">
            Coming soon
          </span>
        )}
      </AppButton>
      {error && (
        <div className="mt-4">
          <AppNotice tone="error" message={error} onClose={() => setError("")} />
        </div>
      )}
    </>
  );
}
