import { useEffect, useRef, useState } from "react";
import { ChevronDown, Mail } from "lucide-react";
import {
  AdminEmptyState,
  AdminStatusBadge,
  AppButton,
  AppNotice,
  AppSelect,
  AppTextarea,
  ConfirmDialog,
  LoadingSkeleton,
  adminStatusLabel,
} from "../../components";
import {
  ContactApiError,
  closeContactMessage,
  getContactMessage,
  isAbort,
  listContactMessages,
  replyToContactMessage,
  type ContactMessage,
  type ContactMessageStatus,
  type ContactReply,
  type EmailDeliveryStatus,
} from "../../api/contact";
import { expireSession } from "../auth/session";
import { contactRoles } from "../contact/contact";

const filters = ["new", "replied", "closed"] as const;
const filterOptions = filters.map((value) => ({ value, label: adminStatusLabel(value) }));
const emptyCopy = {
  new: {
    title: "No new messages",
    description: "Messages submitted through Contact Us will appear here.",
  },
  replied: {
    title: "No replied messages",
    description: "Messages appear here after a reply email is sent.",
  },
  closed: {
    title: "No closed messages",
    description: "Messages you close will appear here.",
  },
} as const;
const replyLimit = 5000;
const savedNotSent = "The reply was saved, but the email could not be delivered";
const emailLabel: Record<EmailDeliveryStatus, string> = {
  pending: "Pending",
  sent: "Sent",
  failed: "Failed",
};

function isFilter(value: string): value is ContactMessageStatus {
  return (filters as readonly string[]).includes(value);
}

function inboxError(error: unknown) {
  if (error instanceof ContactApiError && error.status !== 0 && error.message.trim()) return error.message;
  return "The contact inbox could not be reached.";
}

function sessionExpired(error: unknown) {
  if (!(error instanceof ContactApiError) || error.status !== 401) return false;
  expireSession();
  return true;
}

