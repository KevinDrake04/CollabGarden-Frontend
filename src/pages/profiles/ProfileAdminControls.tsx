import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Ban, CheckCircle, RotateCcw, ShieldCheck, type LucideIcon } from "lucide-react";
import {
  AdminApiError,
  isAbort,
  listAccounts,
  setAccountStatus,
  type AccountStatus,
  type AccountSummary,
  type AccountType,
} from "../../api/admin";
import {
  AdminStatusBadge,
  AppButton,
  AppNotice,
  ConfirmDialog,
  adminStatusLabel,
} from "../../components";
import {
  expireSession,
  isCurrentSession,
  readSession,
  useLiveSession,
  verifySession,
  type Session,
} from "../auth/session";
import { useVisibleRefresh } from "../../utils/useVisibleRefresh";

const statuses: AccountStatus[] = ["pending", "approved", "suspended"];

const manageLinkClass = "inline-flex min-h-8 items-center rounded-sm text-sm font-semibold text-[var(--cg-primary-dark)] no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cg-primary-dark)]";

type Notice = { tone: "success" | "error"; message: string };

type Shown = {
  tokenKey: string;
  accountType: AccountType;
  accountId: number;
};

type View =
  | { phase: "hidden" }
  | (Shown & { phase: "loading" })
  | (Shown & { phase: "missing" })
  | (Shown & { phase: "error"; message: string })
  | (Shown & { phase: "ready"; account: AccountSummary });

type Action = {
  label: "Approve" | "Suspend" | "Restore";
  title: string;
  description: string;
  variant: "primary" | "secondary" | "destructive";
  icon: LucideIcon;
};

function sessionKey(session: Session) {
  return `${session.userId}:${session.role}:${session.accessToken}`;
}

function sameAccount(account: AccountSummary, type: AccountType, id: number) {
  return account.account_type === type && account.account_id === id;
}

function choices(status: AccountStatus): AccountStatus[] {
  if (status === "pending") return ["approved", "suspended"];
  if (status === "approved") return ["suspended"];
  return ["approved"];
}

function actionFor(current: AccountStatus, next: AccountStatus, name: string): Action {
  if (next === "suspended") {
    return {
      label: "Suspend",
      title: "Suspend account",
      description: `Suspend ${name}? Their status will become suspended.`,
      variant: "destructive",
      icon: Ban,
    };
  }
  if (current === "suspended") {
    return {
      label: "Restore",
      title: "Restore account",
      description: `Restore ${name}? Their status will become approved.`,
      variant: "secondary",
      icon: RotateCcw,
    };
  }
  return {
    label: "Approve",
    title: "Approve account",
    description: `Approve ${name}? Their status will become approved.`,
    variant: "primary",
    icon: CheckCircle,
  };
}

function accountLabel(accountName: string, profileName: string) {
  return accountName.trim() || profileName.trim() || "this account";
}

// Status is the only filter, and each response is the whole list rather than a page.
async function findAccount(token: string, type: AccountType, id: number, signal: AbortSignal) {
  const lists = await Promise.all(statuses.map((status) => listAccounts(token, status, signal)));
  const matches = lists.flat().filter((account) => sameAccount(account, type, id));
  if (matches.length === 0) return null;
  if (matches.some((account) => account.status !== matches[0].status)) {
    throw new AdminApiError(0, "This account was returned with conflicting statuses.");
  }
  return matches[0];
}

