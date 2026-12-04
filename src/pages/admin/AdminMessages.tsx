import { useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowLeft, Mail } from "lucide-react";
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

function parsedDate(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatStamp(value: string) {
  const parsed = parsedDate(value);
  if (!parsed) return value;
  return parsed.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatListDate(value: string) {
  const parsed = parsedDate(value);
  if (!parsed) return value;
  const sameYear = parsed.getFullYear() === new Date().getFullYear();
  return parsed.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: sameYear ? undefined : "numeric",
  });
}

function messagePreview(value: string) {
  const text = value.replace(/\s+/g, " ").trim();
  return text || "No message text";
}

function newestMessageId(messages: ContactMessage[]) {
  let best = messages[0];
  let bestTime = parsedDate(best.created_at)?.getTime() ?? Number.NEGATIVE_INFINITY;
  for (const item of messages) {
    const time = parsedDate(item.created_at)?.getTime() ?? Number.NEGATIVE_INFINITY;
    if (time > bestTime) {
      best = item;
      bestTime = time;
    }
  }
  return best.message_id;
}

function desktopList() {
  return window.matchMedia("(min-width: 64rem)").matches;
}

function EmailState({ status }: { status: EmailDeliveryStatus }) {
  if (status === "failed") {
    return (
      <span className="inline-flex w-fit max-w-full items-center gap-1 self-start rounded-md bg-[var(--cg-danger-bg)] px-1.5 py-0.5 text-xs font-semibold text-[var(--cg-danger-fg)]">
        <AlertCircle size={13} aria-hidden="true" />
        Email failed
      </span>
    );
  }
  if (status === "sent") {
    return <span className="text-xs font-medium text-[var(--cg-primary-dark)]">Sent</span>;
  }
  return <span className="text-xs text-[var(--cg-muted)]">Pending</span>;
}

