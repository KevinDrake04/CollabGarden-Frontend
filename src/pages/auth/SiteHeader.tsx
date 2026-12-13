import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { PublicNavbar, type NavItem } from "../../components";
import {
  accountBusinessIds,
  selectedBusinessId,
  businessSearch,
} from "../dashboard/shared/selectedBusiness";
import { isRoleProtectedPath, onboardingPath, refreshSession, useLiveSession, useVerifiedAccount, type Session } from "./session";
import { useOwnProfile, useWorkspaceProfile } from "./workspaceProfile";
import { RoleSelectModal } from "./RoleSelectModal";

type PageLocation = { pathname: string; search: string };

function onBusinessCampaigns(location: PageLocation) {
  return location.pathname === "/dashboard/business/campaigns"
    || location.pathname === "/campaigns/new"
    || /^\/campaigns\/\d+\/edit$/.test(location.pathname);
}

function discoverType(search: string) {
  return new URLSearchParams(search).get("type");
}

function onCreatorDirectory(location: PageLocation) {
  return location.pathname.startsWith("/creators/")
    || (location.pathname === "/discover" && discoverType(location.search) === "creator");
}

function onBusinessDirectory(location: PageLocation) {
  const type = discoverType(location.search);
  return location.pathname.startsWith("/businesses/")
    || (location.pathname === "/discover" && type !== "creator" && type !== "campaign");
}

function onPublicDiscover(location: PageLocation) {
  return location.pathname === "/discover" && discoverType(location.search) !== "campaign";
}

function onPublicCampaigns(location: PageLocation) {
  return location.pathname === "/discover" && discoverType(location.search) === "campaign";
}

const signedOutLinks: NavItem[] = [
  { label: "Home", to: "/", end: true },
  { label: "Discover", to: "/discover", isCurrent: onPublicDiscover },
  { label: "Campaigns", to: "/discover?type=campaign", isCurrent: onPublicCampaigns },
];

function workspaceLinks(session: Session, businessId: number | null): NavItem[] {
  if (session.needsOnboarding) {
    return [
      { label: "Finish setup", to: onboardingPath, end: true },
      ...signedOutLinks,
    ];
  }

  if (session.role === "business") {
    const query = businessSearch(businessId);
    return [
      { label: "Overview", to: `/dashboard/business${query}`, end: true },
      {
        label: "My Campaigns",
        to: `/dashboard/business/campaigns${query}`,
        isCurrent: onBusinessCampaigns,
      },
      {
        label: "Discover Creators",
        to: "/discover?type=creator",
        isCurrent: onCreatorDirectory,
      },
      { label: "Collaborations", to: `/dashboard/business/review${query}`, end: true },
      { label: "Account", to: `/dashboard/business/account${query}`, end: true },
    ];
  }

  if (session.role === "creator") {
    return [
      { label: "Overview", to: "/dashboard/creator", end: true },
      { label: "Opportunities", to: "/dashboard/creator/opportunities", end: true },
      {
        label: "Discover Businesses",
        to: "/discover",
        isCurrent: onBusinessDirectory,
      },
      { label: "My Deliverables", to: "/dashboard/creator/deliverables", end: true },
      { label: "Account", to: "/dashboard/creator/account", end: true },
    ];
  }

  return [
    { label: "Overview", to: "/dashboard/admin", end: true },
    { label: "Approvals", to: "/dashboard/admin/approvals", end: true },
    { label: "Accounts", to: "/dashboard/admin/accounts", end: true },
    { label: "Waitlist", to: "/dashboard/admin/founding-members", end: true },
    { label: "All campaigns", to: "/dashboard/admin/campaigns", end: true },
    { label: "Messages", to: "/dashboard/admin/messages", end: true },
  ];
}

export function SiteHeader() {
  const session = useLiveSession();
  const account = useVerifiedAccount(session);
  const { pathname, search } = useLocation();
  const ownBusiness = useOwnProfile(account?.role === "business" ? session : null, "business");
  const ids = session?.role === "business" ? accountBusinessIds(session, ownBusiness?.business_id) : [];
  const businessId = session?.role === "business"
    ? selectedBusinessId(session.userId, new URLSearchParams(search).get("business"), ids, ownBusiness?.business_id ?? session.businessId)
    : null;
  const profile = useWorkspaceProfile(session, account, businessId, ownBusiness);
  const verifiedName = account?.role !== "business" || account.businessId === businessId || ids.length < 2
    ? account?.displayName : undefined;
  const accountPath = session?.role === "business" ? `/dashboard/business/account${businessSearch(businessId)}`
    : session?.role === "creator" ? "/dashboard/creator/account" : undefined;
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const pageVerifiesAccount = isRoleProtectedPath(pathname) || pathname === onboardingPath;

  useEffect(() => {
    if (pageVerifiesAccount) return;
    const controller = new AbortController();
    refreshSession(controller.signal).catch(() => {
      // A 401 clears the stored session and marks it expired. Other failures leave it in place.
    });
    return () => controller.abort();
  }, [pageVerifiesAccount]);

  return (
    <>
      <header className="site-header">
        <PublicNavbar
          links={session ? workspaceLinks(session, businessId) : signedOutLinks}
          navLabel={session ? "Workspace" : "Public"}
          identity={account?.email || session?.email}
          identityName={profile?.name.trim() || verifiedName || undefined}
          identityImage={profile?.imageUrl || undefined}
          identityTo={accountPath}
          account={session ? { label: "Log out", to: "/logout" } : { label: "Log in", to: "/login" }}
          action={
            session
              ? undefined
              : {
                  label: "Sign up",
                  to: "/signup",
                  expanded: roleModalOpen,
                  onPress: () => setRoleModalOpen(true),
                }
          }
        />
      </header>
      <RoleSelectModal open={roleModalOpen} onClose={() => setRoleModalOpen(false)} />
    </>
  );
}
