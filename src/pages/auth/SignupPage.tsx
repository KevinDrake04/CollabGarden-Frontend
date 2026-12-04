import { type FormEvent, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Eye, EyeOff } from "lucide-react";
import { FieldError, InputGroup, Label, TextField } from "@heroui/react";
import {
  AppButton,
  AppInput,
  AppNotice,
} from "../../components";
import { signup } from "../../api/auth";
import { AuthFrame, authCardClass, authHeadingClass, authLeadClass } from "./AuthFrame";
import { GoogleSignInButton } from "./GoogleSignInButton";
import {
  parseSignupRole,
  RolePrompt,
  signupRoleSummary,
  type SignupRole,
} from "./RoleSelectModal";
import {
  emptyProfileDraft,
  ProfileCompletionForm,
  useSignupCounties,
  type CompletedProfile,
} from "./ProfileCompletionForm";
import { routeForSession, watchSession, writeSession } from "./session";

const manualLoginMessage =
  "Your account was created, but we couldn't sign you in automatically. Log in to continue.";

const signupSteps = [
  { id: 1, label: "Account" },
  { id: 2, label: "Profile" },
] as const;

function StepMarks({ step }: { step: 1 | 2 }) {
  return (
    <ol aria-label={`Step ${step} of 2`} className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      {signupSteps.map((item, index) => {
        const state = item.id < step ? "done" : item.id === step ? "current" : "upcoming";
        return (
          <li
            key={item.id}
            className="flex items-center gap-2"
            aria-current={state === "current" ? "step" : undefined}
          >
            {index > 0 && (
              <span
                aria-hidden="true"
                className={`h-px w-4 shrink-0 ${item.id <= step ? "bg-[var(--cg-primary)]" : "bg-[var(--cg-border)]"}`}
              />
            )}
            <span
              className={`inline-flex items-center gap-1.5 ${
                state === "current"
                  ? "font-semibold text-[var(--cg-primary-dark)]"
                  : state === "done"
                    ? "font-medium text-[var(--cg-primary)]"
                    : "text-[var(--cg-muted)]"
              }`}
            >
              <span
                aria-hidden="true"
                className={`inline-flex size-6 items-center justify-center rounded-full text-xs ${
                  state === "current"
                    ? "bg-[var(--cg-primary)] text-white"
                    : state === "done"
                      ? "bg-[var(--cg-background)] text-[var(--cg-primary-dark)]"
                      : "border border-[var(--cg-border)] text-[var(--cg-muted)]"
                }`}
              >
                {item.id}
              </span>
              {item.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function validEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function SignupForm({ role }: { role: SignupRole }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const counties = useSignupCounties();
  const [step, setStep] = useState<1 | 2>(1);
  const [draft, setDraft] = useState(emptyProfileDraft);
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const lock = useRef(false);
  const mounted = useRef(false);
  const isBusiness = role === "business";
  const locked = submitting || completed;

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  function onContinue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || locked) return;

    const nextEmailError = validEmail(email.trim()) ? "" : "Enter a valid email address.";
    const nextPasswordError = password.length >= 6
      ? ""
      : "Use at least 6 characters for your password.";
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setNotice("");
    if (nextEmailError || nextPasswordError) return;
    setSubmitError("");
    setStep(2);
  }

  async function onProfileComplete(profile: CompletedProfile) {
    if (lock.current) return;
    lock.current = true;
    setSubmitting(true);
    setSubmitError("");
    const { pathname, search } = window.location;
    const stillOnSignup = () => mounted.current
      && window.location.pathname === pathname
      && window.location.search === search;
    let sessionChanged = false;
    const stopWatching = watchSession(() => { sessionChanged = true; });
    let result;
    try {
      result = await signup({ email: email.trim(), password, ...profile, role });
    } catch (error) {
      if (stillOnSignup()) {
        lock.current = false;
        setSubmitting(false);
        setSubmitError((error instanceof Error && error.message) || "Sign up failed. Please try again.");
      }
      return;
    } finally {
      stopWatching();
    }

    if (!stillOnSignup()) return;
    setPassword("");
    setSubmitting(false);
    setCompleted(true);

    let session = !sessionChanged && result.status === "signed-in" ? result.session : null;
    if (session) {
      try {
        writeSession(session);
      } catch {
        session = null;
      }
    }
    if (session) {
      navigate(routeForSession(session), { replace: true });
      return;
    }
    setStep(1);
    setNotice(manualLoginMessage);
  }

  const heading = isBusiness ? "Join as a business" : "Join as a creator";
  const summary = signupRoleSummary(role);

  if (step === 2) {
    return (
      <div className={authCardClass}>
        <StepMarks step={2} />
        <h1 className={authHeadingClass}>{heading}</h1>
        <p className={authLeadClass}>{summary}</p>
        <ProfileCompletionForm
          role={role}
          counties={counties}
          draft={draft}
          onDraftChange={setDraft}
          submitting={submitting}
          errorMessage={submitError}
          onSubmit={onProfileComplete}
        >
          <div className="flex gap-3">
            <AppButton
              type="button"
              variant="secondary"
              onPress={() => {
                if (submitting) return;
                setSubmitError("");
                setStep(1);
              }}
              isDisabled={submitting}
            >
              Back
            </AppButton>
            <AppButton type="submit" className="flex-1" isDisabled={submitting}>
              {submitting ? "Creating account..." : "Create account"}
            </AppButton>
          </div>
        </ProfileCompletionForm>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={onContinue} className={authCardClass}>
      <StepMarks step={1} />
      <h1 className={authHeadingClass}>{heading}</h1>
      <p className={authLeadClass}>{summary}</p>
      <p className="mt-1 text-sm">
        <Link
          to="/signup"
          aria-disabled={locked}
          tabIndex={locked ? -1 : undefined}
          className={`cg-focus font-semibold no-underline ${
            locked
              ? "pointer-events-none text-[var(--cg-muted)]"
              : "text-[var(--cg-primary-dark)]"
          }`}
          onClick={(event) => {
            if (locked) event.preventDefault();
          }}
        >
          Change role
        </Link>
      </p>

      <div className="mt-6 flex flex-col gap-4">
        <AppInput
          label="Email"
          name="email"
          type="email"
          placeholder="name@example.com"
          value={email}
          onChange={(value) => {
            setEmail(value);
            setEmailError("");
          }}
          error={emailError}
          disabled={locked}
          required
        />

        <TextField
          name="password"
          type={showPassword ? "text" : "password"}
          isRequired
          isDisabled={locked}
          isInvalid={Boolean(passwordError)}
          className="flex w-full flex-col gap-1.5"
        >
          <Label className="text-sm font-medium text-[var(--cg-text)]">
            Password
          </Label>
          <InputGroup fullWidth>
            <InputGroup.Input
              type={showPassword ? "text" : "password"}
              placeholder="Create a password"
              value={password}
              autoComplete="new-password"
              onChange={(event) => {
                setPassword(event.target.value);
                setPasswordError("");
              }}
            />
            <InputGroup.Suffix>
              <span className="relative inline-flex size-[18px] shrink-0">
                <button
                  type="button"
                  className="absolute top-1/2 left-1/2 z-10 inline-flex size-11 -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-[var(--cg-muted)] outline-none focus:[&>span]:outline-2 focus:[&>span]:outline-offset-2 focus:[&>span]:outline-solid focus:[&>span]:outline-[var(--cg-primary-dark)]"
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
          {passwordError && (
            <FieldError className="text-xs text-[var(--cg-error)]">{passwordError}</FieldError>
          )}
        </TextField>

      </div>

      {notice && (
        <div className="mt-4">
          <AppNotice
            tone="info"
            message={notice}
            onClose={() => setNotice("")}
          />
        </div>
      )}

      <AppButton type="submit" className="mt-6 w-full" isDisabled={locked}>
        Continue
      </AppButton>

      <GoogleSignInButton
        returnTo="/signup"
        role={role}
        isDisabled={locked}
        onComingSoon={() => {
          if (locked) return;
          setNotice("Continue with Google is coming soon.");
        }}
      />

      <p className="mt-4 text-center text-sm">
        {completed ? (
          <Link
            to="/login"
            className="cg-focus font-semibold text-[var(--cg-primary-dark)] no-underline"
          >
            Log in to your account
          </Link>
        ) : (
          <>
            Already have an account?{" "}
            <Link
              to="/login"
              className="cg-focus font-semibold text-[var(--cg-primary-dark)] no-underline"
            >
              Log in
            </Link>
          </>
        )}
      </p>
    </form>
  );
}

export default function SignupPage() {
  const [params, setParams] = useSearchParams();
  const role = parseSignupRole(params.get("role"));

  return (
    <AuthFrame>
      {role ? (
        <SignupForm key={role} role={role} />
      ) : (
        <RolePrompt onContinue={(next) => setParams({ role: next })}>
          {(selected) => (
            <>
              <GoogleSignInButton returnTo="/signup" role={selected} />
              <p className="mt-4 text-center text-sm">
                Already have an account?{" "}
                <Link to="/login" className="cg-focus font-semibold text-[var(--cg-primary-dark)] no-underline">
                  Log in
                </Link>
              </p>
            </>
          )}
        </RolePrompt>
      )}
    </AuthFrame>
  );
}