function ReplyHistory({
  replies,
  error,
  onRetry,
}: {
  replies: ContactReply[] | null;
  error: string;
  onRetry: () => void;
}) {
  if (error) {
    return (
      <div className="mt-2 space-y-3">
        <AppNotice tone="error" message={error} />
        <AppButton variant="secondary" size="sm" onPress={onRetry}>
          Try again
        </AppButton>
      </div>
    );
  }
  if (!replies) return <p className="mt-2 text-sm text-[var(--cg-muted)]">Loading replies...</p>;
  if (replies.length === 0) return <p className="mt-2 text-sm text-[var(--cg-muted)]">No replies yet.</p>;
  return (
    <ol aria-label="Reply history" className="mt-2 grid gap-2">
      {replies.map((reply) => (
        <li key={reply.reply_id} className="rounded-lg bg-[var(--cg-background)] px-3 py-2.5">
          <p className="whitespace-pre-wrap text-sm leading-6 [overflow-wrap:anywhere]">{reply.body}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--cg-muted)]">
            <time dateTime={reply.created_at}>{formatStamp(reply.created_at)}</time>
            <span aria-hidden="true">·</span>
            <span>Email</span>
            <EmailState status={reply.email_status} />
          </p>
        </li>
      ))}
    </ol>
  );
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
  const [replyText, setReplyText] = useState("");
  const [closeTarget, setCloseTarget] = useState<ContactMessage | null>(null);
  const [dialogError, setDialogError] = useState("");
  const [notice, setNotice] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const openIdRef = useRef<number | null>(null);
  const draftFor = useRef<number | null>(null);
  const draftRef = useRef("");
  const detailRequest = useRef<AbortController | null>(null);
  const pendingFocus = useRef<string | null>(null);
  const sending = useRef(false);
  const alive = useRef(true);
  const listed = useRef({ filter, token, ready: false });
  const hasMessages = useRef(false);
  hasMessages.current = messages != null;

  function clearDraft() {
    draftFor.current = null;
    draftRef.current = "";
    setReplyText("");
    setDialogError("");
  }

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const messagesLoading = messages === null && !listError;
  useEffect(() => {
    onLoadingChange?.(messagesLoading);
  }, [messagesLoading, onLoadingChange]);

  useEffect(() => {
    const target = pendingFocus.current;
    pendingFocus.current = null;
    if (!target) return;
    if (target === "admin-message-back") {
      document.getElementById("admin-message-detail")?.scrollIntoView({ block: "nearest" });
    }
    document.getElementById(target)?.focus();
  }, [openId]);

  function showMessage(message: ContactMessage) {
    setMessages((current) => current?.map((item) => (
      item.message_id === message.message_id ? message : item
    )) ?? current);
  }

  function watchReplies(messageId: number) {
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    void loadReplies(messageId, controller.signal);
  }

  useEffect(() => {
    const controller = new AbortController();
    const previous = listed.current;
    const initial = !previous.ready || previous.token !== token;
    const filterChanged = previous.ready && previous.filter !== filter;
    const mode = initial ? "initial" : filterChanged ? "filter" : "refresh";
    setListError("");
    if (mode !== "refresh" || !hasMessages.current) setMessages(null);

    listContactMessages(token, filter, controller.signal)
      .then((next) => {
        if (controller.signal.aborted || !alive.current) return;
        listed.current = { filter, token, ready: true };
        setMessages(next);
        if (sending.current) return;

        const prefer = openIdRef.current;
        const present = prefer != null && next.some((item) => item.message_id === prefer);
        let nextId: number | null = null;
        if (present) nextId = prefer;
        else if (desktopList() && next.length > 0 && mode === "initial") nextId = newestMessageId(next);
        else if (desktopList() && next.length > 0 && mode === "filter") nextId = next[0].message_id;
        if (nextId === openIdRef.current) return;

        openIdRef.current = nextId;
        setOpenId(nextId);
        clearDraft();
        if (nextId == null) {
          detailRequest.current?.abort();
          detailRequest.current = null;
          setReplies(null);
          setRepliesError("");
          return;
        }
        watchReplies(nextId);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbort(error)) return;
        if (!alive.current || sessionExpired(error)) return;
        setListError(inboxError(error));
      });
    return () => controller.abort();
  }, [token, filter, attempt, reloadToken]);

  async function loadReplies(messageId: number, signal: AbortSignal) {
    setReplies(null);
    setRepliesError("");
    try {
      const detail = await getContactMessage(token, messageId, signal);
      if (!alive.current || signal.aborted || openIdRef.current !== messageId) return;
      if (!detail?.message || !Array.isArray(detail.replies)) {
        throw new ContactApiError(0, "The contact inbox returned an unexpected message.");
      }
      setReplies(detail.replies);
      showMessage(detail.message);
    } catch (error) {
      if (!alive.current || signal.aborted || isAbort(error) || openIdRef.current !== messageId) return;
      if (sessionExpired(error)) return;
      setRepliesError(inboxError(error));
    }
  }

  function selectMessage(messageId: number) {
    if (sending.current || closeTarget || openIdRef.current === messageId) return;
    openIdRef.current = messageId;
    pendingFocus.current = "admin-message-back";
    setOpenId(messageId);
    clearDraft();
    watchReplies(messageId);
  }

  function clearSelection() {
    if (sending.current || closeTarget) return;
    const messageId = openIdRef.current;
    detailRequest.current?.abort();
    detailRequest.current = null;
    openIdRef.current = null;
    pendingFocus.current = messageId == null ? null : `admin-message-${messageId}`;
    setOpenId(null);
    setReplies(null);
    setRepliesError("");
    clearDraft();
  }

  function openClose(message: ContactMessage) {
    if (sending.current || message.status === "closed") return;
    setDialogError("");
    setCloseTarget(message);
  }

  function closeDialog() {
    if (sending.current || busy) return;
    setCloseTarget(null);
    setDialogError("");
  }

  async function sendReply() {
    if (sending.current || closeTarget) return;
    const messageId = openIdRef.current;
    const message = messages?.find((item) => item.message_id === messageId) ?? null;
    if (!message || message.status === "closed") return;
    const foreignDraft = draftFor.current !== message.message_id && draftRef.current.trim();
    if (foreignDraft) {
      clearDraft();
      return;
    }
    const body = (draftFor.current === message.message_id ? draftRef.current : "").trim();
    if (!body) {
      setDialogError("Enter a reply.");
      return;
    }
    if (body.length > replyLimit) {
      setDialogError("Reply must be 5,000 characters or fewer.");
      return;
    }

    const historyVisible = replies != null;
    sending.current = true;
    setBusy(true);
    setDialogError("");
    setNotice(null);
    detailRequest.current?.abort();
    detailRequest.current = null;
    try {
      const reply = await replyToContactMessage(token, message.message_id, body);
      if (!alive.current) return;
      const movedToReplied = reply.email_status === "sent" && message.status === "new";
      const viewing = openIdRef.current;
      if (viewing != null && viewing !== message.message_id) {
        if (movedToReplied && filter !== "replied") {
          setMessages((current) => current?.filter((item) => item.message_id !== message.message_id) ?? current);
        } else if (movedToReplied) {
          showMessage({ ...message, status: "replied" });
        }
        return;
      }
      if (!movedToReplied || filter === "replied") {
        const sameThread = viewing === message.message_id;
        openIdRef.current = message.message_id;
        setOpenId(message.message_id);
        if (sameThread && historyVisible) {
          setReplies((current) => {
            const history = current ?? [];
            return history.some((item) => item.reply_id === reply.reply_id) ? history : [...history, reply];
          });
        } else {
          watchReplies(message.message_id);
        }
        if (movedToReplied) showMessage({ ...message, status: "replied" });
      } else {
        setMessages((current) => current?.filter((item) => item.message_id !== message.message_id) ?? current);
        if (viewing === message.message_id) {
          openIdRef.current = null;
          setOpenId(null);
        }
      }
      clearDraft();
    } catch (error) {
      if (!alive.current) return;
      if (sessionExpired(error)) return;
      // The reply is already stored. The email was not sent, so this stays an error.
      if (error instanceof ContactApiError && error.status === 502) {
        setNotice({ tone: "error", message: error.message.trim() || savedNotSent });
        const viewing = openIdRef.current;
        if (viewing == null || viewing === message.message_id) {
          clearDraft();
          openIdRef.current = message.message_id;
          setOpenId(message.message_id);
          watchReplies(message.message_id);
        }
        return;
      }
      if (openIdRef.current === message.message_id) {
        setDialogError(inboxError(error));
        if (!historyVisible) watchReplies(message.message_id);
      }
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
        setReplies(null);
        setRepliesError("");
        clearDraft();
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
  const selected = openId == null || !messages
    ? null
    : messages.find((item) => item.message_id === openId) ?? null;

  return (
    <div className="space-y-4">
      <div className="max-w-xs">
        <AppSelect
          label="Status"
          value={filter}
          disabled={busy}
          onChange={(value) => {
            if (sending.current || !isFilter(value) || value === filter) return;
            setFilter(value);
            setNotice(null);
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
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(16rem,38%)_minmax(0,1fr)]">
          <ul
            aria-label="Contact messages"
            className={`min-w-0 overflow-hidden rounded-xl border border-[var(--cg-border)] bg-white shadow-sm ${selected ? "max-lg:hidden" : ""}`}
          >
            {messages.map((message) => {
              const current = selected?.message_id === message.message_id;
              return (
                <li key={message.message_id} className="border-b border-[var(--cg-border)] last:border-b-0">
                  <button
                    id={`admin-message-${message.message_id}`}
                    type="button"
                    aria-current={current ? "true" : undefined}
                    onClick={() => selectMessage(message.message_id)}
                    className={`flex w-full min-w-0 flex-col gap-1 px-3 py-2.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--cg-primary-dark)] ${current ? "bg-[var(--cg-background)] shadow-[inset_3px_0_0_var(--cg-primary)]" : "hover:bg-[var(--cg-background)]"}`}
                  >
                    <span className="flex min-w-0 items-baseline justify-between gap-3">
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{message.name}</span>
                      <time className="shrink-0 text-xs text-[var(--cg-muted)]" dateTime={message.created_at}>
                        {formatListDate(message.created_at)}
                      </time>
                    </span>
                    <span className="flex min-w-0 items-center justify-between gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm text-[var(--cg-muted)]">{messagePreview(message.message)}</span>
                      <AdminStatusBadge status={message.status} />
                    </span>
                    {message.email_status === "failed" && <EmailState status="failed" />}
                  </button>
                </li>
              );
            })}
          </ul>

          <section
            id="admin-message-detail"
            aria-label={selected ? `Message from ${selected.name}` : "Selected message"}
            className={`min-w-0 rounded-xl border border-[var(--cg-border)] bg-white p-4 shadow-sm md:p-5 ${selected ? "lg:sticky lg:top-24" : "max-lg:hidden lg:flex lg:min-h-72 lg:items-center lg:justify-center"}`}
          >
            {selected ? (
              <>
                <button
                  id="admin-message-back"
                  type="button"
                  className="mb-3 inline-flex items-center gap-1 rounded-sm text-sm font-semibold text-[var(--cg-primary-dark)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cg-primary-dark)] lg:hidden"
                  onClick={clearSelection}
                >
                  <ArrowLeft size={16} aria-hidden="true" />
                  All messages
                </button>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="break-words text-lg font-semibold leading-6">{selected.name}</h2>
                    <p className="text-sm break-all text-[var(--cg-muted)]">{selected.email}</p>
                    <p className="mt-1 text-sm text-[var(--cg-muted)]">
                      {contactRoles[selected.role]}
                      {" · "}
                      <time dateTime={selected.created_at}>{formatStamp(selected.created_at)}</time>
                    </p>
                  </div>
                  <AdminStatusBadge status={selected.status} />
                </div>
                <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-[var(--cg-muted)]">
                  Notification email
                  <EmailState status={selected.email_status} />
                </p>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-6 [overflow-wrap:anywhere]">{selected.message}</p>
                <div className="mt-4 border-t border-[var(--cg-border)] pt-4">
                  <h3 className="text-sm font-semibold text-[var(--cg-primary-dark)]">Reply history</h3>
                  <ReplyHistory
                    replies={replies}
                    error={repliesError}
                    onRetry={() => watchReplies(selected.message_id)}
                  />
                </div>
                {selected.status !== "closed" && (
                  <div key={selected.message_id} className="mt-4 border-t border-[var(--cg-border)] pt-4">
                    <AppTextarea
                      label="Reply"
                      name={`reply-${selected.message_id}`}
                      rows={5}
                      value={replyText}
                      onChange={(value) => {
                        draftFor.current = selected.message_id;
                        draftRef.current = value;
                        setReplyText(value);
                        setDialogError("");
                      }}
                      helper={`Send a reply to ${selected.name} (${selected.email}).`}
                      error={closeTarget ? undefined : dialogError}
                      disabled={busy}
                      required
                    />
                    <div className="mt-3 flex flex-wrap gap-2">
                      <AppButton isDisabled={busy} onPress={() => void sendReply()}>
                        <Mail size={16} aria-hidden="true" />
                        {busy && !closeTarget ? "Sending reply..." : "Send reply"}
                      </AppButton>
                      <AppButton variant="secondary" isDisabled={busy} onPress={() => openClose(selected)}>
                        Close message
                      </AppButton>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col items-center gap-2 px-4 py-8 text-center text-sm text-[var(--cg-muted)]">
                <Mail size={22} className="text-[var(--cg-primary)]" aria-hidden="true" />
                <p>Select a message to read it and reply.</p>
              </div>
            )}
          </section>
        </div>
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
