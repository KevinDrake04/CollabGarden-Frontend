import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { Chip } from "@heroui/react";
import { Pencil } from "lucide-react";
import { AppAvatar, AppButton, AppNotice, CreatorProfileLinks } from "../../../components";
import {
  saveCreatorProfile,
  type CreatorProfile,
  type CreatorProfileUpdate,
  type CreatorSamplePostEdit,
  type CreatorSave,
} from "../../../api/creatorProfile";
import { ApiError, countyNameForId, loadCreator, loadCounties, readCounties } from "../../../api/directory";
import { isPublicHttpUrl } from "../../../utils/profileUrl";
import { ProfileRequestError } from "../../../api/profileRequest";
import { expireSession, isCurrentSession, type Session } from "../../auth/session";
import { loadOwnProfile, publishOwnProfile, readCachedOwnProfile } from "../../auth/workspaceProfile";
import { profileReturnFromLocation } from "../../profiles/ProfileChrome";
import { CreatorProfileForm } from "./CreatorProfileForm";
import { useProfileSave } from "../shared/useProfileSave";
import { useVisibleRefresh } from "../../../utils/useVisibleRefresh";
import {
  AccountCheck,
  AccountField,
  textLinkClass,
  titleClass,
  useWorkspaceSession,
  WorkspaceAccess,
} from "../shared/workspaceSession";

const panelClass = "w-full max-w-3xl rounded-2xl border border-[var(--cg-border)] bg-white p-5 shadow-sm sm:p-6";

