import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useNavigationType } from "react-router";
import { ArrowUpRight, Copy, MapPin, RotateCw } from "lucide-react";
import {
  AppAvatar,
  AppButton,
  AppNotice,
  AppSearch,
  EmptyState,
  LoadingSkeleton,
} from "../../components";
import {
  directoryCacheKey,
  isFresh,
  loadDirectory,
  profilePath,
  readDirectory,
  searchEntries,
  type County,
  type DirectoryEntry,
  type DirectoryType,
} from "../../api/directory";
import type { Campaign } from "../../api/campaigns";
import { countyNameKey } from "../../utils/countyNames";
import { NJCountyMap } from "../../components/maps/NJCountyMap";
import { NJ_COUNTY_NAMES, readCountyParams } from "../../components/maps/countyPaths";
import { useLiveSession } from "../auth/session";
import { CreatorApplicationFeedback, useCreatorApplications } from "../campaigns/CreatorApplications";
import { OpportunityList, useOpportunities } from "../campaigns/OpportunityList";
import { countyLabel } from "../dashboard/shared/campaignLabels";
import CountyFilter from "./CountyFilter";

type DiscoverKind = DirectoryType | "campaign";

const discoverNames: Record<DiscoverKind, [string, string]> = {
  business: ["business", "businesses"],
  creator: ["creator", "creators"],
  campaign: ["campaign", "campaigns"],
};

type Filters = {
  type: DiscoverKind;
  counties: string[];
  query: string;
};

function readDiscoverKind(value: string | null): DiscoverKind {
  if (value === "creator" || value === "campaign") return value;
  return "business";
}

function readFilters(search: string): Filters {
  const params = new URLSearchParams(search);
  return {
    type: readDiscoverKind(params.get("type")),
    counties: readCountyParams(params),
    query: params.get("q") ?? "",
  };
}

function sameCounties(left: string[], right: string[]) {
  return left.length === right.length && left.every((name, index) => name === right[index]);
}

function sameFilters(left: Filters, right: Filters) {
  return left.type === right.type
    && left.query === right.query
    && sameCounties(left.counties, right.counties);
}

function writeCountyParams(params: URLSearchParams, counties: string[]) {
  params.delete("county");
  counties.forEach((county) => params.append("county", county));
}

// Business is the default tab, so its type stays out of the URL.
function writeFilterParams(filters: Partial<Filters>, current: URLSearchParams) {
  const params = new URLSearchParams(current);
  if (filters.type === "creator" || filters.type === "campaign") params.set("type", filters.type);
  if (filters.type === "business") params.delete("type");
  if (filters.query) params.set("q", filters.query);
  if (filters.query === "") params.delete("q");
  if (filters.counties) writeCountyParams(params, filters.counties);
  return params;
}

function emptyCountyPlace(names: string[]) {
  const labeled = names.map((name) => `${name} County`);
  if (labeled.length === 1) return labeled[0];
  if (labeled.length === 2) return `${labeled[0]} or ${labeled[1]}`;
  return "these counties";
}

function locationLabel(county: string) {
  if (!county) return "New Jersey";
  // One name stays "Essex County, NJ". Several names stay a list.
  const names = county.split(", ");
  if (names.length === 1) return `${names[0]} County, NJ`;
  return `${names.map((name) => `${name} County`).join(", ")}, NJ`;
}

// The open-campaign list includes county ids. Several selected counties are
// applied here because that request accepts one county id at a time.
function selectedCountyIds(names: string[], counties: County[]) {
  const wanted = new Set(names.map((name) => countyNameKey(name)));
  const ids = new Set<number>();
  for (const county of counties) {
    const key = countyNameKey(county.name);
    if (!wanted.has(key) || !Number.isInteger(county.county_id)) continue;
    ids.add(county.county_id);
    wanted.delete(key);
  }
  return wanted.size === 0 ? ids : null;
}

