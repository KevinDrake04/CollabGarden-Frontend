import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { Eye, EyeOff } from "lucide-react";
import { InputGroup, Label, TextField } from "@heroui/react";
import { AppButton, AppInput, AppNotice } from "../../components";
import { AuthError, login } from "../../api/auth";
import { AuthFrame, authCardClass, authHeadingClass, authLeadClass } from "./AuthFrame";
import { GoogleSignInButton } from "./GoogleSignInButton";
import {
  clearSession,
  readSessionExpired,
  routeAfterLogin,
  takeSessionExpired,
  watchSession,
  writeSession,
} from "./session";

function expiredState(state: unknown) {
  return Boolean(state && typeof state === "object" && "expired" in state && state.expired === true);
}

export function LogoutPage() {
  const navigate = useNavigate();

  useEffect(() => {
    clearSession();
    navigate("/", { replace: true });
  }, [navigate]);

  return null;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [expiredNotice, setExpiredNotice] = useState(false);
  const closedNotice = useRef(false);

  useEffect(() => {
    const show = () => {
      if (closedNotice.current) return;
      if (expiredState(location.state) || readSessionExpired()) setExpiredNotice(true);
    };
    show();
    return watchSession(show);
  }, [location.state]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setMessage("Enter your email and password.");
      return;
    }

    setSubmitting(true);
    setMessage("");
    try {
      const { session, account } = await login(trimmedEmail, password);
      writeSession(session, account);
      setPassword("");
      const requested = location.state && typeof location.state === "object" && "from" in location.state
        ? location.state.from
        : null;
      navigate(routeAfterLogin(session, requested), { replace: true });
    } catch (error) {
      const fallback = "Login failed. Please try again.";
      setMessage(error instanceof AuthError || error instanceof Error ? error.message || fallback : fallback);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthFrame>
      <form onSubmit={onSubmit} className={authCardClass}>
        <h1 className={authHeadingClass}>Welcome back</h1>
        <p className={authLeadClass}>Log in to continue with CollabGarden.</p>

        {expiredNotice && (
          <div className="mt-4">
            <AppNotice
              tone="info"
              message="Your session expired. Log in to continue."
              onClose={() => {
                closedNotice.current = true;
                takeSessionExpired();
                setExpiredNotice(false);
              }}
            />
          </div>
        )}

        <div className="mt-6 flex flex-col gap-4">
          <AppInput
            label="Email"
            name="email"
            type="email"
            placeholder="name@example.com"
            value={email}
            onChange={setEmail}
            required
            disabled={submitting}
          />

          <TextField
            name="password"
            type={showPassword ? "text" : "password"}
            isRequired
            isDisabled={submitting}
            className="flex w-full flex-col gap-1.5"
          >
            <Label className="text-sm font-medium text-[var(--cg-text)]">
              Password
            </Label>
            <InputGroup fullWidth>
              <InputGroup.Input
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                value={password}
                autoComplete="current-password"
                onChange={(event) => setPassword(event.target.value)}
              />
              <InputGroup.Suffix>
                <span className="relative inline-flex size-[18px] shrink-0">
                  <button
                    type="button"
                    className="absolute top-1/2 left-1/2 z-10 inline-flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-md text-[var(--cg-muted)] outline-none focus:[&>span]:outline-2 focus:[&>span]:outline-offset-2 focus:[&>span]:outline-solid focus:[&>span]:outline-[var(--cg-primary-dark)]"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((current) => !current)}
                  >
                    <span className="inline-flex size-[18px] items-center justify-center rounded-md">
                      {showPassword ? (
                        <EyeOff size={18} aria-hidden="true" />
                      ) : (
                        <Eye size={18} aria-hidden="true" />
                      )}
                    </span>
                  </button>
                </span>
              </InputGroup.Suffix>
            </InputGroup>
          </TextField>
        </div>

        {message && (
          <div className="mt-4">
            <AppNotice
              tone="error"
              message={message}
              onClose={() => setMessage("")}
            />
          </div>
        )}

        <AppButton type="submit" className="mt-6 w-full" isDisabled={submitting}>
          {submitting ? "Logging in..." : "Log In"}
        </AppButton>

        <GoogleSignInButton returnTo="/login" isDisabled={submitting} />

        <p className="mt-4 text-center text-sm">
          Need an account?{" "}
          <Link
            to="/signup"
            className="cg-focus font-semibold text-[var(--cg-primary-dark)] no-underline"
          >
            Sign up
          </Link>
        </p>
      </form>
    </AuthFrame>
  );
}
