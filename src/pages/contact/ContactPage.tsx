import { type FormEvent, useState } from "react";
import { AppButton, AppInput, AppNotice, AppSelect, AppTextarea } from "../../components";
import { contactRoles, type ContactRole, type ContactSubmission } from "./contact";

const roleOptions = Object.entries(contactRoles).map(([value, label]) => ({ value, label }));
type Field = keyof ContactSubmission;

function isContactRole(value: string): value is ContactRole {
  return Object.hasOwn(contactRoles, value);
}

export default function ContactPage({
  submitMessage,
}: {
  submitMessage?: (message: ContactSubmission) => Promise<void>;
}) {
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [submission, setSubmission] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const sending = submission === "sending";

  function clearError(field: Field) {
    setErrors((current) => current[field] ? { ...current, [field]: undefined } : current);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!submitMessage || sending) return;

    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name") ?? "").trim();
    const email = String(data.get("email") ?? "").trim();
    const role = String(data.get("role") ?? "");
    const message = String(data.get("message") ?? "").trim();
    const emailInput = form.elements.namedItem("email");
    const validRole = isContactRole(role);
    const nextErrors = {
      name: name ? undefined : "Enter your name.",
      email: email && emailInput instanceof HTMLInputElement && !emailInput.validity.typeMismatch
        ? undefined : "Enter a valid email address.",
      role: validRole ? undefined : "Select your role.",
      message: message ? undefined : "Enter a message.",
    };
    setErrors(nextErrors);
    if (!validRole || Object.values(nextErrors).some(Boolean)) return;

    setSubmission("sending");
    try {
      await submitMessage({ name, email, role, message });
      setSubmission("sent");
    } catch {
      setSubmission("error");
    }
  }

  return (
    <section aria-labelledby="contact-heading" className="mx-auto w-full max-w-2xl px-4 py-8 md:px-8 md:py-14">
      <h1 id="contact-heading" className="text-3xl font-bold tracking-tight text-[var(--cg-primary-dark)] md:text-4xl">
        Contact Us
      </h1>
      <p className="mt-2 text-[var(--cg-muted)]">
        Have a question or feedback about CollabGarden?
      </p>

      <div className="mt-6 rounded-2xl border border-[var(--cg-border)] bg-white p-5 shadow-sm md:p-8">
        <div aria-live="polite">
          {submission === "sent" && (
            <AppNotice tone="success" message="Thanks for reaching out. We received your message." />
          )}
          {submission === "error" && (
            <AppNotice tone="error" message="We couldn't send your message. Please try again." />
          )}
        </div>

        {submission === "sent" ? (
          <AppButton variant="secondary" className="mt-4" onPress={() => setSubmission("idle")}>
            Send another message
          </AppButton>
        ) : (
          <form noValidate onSubmit={onSubmit} aria-busy={sending} className="grid gap-4">
            {!submitMessage && (
              <AppNotice tone="info" message="Contact form submissions are currently unavailable." />
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <AppInput
                label="Name"
                name="name"
                autoComplete="name"
                onChange={() => clearError("name")}
                error={errors.name}
                required
                disabled={sending}
              />
              <AppInput
                label="Email"
                name="email"
                type="email"
                autoComplete="email"
                onChange={() => clearError("email")}
                error={errors.email}
                required
                disabled={sending}
              />
            </div>
            <AppSelect
              label="Role"
              name="role"
              placeholder="Select your role"
              options={roleOptions}
              onChange={() => clearError("role")}
              error={errors.role}
              required
              disabled={sending}
            />
            <AppTextarea
              label="Message"
              name="message"
              rows={5}
              onChange={() => clearError("message")}
              error={errors.message}
              required
              disabled={sending}
            />
            <AppButton type="submit" className="w-full sm:w-fit" isDisabled={!submitMessage || sending}>
              {sending ? "Sending message..." : "Send message"}
            </AppButton>
          </form>
        )}
      </div>
    </section>
  );
}
