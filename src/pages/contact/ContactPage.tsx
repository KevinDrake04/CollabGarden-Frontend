import { type FormEvent, useState } from "react";
import { AppButton, AppInput, AppNotice, AppSelect, AppTextarea } from "../../components";
import {
  ContactApiError,
  contactReceivedMessage,
  submitContact,
  type ContactField,
  type ContactRole,
} from "../../api/contact";
import { contactRoles, isContactRole } from "./contact";

const roleOptions = Object.entries(contactRoles).map(([value, label]) => ({ value, label }));
const nameLimit = 120;
const emailLimit = 254;
const messageLimit = 5000;

type FieldErrors = Partial<Record<ContactField, string>>;

function validEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validate(input: { name: string; email: string; role: string; message: string }): FieldErrors {
  const errors: FieldErrors = {};
  if (!input.name) errors.name = "Enter your name.";
  else if (input.name.length > nameLimit) errors.name = "Name must be 120 characters or fewer.";
  else if (/[\r\n]/.test(input.name)) errors.name = "Name cannot contain line breaks.";
  if (!input.email || input.email.length > emailLimit || !validEmail(input.email)) {
    errors.email = "Enter a valid email address.";
  }
  if (!isContactRole(input.role)) errors.role = "Select your role.";
  if (!input.message) errors.message = "Enter a message.";
  else if (input.message.length > messageLimit) errors.message = "Message must be 5,000 characters or fewer.";
  return errors;
}

function publicError(error: unknown) {
  if (error instanceof ContactApiError && (error.status === 422 || error.status === 429) && error.message.trim()) {
    return error.message;
  }
  return "We couldn't send your message. Please try again.";
}

function hasFieldErrors(fields: FieldErrors) {
  return Object.values(fields).some(Boolean);
}

export default function ContactPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ContactRole | "">("");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [confirmation, setConfirmation] = useState(contactReceivedMessage);
  const [submission, setSubmission] = useState<"idle" | "sending" | "sent">("idle");
  const sending = submission === "sending";

  function clearError(field: ContactField) {
    setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
    setFormError("");
  }

  function resetForm() {
    setName("");
    setEmail("");
    setRole("");
    setMessage("");
    setErrors({});
    setFormError("");
    setSubmission("idle");
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;

    const form = event.currentTarget;
    const nextName = name.trim();
    const nextEmail = email.trim();
    const nextMessage = message.trim();
    const nextErrors = validate({
      name: nextName,
      email: nextEmail,
      role,
      message: nextMessage,
    });
    setErrors(nextErrors);
    setFormError("");
    if (!isContactRole(role) || hasFieldErrors(nextErrors)) return;

    const websiteInput = form.elements.namedItem("website");
    const website = websiteInput instanceof HTMLInputElement ? websiteInput.value.trim() : "";

    setSubmission("sending");
    try {
      const received = await submitContact({
        name: nextName,
        email: nextEmail,
        role,
        message: nextMessage,
        website: website || undefined,
      });
      setConfirmation(received);
      setSubmission("sent");
    } catch (error) {
      if (error instanceof ContactApiError && error.status === 422 && hasFieldErrors(error.fields)) {
        setErrors(error.fields);
        setSubmission("idle");
        return;
      }
      setFormError(publicError(error));
      setSubmission("idle");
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
        <div aria-live="polite" className={formError && submission !== "sent" ? "mb-4" : undefined}>
          {submission === "sent" && <AppNotice tone="success" message={confirmation} />}
          {formError && <AppNotice tone="error" message={formError} />}
        </div>

        {submission === "sent" ? (
          <AppButton variant="secondary" className="mt-4" onPress={resetForm}>
            Send another message
          </AppButton>
        ) : (
          <form noValidate onSubmit={onSubmit} aria-busy={sending} className="relative grid gap-4">
            {/* Honeypot. People leave this blank. The API drops a submission that fills it in. */}
            <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
              <label>
                Website
                <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
              </label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <AppInput
                label="Name"
                name="name"
                autoComplete="name"
                value={name}
                onChange={(value) => {
                  setName(value);
                  clearError("name");
                }}
                error={errors.name}
                required
                disabled={sending}
              />
              <AppInput
                label="Email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(value) => {
                  setEmail(value);
                  clearError("email");
                }}
                error={errors.email}
                required
                disabled={sending}
              />
            </div>
            <AppSelect
              label="Role"
              name="role"
              placeholder="Select your role"
              value={role}
              options={roleOptions}
              onChange={(value) => {
                setRole(isContactRole(value) ? value : "");
                clearError("role");
              }}
              error={errors.role}
              required
              disabled={sending}
            />
            <AppTextarea
              label="Message"
              name="message"
              rows={5}
              value={message}
              onChange={(value) => {
                setMessage(value);
                clearError("message");
              }}
              error={errors.message}
              required
              disabled={sending}
            />
            <AppButton type="submit" className="w-full sm:w-fit" isDisabled={sending}>
              {sending ? "Sending message..." : "Send message"}
            </AppButton>
          </form>
        )}
      </div>
    </section>
  );
}
