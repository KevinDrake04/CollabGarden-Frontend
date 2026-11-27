import { useState } from "react";
import { AppButton, AppNotice } from "../../components";
import { googleOAuthAvailable, startGoogleSignIn, type GoogleEntry } from "./googleAuth";

export function GoogleSignInButton({
  returnTo,
  isDisabled = false,
}: {
  returnTo: GoogleEntry;
  isDisabled?: boolean;
}) {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");

  if (!googleOAuthAvailable) return null;

  async function onPress() {
    setStarting(true);
    setError("");
    try {
      await startGoogleSignIn(returnTo);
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
        className="mt-4 w-full gap-2 border border-[var(--cg-border)] bg-white text-[var(--cg-primary-dark)]"
        isDisabled={isDisabled || starting}
        onPress={onPress}
      >
        <img src="/icons/social/google.svg" alt="" width={18} height={18} className="h-4 w-4 shrink-0" />
        {starting ? "Connecting to Google..." : "Continue with Google"}
      </AppButton>
      {error && (
        <div className="mt-4">
          <AppNotice tone="error" message={error} onClose={() => setError("")} />
        </div>
      )}
    </>
  );
}
