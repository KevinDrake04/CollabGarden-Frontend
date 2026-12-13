import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { ArrowLeft } from "lucide-react";
import { AppButton, AppNotice, EmptyState, LoadingSkeleton } from "../../components";
import { loadCounties, readCounties } from "../../api/directory";

export type ProfileLoadStatus = "loading" | "ready" | "error" | "missing";

export function parseProfileId(value: string | undefined) {
  if (!value || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) return null;
  return id;
}

export function isAbortError(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

export function useProfileCounties(profileId: number | null, retry: number) {
  const [counties, setCounties] = useState(() => readCounties()?.value ?? []);
  useEffect(() => {
    if (profileId == null) return;
    let active = true;
    void loadCounties().then((options) => {
      if (active) setCounties(options);
    }).catch(() => {});
    return () => { active = false; };
  }, [profileId, retry]);
  return counties;
}

export function ProfilePage({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl flex-1 space-y-6 px-4 py-8 text-[var(--cg-text)] md:px-8 md:py-12">
      {children}
    </div>
  );
}

const profileReturnPaths = new Set([
  "/",
  "/discover",
  "/campaigns",
  "/campaigns/new",
  "/dashboard/creator",
  "/dashboard/creator/opportunities",
  "/dashboard/creator/deliverables",
  "/dashboard/creator/account",
  "/dashboard/business",
  "/dashboard/business/campaigns",
  "/dashboard/business/review",
  "/dashboard/business/account",
  "/dashboard/admin",
  "/dashboard/admin/approvals",
  "/dashboard/admin/accounts",
  "/dashboard/admin/founding-members",
  "/dashboard/admin/campaigns",
  "/dashboard/admin/messages",
]);

function allowedProfileReturn(pathname: string) {
  return profileReturnPaths.has(pathname) || /^\/campaigns\/\d+\/edit$/.test(pathname);
}

// Trust only an explicit same-app return path. A direct profile visit has no
// state and uses the caller's fallback, which is Discover.
export function profileReturnPath(candidate: unknown) {
  if (typeof candidate !== "string" || candidate.length === 0 || candidate.length > 2048) return null;
  if (!candidate.startsWith("/") || candidate.startsWith("//")) return null;
  if (candidate.includes("\\") || candidate.includes("://")) return null;
  if (/[\u0000-\u001F\u007F]/.test(candidate)) return null;
  let url: URL;
  try {
    url = new URL(candidate, "http://collabgarden.local");
  } catch {
    return null;
  }
  if (url.origin !== "http://collabgarden.local" || url.username || url.password) return null;
  if (!url.pathname.startsWith("/") || url.pathname.includes("//") || url.pathname.includes("..") || url.pathname.includes("%")) {
    return null;
  }
  if (!allowedProfileReturn(url.pathname)) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

function returnCandidate(state: unknown) {
  if (!state || typeof state !== "object") return null;
  if ("returnTo" in state) return profileReturnPath(state.returnTo);
  if ("discoverFrom" in state) return profileReturnPath(state.discoverFrom);
  return null;
}

export function profileReturnState(path: string) {
  const safe = profileReturnPath(path);
  return safe ? { returnTo: safe } : undefined;
}

export function profileReturnFromLocation(location: { pathname: string; search: string; hash: string }) {
  return profileReturnState(`${location.pathname}${location.search}${location.hash}`);
}

export function useDiscoverReturn(fallback: string) {
  const { state } = useLocation();
  return returnCandidate(state) ?? fallback;
}

export function profileReturnLabel(to: string) {
  const path = to.split(/[?#]/, 1)[0];
  if (path === "/") return "Back to home";
  if (path === "/discover") return to.includes("type=campaign") ? "Back to campaigns" : "Back to Discover";
  if (path === "/campaigns") return "Back to campaigns";
  if (path === "/campaigns/new" || /^\/campaigns\/\d+\/edit$/.test(path)) return "Back to campaign";
  if (path === "/dashboard/creator") return "Back to dashboard";
  if (path === "/dashboard/creator/opportunities") return "Back to opportunities";
  if (path === "/dashboard/creator/deliverables") return "Back to deliverables";
  if (path === "/dashboard/creator/account") return "Back to account";
  if (path === "/dashboard/business") return "Back to dashboard";
  if (path === "/dashboard/business/campaigns") return "Back to campaigns";
  if (path === "/dashboard/business/review") return "Back to review";
  if (path === "/dashboard/business/account") return "Back to account";
  if (path.startsWith("/dashboard/admin")) return "Back to admin";
  return "Back";
}

export function BackToDiscover({ to }: { to: string }) {
  return (
    <Link
      to={to}
      className="cg-focus inline-flex w-fit items-center gap-1.5 rounded-sm text-sm font-semibold text-[var(--cg-primary-dark)] no-underline"
    >
      <ArrowLeft size={16} aria-hidden="true" />
      {profileReturnLabel(to)}
    </Link>
  );
}

export function ProfileStatus({
  status,
  loadingLabel,
  errorMessage,
  missingTitle,
  missingDescription,
  discoverTo,
  onRetry,
}: {
  status: Exclude<ProfileLoadStatus, "ready">;
  loadingLabel: string;
  errorMessage: string;
  missingTitle: string;
  missingDescription: string;
  discoverTo: string;
  onRetry: () => void;
}) {
  if (status === "loading") {
    return (
      <div className="space-y-4" aria-label={loadingLabel}>
        <LoadingSkeleton lines={4} />
        <LoadingSkeleton lines={3} />
      </div>
    );
  }

  if (status === "error") {
    return (
      <div role="alert" className="space-y-3">
        <AppNotice tone="error" message={errorMessage} />
        <AppButton variant="secondary" onPress={onRetry}>
          Try again
        </AppButton>
      </div>
    );
  }

  return (
    <EmptyState
      title={missingTitle}
      description={missingDescription}
      action={<BackToDiscover to={discoverTo} />}
    />
  );
}