function formatStamp(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function emailClass(status: EmailDeliveryStatus) {
  if (status === "failed") return "font-medium text-[var(--cg-error)]";
  if (status === "sent") return "font-medium text-[var(--cg-primary-dark)]";
  return "text-[var(--cg-muted)]";
}

function EmailState({ status }: { status: EmailDeliveryStatus }) {
  return <span className={emailClass(status)}>{emailLabel[status]}</span>;
}

export function AdminMessages({
  token,
  reloadToken,
  onLoadingChange,
}: {
  token: string;
  reloadToken: number;
  onLoadingChange?: (loading: boolean) => void;
}) {
  const [filter, setFilter] = useState<ContactMessageStatus>("new");
  const [attempt, setAttempt] = useState(0);
  const [messages, setMessages] = useState<ContactMessage[] | null>(null);
  const [listError, setListError] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const [replies, setReplies] = useState<ContactReply[] | null>(null);
  const [repliesError, setRepliesError] = useState("");
  const [replyTarget, setReplyTarget] = useState<ContactMessage | null>(null);
  const [replyText, setReplyText] = useState("");
  const [closeTarget, setCloseTarget] = useState<ContactMessage | null>(null);
  const [dialogError, setDialogError] = useState("");
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const openIdRef = useRef<number | null>(null);
  const sending = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    openIdRef.current = null;
    setMessages(null);
    setListError("");
    setOpenId(null);
    setReplies(null);
    setRepliesError("");
    listContactMessages(token, filter, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setMessages(next);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbort(error)) return;
        if (sessionExpired(error)) return;
        setListError(inboxError(error));
      });
    return () => controller.abort();
  }, [token, filter, attempt, reloadToken]);

  const messagesLoading = messages === null && !listError;
  useEffect(() => {
    onLoadingChange?.(messagesLoading);
  }, [messagesLoading, onLoadingChange]);

  function showMessage(message: ContactMessage) {
    setMessages((current) => current?.map((item) => (
      item.message_id === message.message_id ? message : item
    )) ?? current);
  }

  async function loadReplies(messageId: number) {
    setReplies(null);
    setRepliesError("");
    try {
      const detail = await getContactMessage(token, messageId);
      if (!alive.current || openIdRef.current !== messageId) return;
      if (!detail?.message || !Array.isArray(detail.replies)) {
        throw new ContactApiError(0, "The contact inbox returned an unexpected message.");
      }
      setReplies(detail.replies);
      showMessage(detail.message);
    } catch (error) {
      if (!alive.current || isAbort(error) || openIdRef.current !== messageId) return;
      if (sessionExpired(error)) return;
      setRepliesError(inboxError(error));
    }
  }

  function toggleReplies(messageId: number) {
    if (openIdRef.current === messageId) {
      openIdRef.current = null;
      setOpenId(null);
      return;
    }
    openIdRef.current = messageId;
    setOpenId(messageId);
    void loadReplies(messageId);
  }

  function openReply(message: ContactMessage) {
    if (busy || message.status === "closed") return;
    setReplyText("");
    setDialogError("");
    setReplyTarget(message);
  }

  function openClose(message: ContactMessage) {
    if (busy || message.status === "closed") return;
    setDialogError("");
    setCloseTarget(message);
  }

  function closeDialog() {
    if (busy) return;
    setReplyTarget(null);
    setCloseTarget(null);
    setReplyText("");
    setDialogError("");
  }

  async function sendReply() {
    if (sending.current || !replyTarget || replyTarget.status === "closed") return;
    const message = replyTarget;
    const body = replyText.trim();
    if (!body) {
      setDialogError("Enter a reply.");
      return;
    }
    if (body.length > replyLimit) {
      setDialogError("Reply must be 5,000 characters or fewer.");
      return;
    }

    sending.current = true;
    setBusy(true);
    setDialogError("");
    setNotice(null);
    try {
      const reply = await replyToContactMessage(token, message.message_id, body);
      if (!alive.current) return;
      const movedToReplied = reply.email_status === "sent" && message.status === "new";
      if (!movedToReplied || filter === "replied") {
        const sameThread = openIdRef.current === message.message_id;
        openIdRef.current = message.message_id;
        setOpenId(message.message_id);
        setReplies((current) => {
          const history = sameThread && current ? current : [];
          return history.some((item) => item.reply_id === reply.reply_id) ? history : [...history, reply];
        });
        if (movedToReplied) showMessage({ ...message, status: "replied" });
      } else {
        setMessages((current) => current?.filter((item) => item.message_id !== message.message_id) ?? current);
        if (openIdRef.current === message.message_id) {
          openIdRef.current = null;
          setOpenId(null);
        }
      }
      setReplyTarget(null);
      setReplyText("");
    } catch (error) {
      if (!alive.current) return;
      if (sessionExpired(error)) return;
      // The reply is already stored. The email was not sent, so this stays an error.
      if (error instanceof ContactApiError && error.status === 502) {
        setReplyTarget(null);
        setReplyText("");
        setNotice({ tone: "error", message: error.message.trim() || savedNotSent });
        openIdRef.current = message.message_id;
        setOpenId(message.message_id);
        await loadReplies(message.message_id);
        return;
      }
      setDialogError(inboxError(error));
    } finally {
      sending.current = false;
      if (alive.current) setBusy(false);
    }
  }

  async function confirmClose() {
    if (sending.current || !closeTarget || closeTarget.status === "closed") return;
    const message = closeTarget;
    sending.current = true;
    setBusy(true);
    setDialogError("");
    setNotice(null);
    try {
      const closed = await closeContactMessage(token, message.message_id);
      if (!alive.current) return;
      if (closed.status !== "closed" || closed.message_id !== message.message_id) {
        setDialogError("The message was not confirmed as closed.");
        return;
      }
      setCloseTarget(null);
      if (openIdRef.current === closed.message_id) {
        openIdRef.current = null;
        setOpenId(null);
      }
      setMessages((current) => {
        if (!current) return current;
        if (filter === "closed") {
          return current.map((item) => item.message_id === closed.message_id ? closed : item);
        }
        return current.filter((item) => item.message_id !== closed.message_id);
      });
      setNotice({ tone: "success", message: "This message is closed." });
    } catch (error) {
      if (!alive.current) return;
      if (sessionExpired(error)) return;
      setDialogError(inboxError(error));
    } finally {
      sending.current = false;
      if (alive.current) setBusy(false);
    }
  }

  const empty = emptyCopy[filter];

  return (
    <div className="space-y-4">
      <div className="max-w-xs">
        <AppSelect
          label="Status"
          value={filter}
          onChange={(value) => {
            if (isFilter(value) && value !== filter) {
              setFilter(value);
              setNotice(null);
            }
          }}
          options={filterOptions}
        />
      </div>

      {notice && (
        <div aria-live="polite">
          <AppNotice tone={notice.tone} message={notice.message} onClose={() => setNotice(null)} />
        </div>
      )}

      {messages === null && !listError && <LoadingSkeleton lines={5} />}
      {listError && (
        <div className="space-y-3">
          <AppNotice tone="error" message={listError} />
          <AppButton variant="secondary" onPress={() => setAttempt((value) => value + 1)}>
            Try again
          </AppButton>
        </div>
      )}
      {messages && messages.length === 0 && (
        <AdminEmptyState title={empty.title} description={empty.description} />
      )}
      {messages && messages.length > 0 && (
        <ul aria-label="Contact messages" className="grid gap-3">
          {messages.map((message) => {
            const expanded = openId === message.message_id;
            const repliesId = `message-${message.message_id}-replies`;
            return (
              <li key={message.message_id}>
                <article className="grid gap-4 rounded-2xl border border-[var(--cg-border)] bg-white p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 [overflow-wrap:anywhere]">
                      <h2 className="text-lg font-semibold">{message.name}</h2>
                      <p className="text-sm text-[var(--cg-muted)]">{message.email}</p>
                      <p className="mt-1 text-sm text-[var(--cg-muted)]">
                        {contactRoles[message.role]}
                        {" · "}
                        <time dateTime={message.created_at}>{formatStamp(message.created_at)}</time>
                      </p>
                    </div>
                    <AdminStatusBadge status={message.status} />
                  </div>
                  <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.message}</p>
                  <p className="text-sm text-[var(--cg-muted)]">
                    Notification email: <EmailState status={message.email_status} />
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <AppButton
                      variant="secondary"
                      aria-expanded={expanded}
                      aria-controls={repliesId}
                      onPress={() => toggleReplies(message.message_id)}
                    >
                      <ChevronDown size={16} aria-hidden="true" className={expanded ? "rotate-180" : ""} />
                      {expanded ? "Hide replies" : "Show replies"}
                    </AppButton>
                    {message.status !== "closed" && (
                      <>
                        <AppButton variant="secondary" isDisabled={busy} onPress={() => openReply(message)}>
                          <Mail size={16} aria-hidden="true" />
                          Reply
                        </AppButton>
                        <AppButton variant="secondary" isDisabled={busy} onPress={() => openClose(message)}>
                          Close
                        </AppButton>
                      </>
                    )}
                  </div>
                  {expanded && (
                    <div id={repliesId}>
                      {replies === null && !repliesError && (
                        <p className="text-sm text-[var(--cg-muted)]">Loading replies...</p>
                      )}
                      {repliesError && (
                        <div className="space-y-3">
                          <AppNotice tone="error" message={repliesError} />
                          <AppButton variant="secondary" onPress={() => void loadReplies(message.message_id)}>
                            Try again
                          </AppButton>
                        </div>
                      )}
                      {replies && replies.length === 0 && (
                        <p className="text-sm text-[var(--cg-muted)]">No replies yet.</p>
                      )}
                      {replies && replies.length > 0 && (
                        <ol aria-label="Reply history" className="grid gap-2">
                          {replies.map((reply) => (
                            <li key={reply.reply_id} className="rounded-xl bg-[var(--cg-background)] px-4 py-3">
                              <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{reply.body}</p>
                              <p className="mt-2 text-xs text-[var(--cg-muted)]">
                                <time dateTime={reply.created_at}>{formatStamp(reply.created_at)}</time>
                                {" · Email: "}
                                <EmailState status={reply.email_status} />
                              </p>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  )}
                </article>
              </li>
            );
          })}
        </ul>
      )}

      {replyTarget && (
        <ConfirmDialog
          open
          title="Reply"
          description={`Send a reply to ${replyTarget.name} (${replyTarget.email}).`}
          confirmLabel={busy ? "Sending reply..." : "Send reply"}
          confirmDisabled={busy}
          onClose={closeDialog}
          onConfirm={() => void sendReply()}
        >
          <div className="mt-4">
            <AppTextarea
              label="Reply"
              name="reply"
              rows={5}
              value={replyText}
              onChange={(value) => {
                setReplyText(value);
                setDialogError("");
              }}
              error={dialogError}
              disabled={busy}
              required
            />
          </div>
        </ConfirmDialog>
      )}

      {closeTarget && (
        <ConfirmDialog
          open
          title="Close message"
          description={`Close the message from ${closeTarget.name}? It cannot be replied to after it is closed.`}
          confirmLabel={busy ? "Closing..." : "Close message"}
          confirmDisabled={busy}
          onClose={closeDialog}
          onConfirm={() => void confirmClose()}
        >
          {dialogError && (
            <div className="mt-4">
              <AppNotice tone="error" message={dialogError} />
            </div>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
