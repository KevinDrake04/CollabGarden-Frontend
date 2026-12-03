import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router";
import { ArrowUpRight, Users } from "lucide-react";
import {
  ApiError,
  countyNameForId,
  loadCreator,
  readCreator,
  type County,
  type Creator,
} from "../../api/directory";
import {
  AppNotice,
  CountyList,
  CreatorProfileLinks,
  ProfileDetails,
  ProfileHeader,
} from "../../components";
import {
  BackToDiscover,
  ProfilePage,
  ProfileStatus,
  isAbortError,
  parseProfileId,
  useDiscoverReturn,
  useProfileCounties,
  type ProfileLoadStatus,
} from "./ProfileChrome";
import { ProfileAdminControls } from "./ProfileAdminControls";

function safeHttpUrl(value: string | null | undefined) {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function CreatorProfile({
  creator,
  counties,
  routeId,
}: {
  creator: Creator;
  counties: County[];
  routeId: number;
}) {
  const name = creator.display_name.trim() || "Unnamed creator";
  const niche = creator.niche?.trim() || "";
  const bio = creator.bio?.trim() || "";
  const followerRange = creator.follower_range?.trim() || "";
  const countyName = countyNameForId(creator.county_id, counties);
  const posts = (creator.sample_posts ?? []).flatMap((post, index) => {
    if (!post) return [];
    const caption = post.caption?.trim() || "";
    const href = safeHttpUrl(post.url);
    if (!caption && !href) return [];
    return [{ caption, href, index }];
  });

  return (
    <>
      <div className="space-y-3">
        <ProfileHeader
          eyebrow="Creator"
          name={name}
          imageUrl={creator.photo_url || undefined}
          summary={niche}
        >
          {(countyName || followerRange) && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {countyName ? (
                <CountyList names={[countyName]} />
              ) : null}
              {followerRange ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--cg-border)] bg-[var(--cg-background)] px-3 py-1 text-sm font-medium text-[var(--cg-primary-dark)]">
                  <Users size={14} className="shrink-0 text-[var(--cg-primary)]" aria-hidden="true" />
                  {followerRange} followers
                </span>
              ) : null}
            </div>
          )}
          <CreatorProfileLinks links={creator.social_links} />
        </ProfileHeader>
        {creator.creator_id === routeId ? (
          <ProfileAdminControls
            key={`creator-${creator.creator_id}`}
            accountType="creator"
            accountId={creator.creator_id}
            accountName={name}
          />
        ) : null}
      </div>

      {(bio || posts.length > 0) && (
        <div className={`grid items-start gap-4 ${bio && posts.length > 0 ? "lg:grid-cols-2" : ""}`}>
          {bio ? <ProfileDetails title="About" text={bio} /> : null}
          {posts.length > 0 ? (
            <ProfileDetails title="Sample posts">
              <ul className={`m-0 grid list-none gap-4 p-0 ${!bio && posts.length > 1 ? "sm:grid-cols-2" : ""}`}>
                {posts.map((post) => (
                  <li key={post.index} className="min-w-0 border-l-4 border-[var(--cg-accent)] pl-3">
                    {post.caption && (
                      <p className="m-0 text-sm leading-relaxed break-words text-[var(--cg-text)]">
                        {post.caption}
                      </p>
                    )}
                    {post.href && (
                      <a
                        href={post.href}
                        target="_blank"
                        rel="noreferrer"
                        className={`${post.caption ? "mt-2 " : ""}inline-flex w-fit items-center gap-1 text-sm font-semibold text-[var(--cg-primary-dark)] no-underline`}
                      >
                        View post
                        <ArrowUpRight size={15} aria-hidden="true" />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </ProfileDetails>
          ) : null}
        </div>
      )}
    </>
  );
}

export default function CreatorProfilePage() {
  const { id: idParam } = useParams();
  const discoverTo = useDiscoverReturn("/discover?type=creator");
  const routeId = parseProfileId(idParam);
  const initial = routeId ? readCreator(routeId) : null;
  const [trackedId, setTrackedId] = useState(routeId);
  const [status, setStatus] = useState<ProfileLoadStatus>(
    routeId ? (initial ? "ready" : "loading") : "missing",
  );
  const [creator, setCreator] = useState<Creator | null>(initial?.creator ?? null);
  const [refreshNote, setRefreshNote] = useState("");
  const [retry, setRetry] = useState(0);
  const counties = useProfileCounties(routeId, retry);
  const handledRetry = useRef(retry);
  const idRef = useRef(routeId);
  idRef.current = routeId;

  if (trackedId !== routeId) {
    const saved = routeId ? readCreator(routeId) : null;
    setTrackedId(routeId);
    setRefreshNote("");
    if (!routeId) {
      setCreator(null);
      setStatus("missing");
    } else if (saved) {
      setCreator(saved.creator);
      setStatus("ready");
    } else {
      setCreator(null);
      setStatus("loading");
    }
  }

  useEffect(() => {
    if (!routeId) return;
    const forceRefresh = handledRetry.current !== retry;
    handledRetry.current = retry;

    let active = true;
    const requestedId = routeId;
    loadCreator(requestedId, forceRefresh)
      .then((next) => {
        if (!active || idRef.current !== requestedId) return;
        setCreator(next.creator);
        setStatus("ready");
        setRefreshNote("");
      })
      .catch((error: unknown) => {
        if (!active || idRef.current !== requestedId || isAbortError(error)) return;
        const latest = readCreator(requestedId);
        if (latest) {
          setCreator(latest.creator);
          setStatus("ready");
          setRefreshNote("Couldn't refresh this profile. Showing the last results.");
          return;
        }
        setCreator(null);
        setStatus(error instanceof ApiError && error.status === 404 ? "missing" : "error");
      });

    return () => {
      active = false;
    };
  }, [routeId, retry]);

  return (
    <ProfilePage>
      <BackToDiscover to={discoverTo} />
      {refreshNote && status === "ready" && (
        <AppNotice tone="error" message={refreshNote} onClose={() => setRefreshNote("")} />
      )}
      {status === "ready" && creator && routeId ? (
        <CreatorProfile creator={creator} counties={counties} routeId={routeId} />
      ) : (
        <ProfileStatus
          status={status === "ready" ? "missing" : status}
          loadingLabel="Loading creator profile"
          errorMessage="Couldn't load this creator. Please try again."
          missingTitle="Creator not found"
          missingDescription="This creator is not listed in the directory."
          discoverTo={discoverTo}
          onRetry={() => {
            setCreator(null);
            setStatus("loading");
            setRetry((value) => value + 1);
          }}
        />
      )}
    </ProfilePage>
  );
}