function searchCampaigns(
  campaigns: Campaign[],
  query: string,
  businesses: { business_id: number; name: string }[],
  counties: County[],
) {
  const search = query.trim().toLowerCase();
  if (!search) return campaigns;
  const names = new Map(businesses.map((business) => [business.business_id, business.name]));
  return campaigns.filter((campaign) => [
    campaign.name,
    campaign.description ?? "",
    names.get(campaign.business_id) ?? "",
    campaign.offer_type ?? "",
    countyLabel(campaign.county_ids, counties),
  ].some((value) => value.toLowerCase().includes(search)));
}

let didPrefetchOtherTab = false;

function prefetchOtherTab(type: DirectoryType) {
  if (didPrefetchOtherTab) return;
  didPrefetchOtherTab = true;

  const other: DirectoryType = type === "business" ? "creator" : "business";
  const saved = readDirectory(other, []);
  if (saved && isFresh(saved.savedAt)) return;
  loadDirectory(other, []).catch(() => {});
}

function DirectoryCard({ entry }: { entry: DirectoryEntry }) {
  const location = useLocation();

  return (
    <Link
      to={profilePath(entry)}
      state={{ discoverFrom: `${location.pathname}${location.search}${location.hash}` }}
      className="flex min-w-0 items-center gap-4 rounded-2xl border border-[var(--cg-border)] bg-white p-5 text-[var(--cg-text)] no-underline shadow-sm transition hover:border-[var(--cg-accent)] hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cg-primary)]"
    >
      <AppAvatar name={entry.name} imageUrl={entry.imageUrl} size="lg" />
      <div className="min-w-0 flex-1">
        <h2 className="break-words text-lg font-semibold text-[var(--cg-text)]">{entry.name}</h2>
        <p className="mt-1 text-sm text-[var(--cg-muted)]">{entry.category}</p>
        <p className="mt-2 flex items-center gap-1.5 text-sm text-[var(--cg-muted)]">
          <MapPin size={15} className="shrink-0 text-[var(--cg-primary)]" aria-hidden="true" />
          {locationLabel(entry.county)}
        </p>
      </div>
      <ArrowUpRight size={18} className="shrink-0 text-[var(--cg-muted)]" aria-hidden="true" />
    </Link>
  );
}

