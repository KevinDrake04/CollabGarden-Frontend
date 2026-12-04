import { Link } from "react-router";
import { Check } from "lucide-react";

// Sent as legal_version after the agreement checkbox is checked.
export const legalAgreementVersion = "2026-11-23";

export const legalConsentRequiredMessage = "Please agree to continue";

const linkClass = "cg-focus font-semibold text-[var(--cg-primary-dark)] underline";

type LegalConsentProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  disabled?: boolean;
  id?: string;
};

export function LegalConsent({
  checked,
  onChange,
  error = "",
  disabled = false,
  id = "legal-consent",
}: LegalConsentProps) {
  const errorId = `${id}-error`;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-start gap-3">
        <div className="relative mt-0.5 size-5 shrink-0">
          <input
            id={id}
            name="legalConsent"
            type="checkbox"
            checked={checked}
            disabled={disabled}
            required
            aria-required="true"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(event) => onChange(event.target.checked)}
            className="cg-focus peer block size-full appearance-none rounded-sm border border-[var(--cg-muted)] bg-white checked:border-[var(--cg-primary)] checked:bg-[var(--cg-primary)] aria-invalid:border-[var(--cg-error)] disabled:opacity-60 forced-colors:appearance-auto"
          />
          <Check size={14} aria-hidden="true" className="pointer-events-none absolute inset-0 m-auto hidden text-white peer-checked:block forced-colors:peer-checked:hidden" />
        </div>
        <label htmlFor={id} className="text-sm leading-5 text-[var(--cg-text)]">
          I agree to the{" "}
          <Link to="/terms" target="_blank" rel="noopener noreferrer" className={linkClass}>
            Terms of Use
            <span className="sr-only"> (opens in a new tab)</span>
          </Link>{" "}
          and{" "}
          <Link to="/privacy" target="_blank" rel="noopener noreferrer" className={linkClass}>
            Privacy Policy
            <span className="sr-only"> (opens in a new tab)</span>
          </Link>
        </label>
      </div>
      {error && (
        <div id={errorId} role="alert" className="m-0 text-xs text-[var(--cg-error)]">
          {error}
        </div>
      )}
    </div>
  );
}
