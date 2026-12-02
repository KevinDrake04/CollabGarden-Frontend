import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import {
  ApiError,
  countyNamesForIds,
  loadBusiness,
  readBusiness,
  type Business,
  type County,
} from "../../api/directory";
import {
  AppButton,
  AppNotice,
  CountyList,
  EmptyState,
  LoadingSkeleton,
  ProfileDetails,
  ProfileHeader,
} from "../../components";
import { useLiveSession } from "../auth/session";
import { CreatorApplicationFeedback, useCreatorApplications } from "../campaigns/CreatorApplications";
import { OpportunityList, useOpportunities } from "../campaigns/OpportunityList";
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

function offerLabel(value: string) {
  return value
    .trim()
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function BusinessProfile({
  business,
  counties,
  routeId,
}: {
  business: Business;
  counties: County[];
  routeId: number;
}) {
  const name = business.name.trim() || "Unnamed business";
  const category = business.category?.trim() || "";
  const description = business.description?.trim() || "";
  const countyNames = countyNamesForIds(business.county_ids, counties);
  const countyMissing = (business.county_ids ?? []).length > 0
    ? "County names are unavailable."
    : "No counties listed.";
  const offers = (business.offer_types ?? [])
    .map((offer, index) => ({ label: offerLabel(offer), index }))
    .filter((offer) => offer.label);

  return (
    <>
      <div className="space-y-3">
        <ProfileHeader
          eyebrow="Business"
          name={name}
          imageUrl={business.logo_url || undefined}
          summary={category}
          emptySummary="No category listed."
        >
          <div className="mt-4">
            <div className="mb-2 text-sm text-[var(--cg-muted)]">Counties</div>
            <CountyList names={countyNames} missingLabel={countyMissing} />
          </div>
        </ProfileHeader>
        {business.business_id === routeId ? (
          <ProfileAdminControls
            key={`business-${business.business_id}`}
            accountType="business"
            accountId={business.business_id}
            accountName={name}
          />
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <ProfileDetails
            title="About"
            text={description}
            emptyLabel="No description yet."
          />
        </div>
        <div className="lg:col-span-2">
          <ProfileDetails
            title="Collaboration types"
            emptyLabel={offers.length === 0 ? "No collaboration types listed." : undefined}
          >
            {offers.length > 0 ? (
              <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                {offers.map((offer) => (
                  <li
                    key={`${offer.label}-${offer.index}`}
                    className="rounded-full border border-[var(--cg-border)] bg-[var(--cg-background)] px-3 py-1 text-sm font-medium text-[var(--cg-primary-dark)]"
                  >
                    {offer.label}
                  </li>
                ))}
              </ul>
            ) : null}
          </ProfileDetails>
        </div>
      </div>
    </>
  );
}

function BusinessProfileOpportunities({ businessId, business, counties }: {
  businessId: number;
  business: Business;
  counties: County[];
}) {
  const { pathname, search, hash, state } = useLocation();
  const session = useLiveSession();
  const creator = session?.role === "creator" ? session : null;
  const matchesProfile = business.business_id === businessId;
  const { load, retry } = useOpportunities(matchesProfile, { includeDirectory: false });
  const campaigns = load.status === "ready"
    ? load.campaigns.filter((campaign) => campaign.business_id === businessId)
    : [];
  const applications = useCreatorApplications(matchesProfile && campaigns.length > 0 ? creator : null);
  const profilePath = `${pathname}${search}${hash}`;

  return (
    <section aria-labelledby="business-opportunities-heading" className="space-y-3">
      <h2 id="business-opportunities-heading" className="text-xl font-semibold text-[var(--cg-primary-dark)]">
        Open opportunities
      </h2>
      {!matchesProfile || load.status === "error" ? (
        <div className="space-y-3">
          <AppNotice tone="error" message="Couldn't load open opportunities for this business." />
          {matchesProfile && <AppButton variant="secondary" onPress={retry}>Try again</AppButton>}
        </div>
      ) : load.status === "loading" ? (
        <div className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Loading open opportunities">
          <LoadingSkeleton />
          <div className="hidden md:block"><LoadingSkeleton /></div>
        </div>
      ) : campaigns.length === 0 ? (
        <EmptyState title="No open opportunities" description="This business has no open campaigns right now." />
      ) : (
        <>
          {creator && <CreatorApplicationFeedback applications={applications} />}
          {!session && (
            <Link
              to="/login"
              state={{ from: profilePath }}
              className="inline-block text-sm font-semibold text-[var(--cg-primary-dark)]"
            >
              Log in as a creator to apply
            </Link>
          )}
          <OpportunityList
            campaigns={campaigns}
            businesses={[business]}
            counties={counties}
            session={creator}
            applications={applications}
            profileLink={{ to: profilePath, state }}
          />
        </>
      )}
    </section>
  );
}

export default function BusinessProfilePage() {
  const { id: idParam } = useParams();
  const discoverTo = useDiscoverReturn("/discover");
  const routeId = parseProfileId(idParam);
  const initial = routeId ? readBusiness(routeId) : null;
  const [trackedId, setTrackedId] = useState(routeId);
  const [status, setStatus] = useState<ProfileLoadStatus>(
    routeId ? (initial ? "ready" : "loading") : "missing",
  );
  const [business, setBusiness] = useState<Business | null>(initial?.business ?? null);
  const [refreshNote, setRefreshNote] = useState("");
  const [retry, setRetry] = useState(0);
  const counties = useProfileCounties(routeId, retry);
  const handledRetry = useRef(retry);
  const idRef = useRef(routeId);
  idRef.current = routeId;

  if (trackedId !== routeId) {
    const saved = routeId ? readBusiness(routeId) : null;
    setTrackedId(routeId);
    setRefreshNote("");
    if (!routeId) {
      setBusiness(null);
      setStatus("missing");
    } else if (saved) {
      setBusiness(saved.business);
      setStatus("ready");
    } else {
      setBusiness(null);
      setStatus("loading");
    }
  }

  useEffect(() => {
    if (!routeId) return;
    const forceRefresh = handledRetry.current !== retry;
    handledRetry.current = retry;

    let active = true;
    const requestedId = routeId;
    loadBusiness(requestedId, forceRefresh)
      .then((next) => {
        if (!active || idRef.current !== requestedId) return;
        setBusiness(next.business);
        setStatus("ready");
        setRefreshNote("");
      })
      .catch((error: unknown) => {
        if (!active || idRef.current !== requestedId || isAbortError(error)) return;
        const latest = readBusiness(requestedId);
        if (latest) {
          setBusiness(latest.business);
          setStatus("ready");
          setRefreshNote("Couldn't refresh this profile. Showing the last results.");
          return;
        }
        setBusiness(null);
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
      {status === "ready" && business && routeId ? (
        <>
          <BusinessProfile business={business} counties={counties} routeId={routeId} />
          <BusinessProfileOpportunities
            key={routeId}
            businessId={routeId}
            business={business}
            counties={counties}
          />
        </>
      ) : (
        <ProfileStatus
          status={status === "ready" ? "missing" : status}
          loadingLabel="Loading business profile"
          errorMessage="Couldn't load this business. Please try again."
          missingTitle="Business not found"
          missingDescription="This business is not listed in the directory."
          discoverTo={discoverTo}
          onRetry={() => {
            setBusiness(null);
            setStatus("loading");
            setRetry((value) => value + 1);
          }}
        />
      )}
    </ProfilePage>
  );
}