export default function DirectoryPage() {
  const { pathname, search, hash, state, key: locationKey } = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusHeading = state?.focusDirectoryHeading === true;
  const filterState = focusHeading ? undefined : state;
  const filters = useMemo(() => readFilters(search), [search]);
  const { type, counties, query } = filters;
  const showingCampaigns = type === "campaign";
  const directoryType = showingCampaigns ? null : type;
  const resultKey = directoryType ? directoryCacheKey(directoryType, counties) : "";
  const discoverFrom = `${pathname}${search}${hash}`;
  const [result, setResult] = useState(() => ({
    key: resultKey,
    entries: directoryType ? readDirectory(directoryType, counties)?.entries ?? null : null,
    loadFailed: false,
  }));
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const session = useLiveSession();
  const creator = showingCampaigns && session?.role === "creator" ? session : null;
  const applications = useCreatorApplications(creator);
  const { load: campaignLoad, countyStatus, retry: retryCampaigns } = useOpportunities(showingCampaigns);
  const handledRetry = useRef(retry);
  const wroteFilters = useRef(false);
  const replacingSearch = useRef(false);

  // Use the next type and county list before paint so previous results never flash.
  if (directoryType && result.key !== resultKey) {
    setResult({
      key: resultKey,
      entries: readDirectory(directoryType, counties)?.entries ?? null,
      loadFailed: false,
    });
  }

  useEffect(() => {
    if (!focusHeading || navigationType === "POP") return;
    headingRef.current?.focus({ preventScroll: true });
    headingRef.current?.scrollIntoView({ block: "nearest" });
  }, [focusHeading, locationKey, navigationType]);

  useEffect(() => {
    if (wroteFilters.current) {
      wroteFilters.current = false;
      return;
    }
    replacingSearch.current = false;
    setNotice("");

    const params = new URLSearchParams(search);
    if (!sameCounties(params.getAll("county"), filters.counties)) {
      writeCountyParams(params, filters.counties);
      navigate({ search: params.toString(), hash }, { replace: true, state: filterState });
    }
  }, [search, filters.counties, hash, filterState, navigate]);

  // Recheck freshness when URL filters change, keeping saved results during a refresh.
  useEffect(() => {
    if (!directoryType) {
      handledRetry.current = retry;
      return;
    }
    const activeType = directoryType;
    const forceRefresh = handledRetry.current !== retry;
    handledRetry.current = retry;
    if (counties.length === 0 && !query.trim()) prefetchOtherTab(activeType);

    const saved = readDirectory(activeType, counties);
    if (saved && isFresh(saved.savedAt) && !forceRefresh) {
      setResult((shown) => shown.key === resultKey && shown.entries !== saved.entries
        ? { key: resultKey, entries: saved.entries, loadFailed: false }
        : shown);
      return;
    }

    let current = true;
    async function refreshDirectory() {
      let entries: DirectoryEntry[] | null;
      let loadFailed = false;
      try {
        entries = await loadDirectory(activeType, counties, forceRefresh);
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
        // A failed county lookup can invalidate the saved list before retry.
        entries = readDirectory(activeType, counties)?.entries ?? null;
        loadFailed = true;
      }

      if (!current) return;
      setResult((shown) => shown.key === resultKey
        ? { key: resultKey, entries, loadFailed }
        : shown);
    }
    void refreshDirectory();

    return () => {
      current = false;
    };
  }, [directoryType, counties, query, resultKey, retry]);

  function updateFilters(changes: Partial<Filters>, kind: "search" | "commit" = "commit") {
    const nextFilters = { ...filters, ...changes };
    if (sameFilters(filters, nextFilters)) return;
    setNotice("");
    const replace = kind === "search" && replacingSearch.current;
    wroteFilters.current = true;
    replacingSearch.current = kind === "search";
    const params = writeFilterParams(changes, new URLSearchParams(search));
    navigate({ search: params.toString(), hash }, { replace, state: filterState });
  }

  function clearFilters() {
    updateFilters({ counties: [], query: "" });
  }

  async function copyFilterLink() {
    const params = writeFilterParams(
      { ...filters, query: filters.query.trim() },
      new URLSearchParams(),
    );
    const url = new URL(window.location.pathname, window.location.origin);
    url.search = params.toString();

    try {
      await navigator.clipboard.writeText(url.toString());
      setNotice("Filter link copied.");
    } catch {
      setNotice(`Copy this link: ${url.toString()}`);
    }
  }

  const entries = searchEntries(result.entries ?? [], query);
  const hasSearch = Boolean(query.trim());
  const hasCounty = counties.length > 0;
  const hasFilters = hasSearch || hasCounty;
  const loadedCampaigns = campaignLoad.status === "ready" ? campaignLoad : null;
  const selectedIds = loadedCampaigns && hasCounty && countyStatus === "ready"
    ? selectedCountyIds(counties, loadedCampaigns.counties)
    : null;
  const campaignFailed = showingCampaigns && campaignLoad.status === "error";
  const countyFilterFailed = showingCampaigns && hasCounty && (
    countyStatus === "error"
    || (countyStatus === "ready" && loadedCampaigns !== null && selectedIds === null)
  );
  const loading = showingCampaigns
    ? !campaignFailed && !countyFilterFailed && (loadedCampaigns === null || (hasCounty && countyStatus === "loading"))
    : result.entries === null && !result.loadFailed;
  const error = showingCampaigns
    ? campaignFailed || countyFilterFailed
    : result.entries === null && result.loadFailed;
  const openCampaigns = loadedCampaigns
    ? loadedCampaigns.campaigns.filter((campaign) => campaign.status === "open")
    : [];
  const campaignsInCounty = selectedIds
    ? openCampaigns.filter((campaign) => campaign.county_ids.some((id) => selectedIds.has(id)))
    : openCampaigns;
  const visibleCampaigns = showingCampaigns && loadedCampaigns && !loading && !error
    ? searchCampaigns(campaignsInCounty, query, loadedCampaigns.businesses, loadedCampaigns.counties)
    : [];
  const countyHasNoListings = showingCampaigns
    ? !loading && !error && hasCounty && campaignsInCounty.length === 0
    : hasCounty && result.entries?.length === 0;
  const resultCount = showingCampaigns ? visibleCampaigns.length : entries.length;
  const place = emptyCountyPlace(filters.counties);
  const [itemName, pluralName] = discoverNames[type];
  const countLabel = resultCount === 1 ? itemName : pluralName;
  const noOpenCampaigns = openCampaigns.length === 0 && !hasSearch;
  const noResultsDescription = hasSearch && hasCounty
    ? `Nothing in ${place} matches this search.`
    : hasFilters
      ? "Try a different search or county."
      : "There are no listings to show right now.";
  const clearFiltersButton = hasFilters && (
    <AppButton variant="neutral" onPress={clearFilters}>
      Clear filters
    </AppButton>
  );

  return (
    <div className="-mx-12 -mt-12 flex-1 bg-[#f8f8f0] max-[700px]:-mx-5 max-[700px]:-mt-8">
    <div className="mx-auto w-full min-w-0 max-w-6xl px-4 py-10 text-[var(--cg-text)] md:px-8 md:py-14">
      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
      <div className="max-w-2xl lg:col-start-1 lg:row-start-1">
        <h1 ref={headingRef} tabIndex={-1} className="scroll-mt-24 font-bold tracking-tight text-[var(--cg-primary-dark)]">
          Explore CollabGarden
        </h1>
        <p className="mt-3 text-base">
          Discover local businesses, creators, and open campaigns across New Jersey.
        </p>
      </div>

      <aside
        aria-labelledby="directory-map-heading"
        className="mx-auto w-full max-w-[320px] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mx-0 lg:max-w-none lg:sticky lg:top-24"
      >
        <h2 id="directory-map-heading" className="mb-3 text-center text-sm font-semibold text-[var(--cg-primary-dark)] lg:text-left">
          Counties
        </h2>
        <NJCountyMap
          selected={hasCounty ? counties : NJ_COUNTY_NAMES}
          onSelect={(name) => updateFilters({ counties: [name] })}
        />
      </aside>

      <div className="space-y-8 lg:col-start-1 lg:row-start-2">
      <div
        className="flex w-full flex-wrap gap-1 rounded-2xl border border-[var(--cg-border)] bg-white p-1 shadow-sm sm:inline-flex sm:w-auto"
        role="group"
        aria-label="Discover type"
      >
        {([
          ["business", "Businesses"],
          ["creator", "Creators"],
          ["campaign", "Campaigns"],
        ] as const).map(([option, label]) => (
          <button
            key={option}
            type="button"
            aria-pressed={filters.type === option}
            onClick={() => updateFilters({ type: option })}
            className={`min-w-0 flex-1 rounded-xl px-3 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors sm:flex-none sm:px-5 ${
              filters.type === option
                ? "bg-[var(--cg-primary)] text-white"
                : "text-[var(--cg-muted)] hover:bg-[var(--cg-background)] hover:text-[var(--cg-primary-dark)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="rounded-2xl border border-[var(--cg-border)] bg-white p-4 shadow-sm md:p-5">
        <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-2">
          <AppSearch
            label={showingCampaigns ? "Search campaigns" : "Search directory"}
            placeholder={showingCampaigns ? "Search name or description" : "Search name or category"}
            value={filters.query}
            onChange={(query) => updateFilters({ query }, "search")}
          />
          <CountyFilter
            options={NJ_COUNTY_NAMES}
            selected={filters.counties}
            onChange={(selected) => updateFilters({ counties: selected })}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        {!loading && !error && !countyHasNoListings && (
          <p className="text-sm font-medium" aria-live="polite">
            {resultCount} {countLabel} found
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {clearFiltersButton}
          <AppButton variant="secondary" onPress={copyFilterLink}>
            <Copy aria-hidden="true" className="size-4!" />
            Copy filter link
          </AppButton>
        </div>
      </div>

      {notice && <AppNotice message={notice} onClose={() => setNotice("")} />}
      {!showingCampaigns && result.entries && result.loadFailed && (
        <AppNotice
          tone="error"
          message="Couldn't refresh the directory. Showing the last results."
          onClose={() => setResult((shown) => ({ ...shown, loadFailed: false }))}
        />
      )}
      {showingCampaigns && creator && <CreatorApplicationFeedback applications={applications} />}

      {loading ? (
        <div className="grid gap-4 lg:grid-cols-2" aria-label={showingCampaigns ? "Loading campaigns" : "Loading directory"}>
          <LoadingSkeleton />
          <LoadingSkeleton />
          <LoadingSkeleton />
        </div>
      ) : error ? (
        <div role="alert" className="space-y-3">
          <AppNotice
            tone="error"
            message={campaignFailed
              ? "Couldn't load campaigns. Please try again."
              : showingCampaigns
                ? "Couldn't load counties for this filter. Please try again."
                : "Couldn't load the directory. Please try again."}
          />
          <AppButton
            variant="secondary"
            onPress={() => showingCampaigns ? retryCampaigns() : setRetry((value) => value + 1)}
          >
            <RotateCw aria-hidden="true" className="size-4!" />
            Try again
          </AppButton>
        </div>
      ) : showingCampaigns ? (
        visibleCampaigns.length === 0 ? (
          <EmptyState
            title={noOpenCampaigns
              ? "No open campaigns"
              : countyHasNoListings
                ? `No ${pluralName} in ${place} yet`
                : "No results found"}
            description={noOpenCampaigns
              ? "Published campaigns will appear here. Drafts stay hidden."
              : countyHasNoListings
                ? `No open campaigns are listed for ${place}.`
                : noResultsDescription}
            action={noOpenCampaigns ? (
              <Link
                to={session?.role === "creator" ? "/dashboard/creator/opportunities" : "/campaigns/new"}
                className="cg-focus inline-flex min-h-10 items-center justify-center rounded-xl bg-[var(--cg-primary)] px-4 py-2 text-sm font-semibold text-white no-underline"
              >
                {session?.role === "creator" ? "My opportunities" : "Post a campaign"}
              </Link>
            ) : clearFiltersButton}
          />
        ) : (
          <div className="space-y-4">
            {!session && (
              <Link
                to="/login"
                state={{ from: discoverFrom }}
                className="inline-block text-sm font-semibold text-[var(--cg-primary-dark)]"
              >
                Log in as a creator to apply
              </Link>
            )}
            <OpportunityList
              campaigns={visibleCampaigns}
              businesses={loadedCampaigns?.businesses ?? []}
              counties={loadedCampaigns?.counties ?? []}
              session={creator}
              applications={applications}
              discoverFrom={discoverFrom}
              publicList
            />
          </div>
        )
      ) : entries.length === 0 ? (
        <EmptyState
          title={countyHasNoListings ? `No ${pluralName} in ${place} yet` : "No results found"}
          description={countyHasNoListings
            ? `Nobody is listed for ${place} yet. Sign up, and an approved profile can appear in the directory.`
            : noResultsDescription}
          action={countyHasNoListings ? (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link
                to={`/signup?role=${filters.type}`}
                className="cg-focus inline-flex min-h-10 items-center justify-center rounded-xl bg-[var(--cg-primary)] px-4 py-2 text-sm font-semibold text-white no-underline"
              >
                Sign up
              </Link>
              {clearFiltersButton}
            </div>
          ) : clearFiltersButton}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {entries.map((entry) => <DirectoryCard key={entry.id} entry={entry} />)}
        </div>
      )}
      </div>
      </div>
    </div>
    </div>
  );
}
