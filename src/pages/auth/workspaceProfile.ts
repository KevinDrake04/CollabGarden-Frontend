import { useEffect, useState, useSyncExternalStore } from "react";
import { useLocation } from "react-router";
import type { AccountProfile } from "../../api/auth";
import { getOwnBusinessProfile, type BusinessProfile } from "../../api/businessProfile";
import { getOwnCreatorProfile, type CreatorProfile } from "../../api/creatorProfile";
import { isFresh, loadBusiness, loadCreator, readBusiness, readCreator } from "../../api/directory";
import { profileImageUrl } from "../../api/profileRequest";
import { isCurrentSession, sameSessionIdentity, watchSession, type Session } from "./session";

type OwnProfiles = { creator: CreatorProfile; business: BusinessProfile };
type ProfileRole = keyof OwnProfiles;
type ProfileEntries = {
  [Role in ProfileRole]: { value?: OwnProfiles[Role] | null; request?: Promise<OwnProfiles[Role]> };
};
type ProfileScope = { session: Session; entries: ProfileEntries; controller: AbortController };

const readOwnProfile: { [Role in ProfileRole]: (token: string, signal: AbortSignal) => Promise<OwnProfiles[Role]> } = {
  creator: getOwnCreatorProfile,
  business: getOwnBusinessProfile,
};

let scope: ProfileScope | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function notify() {
  for (const listener of listeners) listener();
}

watchSession(() => {
  if (!scope || isCurrentSession(scope.session)) return;
  scope.controller.abort();
  scope = null;
  notify();
});

export async function loadOwnProfile<Role extends ProfileRole>(session: Session, role: Role, force = false) {
  if (!isCurrentSession(session) || session.role !== role) throw new DOMException("The account changed.", "AbortError");
  if (!scope || !sameSessionIdentity(scope.session, session)) {
    scope?.controller.abort();
    scope = { session, entries: { creator: {}, business: {} }, controller: new AbortController() };
  }
  const current = scope;
  const entry = current.entries[role];
  if (entry.request) return entry.request;
  if (entry.value && !force) return entry.value;

  const previous = entry.value;
  const request = readOwnProfile[role](session.accessToken, current.controller.signal)
    .then((profile) => {
      if (scope === current && entry.value === previous) {
        entry.value = profile;
        notify();
      }
      return profile;
    })
    .catch((error: unknown) => {
      if (scope === current && entry.value === undefined) {
        entry.value = null;
        notify();
      }
      throw error;
    })
    .finally(() => { entry.request = undefined; });
  entry.request = request;
  return request;
}

export function publishOwnProfile<Role extends ProfileRole>(session: Session, role: Role, profile: OwnProfiles[Role]) {
  if (!scope || session.role !== role || !sameSessionIdentity(scope.session, session) || !isCurrentSession(session)) return;
  scope.entries[role].value = profile;
  notify();
}

export async function resolveCreatorId(session: Session, creatorId: number | null) {
  return creatorId ?? (await loadOwnProfile(session, "creator")).creator_id;
}

export function useOwnProfile<Role extends ProfileRole>(session: Session | null, role: Role) {
  const { pathname } = useLocation();
  const profile = useSyncExternalStore(subscribe, () => scope && sameSessionIdentity(scope.session, session)
    ? scope.entries[role].value : undefined);

  useEffect(() => {
    if (session) void loadOwnProfile(session, role).catch(() => {});
  }, [session, role, pathname]);

  return profile;
}

type WorkspaceProfile = { name: string; imageUrl: string | null; description: string | null };

export function useWorkspaceProfile(
  session: Session | null,
  account: AccountProfile | null,
  businessId: number | null = null,
  ownBusiness?: BusinessProfile | null,
) {
  const { pathname } = useLocation();
  const creator = useOwnProfile(account?.role === "creator" ? session : null, "creator");
  const creatorId = account?.creatorId ?? null;
  const ownCreator = creator && (creatorId == null || creator.creator_id === creatorId) ? creator : null;
  const selectedBusiness = ownBusiness && ownBusiness.business_id === businessId ? ownBusiness : null;
  const publicCreatorId = account?.role === "creator" && creator !== undefined && !ownCreator ? creatorId : null;
  const publicBusinessId = account?.role === "business" && ownBusiness !== undefined && !selectedBusiness ? businessId : null;
  const [listed, setListed] = useState<{ session: Session; id: number; profile: WorkspaceProfile } | null>(null);
  const publicId = publicCreatorId ?? publicBusinessId;

  useEffect(() => {
    if (!session || publicId == null) return;
    let current = true;

    async function loadPublicProfile() {
      if (publicCreatorId != null) {
        const saved = readCreator(publicCreatorId);
        const { creator } = saved && isFresh(saved.savedAt) ? saved : await loadCreator(publicCreatorId);
        if (creator.creator_id === publicCreatorId) {
          return { name: creator.display_name, imageUrl: profileImageUrl(creator.photo_url), description: creator.bio };
        }
      } else if (publicBusinessId != null) {
        const saved = readBusiness(publicBusinessId);
        const { business } = saved && isFresh(saved.savedAt) ? saved : await loadBusiness(publicBusinessId);
        if (business.business_id === publicBusinessId) {
          return { name: business.name, imageUrl: profileImageUrl(business.logo_url), description: business.description };
        }
      }
      return null;
    }

    void loadPublicProfile().then((profile) => {
      if (profile && current && isCurrentSession(session)) setListed({ session, id: publicId, profile });
    }).catch(() => {});
    return () => { current = false; };
  }, [session, publicId, publicCreatorId, publicBusinessId, pathname]);

  if (ownCreator) return { name: ownCreator.display_name, imageUrl: ownCreator.photo_url, description: ownCreator.bio };
  if (selectedBusiness) return { name: selectedBusiness.name, imageUrl: selectedBusiness.logo_url, description: selectedBusiness.description };
  return listed && listed.id === publicId && sameSessionIdentity(listed.session, session) ? listed.profile : null;
}