export default function CreatorAccountPage() {
  const { session, account, accountState, accountError, retry } = useWorkspaceSession();
  if (!session || session.role !== "creator") {
    return (
      <WorkspaceAccess
        title="Account"
        role="creator"
        session={session}
        from="/dashboard/creator/account"
        signedOut="Sign in with a creator account to see your account."
      />
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <h1 className={titleClass}>Account</h1>
      <AccountCheck state={accountState} message={accountError} onRetry={retry} />
      {accountState === "ready" && account && (
        <CreatorAccount
          key={JSON.stringify([session.userId, session.accessToken])}
          session={session}
          accountName={account.displayName}
          creatorId={account.creatorId}
        />
      )}
    </div>
  );
}

function CreatorAccount({ session, accountName, creatorId }: { session: Session; accountName: string | null; creatorId: number | null }) {
  const location = useLocation();
  const token = session.accessToken;
  const [profile, setProfile] = useState<CreatorProfile | null>(() => {
    const cached = readCachedOwnProfile(session, "creator");
    return cached && (creatorId == null || cached.creator_id === creatorId) ? cached : null;
  });
  const [counties, setCounties] = useState(() => readCounties()?.value ?? []);
  const [publiclyListed, setPubliclyListed] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState("");
  const [checking, setChecking] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState(false);
  const editingRef = useRef(editing);
  const savedRevision = useRef(0);
  editingRef.current = editing;
  const save = useProfileSave<CreatorSave["saved"]>(session, null, ({ profile: saved }, complete) => {
    savedRevision.current += 1;
    setProfile(saved);
    publishOwnProfile(session, "creator", saved);
    if (complete) {
      setEditing(false);
      setNotice(true);
    }
  });

  useEffect(() => {
    setChecking(true);
    setLoadError("");
    setEditing(false);
    setNotice(false);
    const controller = new AbortController();
    const { signal } = controller;
    void loadCounties().then((options) => {
      if (!signal.aborted && isCurrentSession(session)) setCounties(options);
    }).catch(() => {});
    void loadOwnProfile(session, "creator", attempt > 0).then((own) => {
      if (signal.aborted || !isCurrentSession(session)) return;
      if (creatorId != null && own.creator_id !== creatorId) {
        setProfile(null);
        setLoadError("Couldn't verify your creator profile. Please try again.");
        return;
      }
      setProfile(own);
    }).catch((error: unknown) => {
      if (signal.aborted || !isCurrentSession(session)) return;
      if (error instanceof ProfileRequestError && error.status === 401) {
        expireSession(session);
        return;
      }
      if (error instanceof ProfileRequestError && error.status === 404) setProfile(null);
      setLoadError("Couldn't load your creator profile. Please try again.");
    }).finally(() => {
      if (!signal.aborted && isCurrentSession(session)) setChecking(false);
    });
    return () => controller.abort();
  }, [token, attempt, creatorId]);

  useVisibleRefresh(async (signal) => {
    if (editingRef.current || !profile) return;
    const seen = savedRevision.current;
    try {
      const own = await loadOwnProfile(session, "creator", true);
      if (signal.aborted || !isCurrentSession(session) || editingRef.current || seen !== savedRevision.current) return;
      if (creatorId != null && own.creator_id !== creatorId) return;
      setProfile(own);
    } catch (error: unknown) {
      if (error instanceof ProfileRequestError && error.status === 401) expireSession(session);
    }
  }, profile != null && !editing);

  const publicId = profile?.status === "approved" ? profile.creator_id : null;
  useEffect(() => {
    setPubliclyListed(null);
    if (publicId == null) return;
    const controller = new AbortController();
    const { signal } = controller;
    void loadCreator(publicId).then(() => {
      if (!signal.aborted && isCurrentSession(session)) setPubliclyListed(true);
    }).catch((error: unknown) => {
      if (!signal.aborted && isCurrentSession(session) && error instanceof ApiError && error.status === 404) {
        setPubliclyListed(false);
      }
    });
    return () => controller.abort();
  }, [publicId]);

  async function onSave(update: Partial<CreatorProfileUpdate>, posts: CreatorSamplePostEdit[], photo: File | null) {
    if (profile) return save((signal) => saveCreatorProfile(token, profile, update, posts, photo, signal));
  }

  const displayName = profile?.display_name || accountName;
  const county = profile ? countyNameForId(profile.county_id, counties) : "";

  return (
    <>
      {!profile && !loadError && (
        <p className="text-sm text-[var(--cg-muted)]">Loading account details...</p>
      )}
      {loadError && (
        <div className="space-y-3">
          <AppNotice tone="error" message={loadError} />
          <AppButton variant="secondary" onPress={() => setAttempt((value) => value + 1)}>Try again</AppButton>
        </div>
      )}
      {profile && (
        <section className={panelClass}>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-4">
              <AppAvatar name={displayName || session.email} imageUrl={profile.photo_url ?? undefined} size="lg" />
              <div className="min-w-0">
                <h2 className="break-words text-xl font-semibold text-[var(--cg-primary-dark)]">
                  {displayName || "Creator"}
                </h2>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[var(--cg-muted)]">
                  <span>Creator account</span>
                  {profile.status === "pending" && (
                    <Chip size="sm" variant="soft" color="warning" className="bg-[var(--cg-warning-bg)] text-[var(--cg-warning-fg)]">
                      Pending approval
                    </Chip>
                  )}
                </p>
              </div>
            </div>
            {!editing && (
              <AppButton
                type="button"
                variant="secondary"
                className="shrink-0"
                isDisabled={checking || Boolean(loadError)}
                onPress={() => {
                  setNotice(false);
                  setEditing(true);
                }}
              >
                <Pencil aria-hidden="true" className="size-4!" />
                Edit profile
              </AppButton>
            )}
          </div>
          {notice && (
            <div className="mt-4">
              <AppNotice tone="success" message="Profile changes were saved." onClose={() => setNotice(false)} />
            </div>
          )}
          {editing ? (
            <CreatorProfileForm
              email={session.email}
              profile={profile}
              counties={counties}
              onCancel={() => setEditing(false)}
              onSave={onSave}
            />
          ) : (
            <>
              <dl className="mt-6 grid gap-x-8 gap-y-4 sm:grid-cols-2">
                <AccountField label="Email">{session.email}</AccountField>
                {displayName && <AccountField label="Name">{displayName}</AccountField>}
                {profile.niche && <AccountField label="Niche">{profile.niche}</AccountField>}
                {county && <AccountField label="County">{county}</AccountField>}
                {profile.follower_range && (
                  <AccountField label="Followers">{profile.follower_range}</AccountField>
                )}
                {publiclyListed && profile.status === "approved" && (
                  <AccountField label="Public profile">
                    <Link to={`/creators/${profile.creator_id}`} state={profileReturnFromLocation(location)} className={textLinkClass}>
                      View profile
                    </Link>
                  </AccountField>
                )}
                {profile.bio && (
                  <div className="sm:col-span-2">
                    <AccountField label="Bio">{profile.bio}</AccountField>
                  </div>
                )}
              </dl>
              {(profile.social_links.length > 0 || profile.sample_posts.length > 0) && (
                <div className="mt-6 flex flex-col gap-5 border-t border-[var(--cg-border)] pt-5">
                  {profile.social_links.length > 0 && (
                    <div>
                      <h3 className="text-sm font-medium text-[var(--cg-text)]">Social media profiles</h3>
                      <CreatorProfileLinks links={profile.social_links} />
                    </div>
                  )}
                  {profile.sample_posts.length > 0 && (
                    <div>
                      <h3 className="text-sm font-medium text-[var(--cg-text)]">Sample posts</h3>
                      <ul className="mt-2 flex flex-col gap-2">
                        {profile.sample_posts.map((post) => {
                          const label = post.caption?.trim() || post.url;
                          const href = isPublicHttpUrl(post.url) ? post.url : null;
                          return (
                            <li key={post.post_id} className="min-w-0 text-sm">
                              {href ? (
                                <a href={href} target="_blank" rel="noopener noreferrer" className={`wrap-anywhere ${textLinkClass}`}>
                                  {label}
                                </a>
                              ) : (
                                <span className="wrap-anywhere text-[var(--cg-text)]">{label}</span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </div>
              )}
              {(publiclyListed === false || (publicId == null && profile.status !== "pending")) && (
                <p className="mt-4 text-sm text-[var(--cg-muted)]">
                  A public profile is not listed yet. You can still update this account here.
                </p>
              )}
            </>
          )}
        </section>
      )}
    </>
  );
}
