import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useNavigationType } from "react-router";
import { Pagination } from "@heroui/react";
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
import { useLiveSession, useVerifiedAccount } from "../auth/session";
import { CreatorApplicationFeedback, useCreatorApplications } from "../campaigns/CreatorApplications";
import { OpportunityList, useOpportunities } from "../campaigns/OpportunityList";
import { countyLabel } from "../dashboard/shared/campaignLabels";
import { profileReturnFromLocation } from "../profiles/ProfileChrome";
import CountyFilter from "./CountyFilter";

// Business, creator, and open-campaign endpoints return the full collection.
// None of them accept a page or limit, so paging is applied after search and county filters.
const PAGE_SIZE = 12;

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

function readPage(value: string | null) {
  if (!value || !/^[1-9]\d*$/.test(value)) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) ? page : 1;
}

function pageCount(total: number) {
  return Math.max(1, Math.ceil(total / PAGE_SIZE));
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
  const names = county.split(", ").filter(Boolean);
  if (names.length === 1) return `${names[0]} County, NJ`;
  if (names.length === 2) return `${names[0]} and ${names[1]} Counties, NJ`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]} Counties, NJ`;
}

function countPlace(names: string[]) {
  if (names.length === 0) return "";
  if (names.length === 1) return ` in ${names[0]} County`;
  if (names.length === 2) return ` in ${names[0]} and ${names[1]} Counties`;
  return ` in ${names.length} counties`;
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
      state={profileReturnFromLocation(location)}
      className="group flex h-full min-w-0 items-center gap-3 rounded-2xl border border-[var(--cg-border)] bg-white p-3.5 text-[var(--cg-text)] no-underline shadow-sm transition hover:border-[var(--cg-accent)] hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cg-primary)]"
    >
      <AppAvatar name={entry.name} imageUrl={entry.imageUrl} size="md" />
      <div className="min-w-0 flex-1">
        <h2 className="break-words text-base leading-snug font-semibold text-[var(--cg-text)]">{entry.name}</h2>
        <p className="mt-0.5 break-words text-sm text-[var(--cg-muted)]">{entry.category}</p>
        <p className="mt-1.5 flex items-start gap-1.5 text-sm text-[var(--cg-muted)]">
          <MapPin size={15} className="mt-0.5 shrink-0 text-[var(--cg-primary)]" aria-hidden="true" />
          <span className="min-w-0 break-words">{locationLabel(entry.county)}</span>
        </p>
      </div>
      <ArrowUpRight size={16} className="shrink-0 text-[var(--cg-muted)] transition-colors group-hover:text-[var(--cg-primary)]" aria-hidden="true" />
    </Link>
  );
}

export default function DirectoryPage() {
  const { pathname, search, hash, state, key: locationKey } = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const summaryRef = useRef<HTMLParagraphElement>(null);
  const pageIntent = useRef(false);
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
  const account = useVerifiedAccount(session);
  const creator = showingCampaigns && session?.role === "creator" ? session : null;
  const postCampaign = session?.role === "business" && !session.needsOnboarding && account?.role === "business";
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
    params.delete("page");
    navigate({ search: params.toString(), hash }, { replace, state: filterState });
  }

  function showPage(next: number) {
    const pages = pageCount(resultCount);
    const safe = Math.min(Math.max(1, next), pages);
    if (safe === page) return;
    pageIntent.current = true;
    const params = new URLSearchParams(search);
    if (safe <= 1) params.delete("page");
    else params.set("page", String(safe));
    navigate({ search: params.toString(), hash }, { state: filterState });
  }

  function clearFilters() {
    updateFilters({ counties: [], query: "" });
  }

  async function copyFilterLink() {
    const params = writeFilterParams(
      { ...filters, query: filters.query.trim() },
      new URLSearchParams(),
    );
    if (readPage(search ? new URLSearchParams(search).get("page") : null) > 1) {
      params.set("page", String(readPage(new URLSearchParams(search).get("page"))));
    }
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
  const requestedPage = readPage(new URLSearchParams(search).get("page"));
  const pages = pageCount(resultCount);
  const page = loading || error ? requestedPage : Math.min(requestedPage, pages);
  const pageStart = (page - 1) * PAGE_SIZE;
  const pageEntries = entries.slice(pageStart, pageStart + PAGE_SIZE);
  const pageCampaigns = visibleCampaigns.slice(pageStart, pageStart + PAGE_SIZE);
  const rangeStart = resultCount === 0 ? 0 : pageStart + 1;
  const rangeEnd = Math.min(resultCount, pageStart + PAGE_SIZE);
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

  const resultSummary = `Loading ${pluralName}...`;

  useEffect(() => {
    if (loading || error) return;
    const current = new URLSearchParams(search).get("page");
    const wanted = page <= 1 ? null : String(page);
    if ((current ?? null) === wanted) return;
    const params = new URLSearchParams(search);
    if (wanted == null) params.delete("page");
    else params.set("page", wanted);
    navigate({ search: params.toString(), hash }, { replace: true, state: filterState });
  }, [loading, error, page, search, hash, filterState, navigate]);

  useEffect(() => {
    if (!pageIntent.current) return;
    pageIntent.current = false;
    summaryRef.current?.focus({ preventScroll: true });
    summaryRef.current?.scrollIntoView({ block: "nearest" });
  }, [search]);

  return (
    <div className="flex-1">
    <div className="mx-auto w-full min-w-0 max-w-6xl px-4 py-8 text-[var(--cg-text)] md:px-8 md:py-12">
      <div className="max-w-2xl">
        <h1 ref={headingRef} tabIndex={-1} className="scroll-mt-24 text-3xl font-bold tracking-tight text-[var(--cg-primary-dark)] md:text-4xl">
          Explore CollabGarden
        </h1>
        <p className="mt-2 text-base">
          Discover local businesses, creators, and open campaigns across New Jersey.
        </p>
      </div>

      <div className="mt-6 rounded-2xl border border-[var(--cg-border)] bg-white p-3 shadow-sm md:p-4">
        <div
          className="flex w-full gap-1 rounded-xl bg-[var(--cg-background)] p-1 sm:inline-flex sm:w-auto"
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
              className={`min-w-0 flex-1 rounded-lg px-3 py-2 text-sm font-semibold whitespace-nowrap transition-colors sm:flex-none sm:px-5 ${
                filters.type === option
                  ? "bg-[var(--cg-primary)] text-white"
                  : "text-[var(--cg-muted)] hover:bg-white hover:text-[var(--cg-primary-dark)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_16rem] lg:items-end">
          <AppSearch
            label={showingCampaigns ? "Search campaigns" : "Search directory"}
            placeholder={showingCampaigns ? "Search name or description" : "Search name or category"}
            value={filters.query}
            onChange={(query) => updateFilters({ query }, "search")}
          />
          <div className="flex min-w-0 items-center gap-3">
            <div
              className="pointer-events-none w-[4.5rem] shrink-0 rounded-xl bg-[var(--cg-background)] p-1 lg:hidden"
              aria-hidden="true"
            >
              <NJCountyMap interactive={false} selected={counties} />
            </div>
            <div className="min-w-0 flex-1">
              <CountyFilter
                options={NJ_COUNTY_NAMES}
                selected={filters.counties}
                onChange={(selected) => updateFilters({ counties: selected })}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 lg:justify-start">
        {!error && (
          <p
            ref={summaryRef}
            tabIndex={-1}
            className="cg-focus scroll-mt-24 rounded-sm text-sm text-[var(--cg-muted)]"
            aria-live="polite"
            role={loading ? "status" : undefined}
          >
            {loading ? resultSummary : resultCount === 0 ? (
              <>
                <span className="font-semibold text-[var(--cg-primary-dark)]">{resultCount}</span>
                {` ${countLabel}${countPlace(filters.counties)}`}
              </>
            ) : (
              <>
                <span className="font-semibold text-[var(--cg-primary-dark)]">
                  {`Showing ${rangeStart}-${rangeEnd} of ${resultCount}`}
                </span>
                {` ${countLabel}${countPlace(filters.counties)}`}
              </>
            )}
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

      {notice && <div className="mt-4"><AppNotice message={notice} onClose={() => setNotice("")} /></div>}
      {!showingCampaigns && result.entries && result.loadFailed && (
        <div className="mt-4">
          <AppNotice
            tone="error"
            message="Couldn't refresh the directory. Showing the last results."
            onClose={() => setResult((shown) => ({ ...shown, loadFailed: false }))}
          />
        </div>
      )}
      {showingCampaigns && creator && (
        <div className="mt-4"><CreatorApplicationFeedback applications={applications} /></div>
      )}

      <div className="mt-5 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(300px,340px)] lg:items-start lg:gap-8">
      <aside
        aria-labelledby="directory-map-heading"
        className="hidden lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1 lg:block"
      >
        <h2 id="directory-map-heading" className="sr-only">Counties</h2>
        <NJCountyMap
          selected={counties}
          emptyLabel="All counties"
          onSelect={(name) => updateFilters({ counties: [name] })}
        />
      </aside>

      <div className="min-w-0 lg:col-start-1 lg:row-start-1">
      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2" aria-busy="true" aria-label={showingCampaigns ? "Loading campaigns" : "Loading directory"}>
          <LoadingSkeleton lines={2} />
          <LoadingSkeleton lines={2} />
          <LoadingSkeleton lines={2} />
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
              creator ? (
                <Link
                  to="/dashboard/creator/opportunities"
                  className="cg-focus inline-flex min-h-10 items-center justify-center rounded-xl bg-[var(--cg-primary)] px-4 py-2 text-sm font-semibold text-white no-underline"
                >
                  My opportunities
                </Link>
              ) : postCampaign ? (
                <Link
                  to="/campaigns/new"
                  className="cg-focus inline-flex min-h-10 items-center justify-center rounded-xl bg-[var(--cg-primary)] px-4 py-2 text-sm font-semibold text-white no-underline"
                >
                  Post a campaign
                </Link>
              ) : undefined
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
              campaigns={pageCampaigns}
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
        <div className="grid gap-3 sm:grid-cols-2">
          {pageEntries.map((entry) => <DirectoryCard key={entry.id} entry={entry} />)}
        </div>
      )}
      {!loading && !error && pages > 1 && (
        <Pagination aria-label="Results pages" className="mt-5">
          <Pagination.Summary>{`Page ${page} of ${pages}`}</Pagination.Summary>
          <Pagination.Content>
            <Pagination.Item>
              <Pagination.Previous
                isDisabled={page <= 1}
                aria-label={page > 1 ? `Previous page, page ${page - 1}` : "Previous page"}
                onPress={() => showPage(page - 1)}
              >
                <Pagination.PreviousIcon />
                <span>Previous</span>
              </Pagination.Previous>
            </Pagination.Item>
            <Pagination.Item>
              <Pagination.Next
                isDisabled={page >= pages}
                aria-label={page < pages ? `Next page, page ${page + 1}` : "Next page"}
                onPress={() => showPage(page + 1)}
              >
                <span>Next</span>
                <Pagination.NextIcon />
              </Pagination.Next>
            </Pagination.Item>
          </Pagination.Content>
        </Pagination>
      )}
      </div>
      </div>
    </div>
    </div>
  );
}
