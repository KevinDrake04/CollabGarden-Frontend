import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { AppNotice } from "../../components";
import { AuthFrame, AuthReturnLink, authCardClass, authHeadingClass } from "./AuthFrame";
import { consumeGoogleCallback, type GoogleEntry } from "./googleAuth";
import { onboardingPath, routeForSession, watchSession, writeSession } from "./session";

export default function AuthCallbackPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<{ returnTo: GoogleEntry; message: string } | null>(null);
  const callback = useRef<ReturnType<typeof consumeGoogleCallback> | null>(null);

  useEffect(() => {
    // Share the one-time exchange across Strict Mode's effect cleanup and setup.
    callback.current ??= consumeGoogleCallback();
    const { returnTo, role, session } = callback.current;
    let active = true;
    let sessionChanged = false;
    const stopWatching = watchSession(() => { sessionChanged = true; });

    session.then((verified) => {
      if (!active) return;
      if (sessionChanged) {
        setError({ returnTo, message: "Your session changed. Start Google sign-in again to continue." });
        return;
      }
      writeSession(verified.session, verified.account);
      // The verified account chooses the route. A stored signup choice never does.
      const destination = routeForSession(verified.session);
      navigate(destination, {
        replace: true,
        state: destination === onboardingPath
          ? { returnTo, ...(role ? { selectedRole: role } : {}) }
          : null,
      });
    }).catch((reason: unknown) => {
      if (!active) return;
      const message = reason instanceof Error ? reason.message : "Google sign-in failed. Please try again.";
      setError({ returnTo, message });
    });

    return () => {
      active = false;
      stopWatching();
    };
  }, [navigate]);

  return (
    <AuthFrame>
      <div className={authCardClass}>
        {error ? (
          <>
            <h1 className={authHeadingClass}>Google sign-in</h1>
            <div className="mt-4">
              <AppNotice tone="error" message={error.message} />
            </div>
            <AuthReturnLink to={error.returnTo} />
          </>
        ) : (
          <h1 role="status" className={authHeadingClass}>Signing in with Google...</h1>
        )}
      </div>
    </AuthFrame>
  );
}
