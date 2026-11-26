import { useState } from "react";
import { Mail } from "lucide-react";
import { AdminEmptyState, AdminStatusBadge, AppButton, AppNotice, AppSelect, LoadingSkeleton, adminStatusLabel } from "../../components";
import { contactRoles, type ContactSubmission } from "../contact/contact";
import { formatDate } from "./format";

const statuses = ["new", "replied", "closed"] as const;
type MessageStatus = typeof statuses[number];

function isMessageStatus(status: string): status is MessageStatus {
  return statuses.some((value) => value === status);
}

export type ContactMessage = ContactSubmission & {
  id: string;
  createdAt: string;
  status: MessageStatus;
};

type InboxState =
  | { status: "unavailable" | "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; messages: readonly ContactMessage[] };

type ChangeStatus = (id: string, status: MessageStatus) => Promise<void>;
const statusOptions = statuses.map((value) => ({ value, label: adminStatusLabel(value) }));

function MessageCard({
  message,
  onStatusChange,
}: {
  message: ContactMessage;
  onStatusChange?: ChangeStatus;
}) {
  const [update, setUpdate] = useState<"idle" | "saving" | "error">("idle");
  const saving = update === "saving";
  const address = encodeURIComponent(message.email).replace("%40", "@");
  const subject = encodeURIComponent("Your CollabGarden message");

  async function changeStatus(status: string) {
    if (!onStatusChange || saving || status === message.status || !isMessageStatus(status)) return;
    setUpdate("saving");
    try {
      await onStatusChange(message.id, status);
      setUpdate("idle");
    } catch {
      setUpdate("error");
    }
  }

  return (
    <article className="grid gap-4 rounded-2xl border border-[var(--cg-border)] bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h2 className="text-lg font-semibold">{message.name}</h2>
          <p className="text-sm text-[var(--cg-muted)]">{message.email}</p>
          <p className="mt-1 text-sm text-[var(--cg-muted)]">
            {contactRoles[message.role]} · <time dateTime={message.createdAt}>{formatDate(message.createdAt)}</time>
          </p>
        </div>
        <AdminStatusBadge status={message.status} />
      </div>
      <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.message}</p>
      <div className="flex flex-wrap items-end gap-3">
        <a
          href={`mailto:${address}?subject=${subject}`}
          aria-label={`Reply to ${message.name}`}
          className="cg-focus inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--cg-border)] px-3 text-sm font-semibold text-[var(--cg-primary-dark)] no-underline hover:bg-[var(--cg-background)]"
        >
          <Mail size={16} aria-hidden="true" />
          Reply
        </a>
        {onStatusChange && (
          <AppSelect
            label="Status"
            value={message.status}
            options={statusOptions}
            disabled={saving}
            onChange={(status) => void changeStatus(status)}
            className="sm:w-40"
          />
        )}
      </div>
      {saving && <p role="status" className="text-sm text-[var(--cg-muted)]">Updating status...</p>}
      {update === "error" && <AppNotice tone="error" message="Couldn't update the message status. Please try again." />}
    </article>
  );
}

export function AdminMessages({
  state,
  onRetry,
  onStatusChange,
}: {
  state: InboxState;
  onRetry?: () => void;
  onStatusChange?: ChangeStatus;
}) {
  switch (state.status) {
    case "unavailable":
      return <AppNotice tone="info" message="The contact messages inbox is currently unavailable." />;
    case "loading":
      return <LoadingSkeleton />;
    case "error":
      return (
        <div className="space-y-3">
          <AppNotice tone="error" message={state.message} />
          {onRetry && <AppButton variant="secondary" onPress={onRetry}>Try again</AppButton>}
        </div>
      );
    case "ready":
      if (!state.messages.length) {
        return <AdminEmptyState title="No contact messages yet" description="Messages submitted through Contact Us will appear here." />;
      }
      return (
        <ul aria-label="Contact messages" className="grid gap-3">
          {[...state.messages]
            .sort((first, second) => Date.parse(second.createdAt) - Date.parse(first.createdAt))
            .map((message) => (
              <li key={message.id}>
                <MessageCard message={message} onStatusChange={onStatusChange} />
              </li>
            ))}
        </ul>
      );
  }
}