export function ProfileAdminControls({
  accountType,
  accountId,
  accountName,
}: {
  accountType: AccountType;
  accountId: number;
  accountName: string;
}) {
  const session = useLiveSession();
  const key = session ? sessionKey(session) : "";
  const validId = Number.isSafeInteger(accountId) && accountId > 0;
  const [view, setView] = useState<View>({ phase: "hidden" });
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState<AccountStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const sending = useRef(false);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  useEffect(() => {
    const gen = ++generation.current;
    const controller = new AbortController();
    const type = accountType;
    const id = accountId;
    sending.current = false;
    setBusy(false);
    setPending(null);
    setNotice(null);

    function live() {
      return generation.current === gen;
    }

    // Account status is private. Read it only after /auth/me confirms an administrator.
    if (!validId || !readSession()) {
      setView({ phase: "hidden" });
      return () => {
        generation.current += 1;
        controller.abort();
      };
    }

    async function load() {
      try {
        const verified = await verifySession(controller.signal);
        if (!live()) return;
        const admin = verified
          && verified.session.role === "admin"
          && verified.account.role === "admin"
          && isCurrentSession(verified.session)
          && verified.session.accessToken.trim()
          ? verified.session
          : null;
        if (!admin) {
          setView({ phase: "hidden" });
          return;
        }
        const shown = { tokenKey: sessionKey(admin), accountType: type, accountId: id };
        setView({ phase: "loading", ...shown });
        const account = await findAccount(admin.accessToken, type, id, controller.signal);
        if (!live() || !isCurrentSession(admin)) return;
        setView(account && sameAccount(account, type, id)
          ? { phase: "ready", ...shown, account }
          : { phase: "missing", ...shown });
      } catch (error) {
        if (!live() || isAbort(error) || controller.signal.aborted) return;
        if (error instanceof AdminApiError && error.status === 401) {
          expireSession();
          setView({ phase: "hidden" });
          return;
        }
        if (!(error instanceof AdminApiError) || error.status === 403) {
          setView({ phase: "hidden" });
          return;
        }
        const current = readSession();
        if (!current || current.role !== "admin" || !isCurrentSession(current)) {
          setView({ phase: "hidden" });
          return;
        }
        setView({
          phase: "error",
          tokenKey: sessionKey(current),
          accountType: type,
          accountId: id,
          message: error.message || "Couldn't load this account status.",
        });
      }
    }

    void load();
    return () => {
      generation.current += 1;
      controller.abort();
    };
  }, [validId, accountType, accountId, key, attempt]);

  const shown = view.phase !== "hidden"
    && session?.role === "admin"
    && view.tokenKey === key
    && view.accountType === accountType
    && view.accountId === accountId
    ? view
    : null;
  const account = shown?.phase === "ready" ? shown.account : null;
  const name = accountLabel(account?.name ?? "", accountName);
  const pendingAction = account && pending && choices(account.status).includes(pending)
    ? actionFor(account.status, pending, name)
    : null;

  useVisibleRefresh(async (signal) => {
    if (sending.current || pendingRef.current != null) return;
    const stored = readSession();
    if (!stored || stored.role !== "admin" || !isCurrentSession(stored) || !stored.accessToken.trim()) return;
    const seen = generation.current;
    try {
      const next = await findAccount(stored.accessToken, accountType, accountId, signal);
      if (signal.aborted || seen !== generation.current || sending.current || pendingRef.current != null) return;
      const scope = { tokenKey: sessionKey(stored), accountType, accountId };
      setView(next && sameAccount(next, accountType, accountId)
        ? { phase: "ready", ...scope, account: next }
        : { phase: "missing", ...scope });
    } catch (error: unknown) {
      if (signal.aborted || seen !== generation.current) return;
      if (error instanceof AdminApiError && error.status === 401) expireSession();
    }
  }, shown?.phase === "ready" && !busy && pending == null);

  function ask(status: AccountStatus) {
    if (sending.current || busy || !account || !choices(account.status).includes(status)) return;
    setNotice(null);
    setPending(status);
  }

  async function commit() {
    if (sending.current || !account || !pending || !choices(account.status).includes(pending)) return;
    const stored = readSession();
    if (
      !stored
      || stored.role !== "admin"
      || sessionKey(stored) !== key
      || !isCurrentSession(stored)
      || !stored.accessToken.trim()
      || !sameAccount(account, accountType, accountId)
    ) {
      setNotice({
        tone: "error",
        message: "An administrator session is required before this change can be sent.",
      });
      setPending(null);
      return;
    }
    const current: Session = stored;

    const gen = generation.current;
    const type = accountType;
    const id = accountId;
    const nextStatus = pending;
    const target = account;
    sending.current = true;
    setBusy(true);
    setNotice(null);
    const controller = new AbortController();

    // A newer profile or session makes this result belong somewhere else.
    function live() {
      return generation.current === gen && isCurrentSession(current);
    }

    try {
      if (!live()) return;
      await setAccountStatus(current.accessToken, target, nextStatus);
      if (!live()) return;
      const refreshed = await findAccount(current.accessToken, type, id, controller.signal);
      if (!live()) return;
      const confirmed = refreshed && sameAccount(refreshed, type, id) && refreshed.status === nextStatus
        ? refreshed
        : null;
      const scope = { tokenKey: sessionKey(current), accountType: type, accountId: id };
      if (!confirmed) {
        setView(refreshed && sameAccount(refreshed, type, id)
          ? { phase: "ready", ...scope, account: refreshed }
          : { phase: "missing", ...scope });
        setNotice({ tone: "error", message: "The account status could not be confirmed." });
        setPending(null);
        return;
      }
      setView({ phase: "ready", ...scope, account: confirmed });
      setNotice({
        tone: "success",
        message: `${accountLabel(confirmed.name, accountName)} is now ${adminStatusLabel(confirmed.status).toLowerCase()}.`,
      });
      setPending(null);
    } catch (error) {
      if (!live() || isAbort(error) || controller.signal.aborted) return;
      if (error instanceof AdminApiError && error.status === 401) {
        expireSession(current);
        setPending(null);
        setView({ phase: "hidden" });
        return;
      }
      setNotice({
        tone: "error",
        message: error instanceof AdminApiError && error.message
          ? error.message
          : "The account could not be updated.",
      });
      setPending(null);
    } finally {
      if (generation.current === gen) {
        sending.current = false;
        setBusy(false);
      }
    }
  }

  if (!shown) return null;

  return (
    <>
      <section
        aria-labelledby="profile-admin-controls-heading"
        aria-busy={shown.phase === "loading" || busy}
        className="rounded-2xl border border-[var(--cg-border)] bg-white px-4 py-3 shadow-sm md:px-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <ShieldCheck size={18} className="shrink-0 text-[var(--cg-primary)]" aria-hidden="true" />
            <h2
              id="profile-admin-controls-heading"
              className="text-sm font-semibold text-[var(--cg-primary-dark)]"
            >
              Admin controls
            </h2>
            {account && <AdminStatusBadge status={account.status} />}
            {shown.phase === "loading" && (
              <span className="text-sm text-[var(--cg-muted)]">Loading account status...</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {account && choices(account.status).map((status) => {
              const action = actionFor(account.status, status, name);
              const Icon = action.icon;
              return (
                <AppButton
                  key={status}
                  size="sm"
                  variant={action.variant}
                  isDisabled={busy}
                  aria-label={`${action.label} ${name}`}
                  onPress={() => ask(status)}
                >
                  <Icon aria-hidden="true" className="size-4!" />
                  {action.label}
                </AppButton>
              );
            })}
            <Link to="/dashboard/admin/accounts" className={manageLinkClass}>
              Manage account
            </Link>
          </div>
        </div>
        {shown.phase === "missing" && (
          <p className="mt-3 mb-0 text-sm text-[var(--cg-muted)]">
            This profile is not in the administrator account lists.
          </p>
        )}
        {shown.phase === "error" && (
          <div className="mt-3 space-y-3">
            <AppNotice tone="error" message={shown.message} />
            <AppButton variant="secondary" size="sm" isDisabled={busy} onPress={() => setAttempt((value) => value + 1)}>
              Try again
            </AppButton>
          </div>
        )}
        {notice && (
          <div className="mt-3">
            <AppNotice tone={notice.tone} message={notice.message} onClose={() => setNotice(null)} />
          </div>
        )}
      </section>
      {pendingAction && (
        <ConfirmDialog
          open
          title={pendingAction.title}
          description={pendingAction.description}
          confirmLabel={pendingAction.label}
          confirmVariant={pendingAction.variant}
          confirmDisabled={busy}
          onClose={() => {
            if (!busy) setPending(null);
          }}
          onConfirm={() => void commit()}
        />
      )}
    </>
  );
}
