import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";
import { RotateCw } from "lucide-react";
import type { Session } from "../../api/auth";
import type { Business, County } from "../../api/directory";
import { AppButton, AppNotice, AppSearch, DashboardEmptyState, LoadingSkeleton } from "../../components";
import { DesktopCountyMap, CountyFilterRow } from "../directory/CountyFilter";
import { CampaignOfferField } from "./CampaignOfferField";
import {
  countPlace,
  emptyCountyPlace,
  offerSummarySuffix,
  pageSlice,
  readOfferParam,
  readPage,
  sameCampaignFilters,
  sameCounties,
  writeCountyParams,
  type CampaignCatalog,
  type CampaignFilters,
} from "./campaignDiscovery";
import { OpportunityList } from "./OpportunityList";
import { ResultsPagination } from "./ResultsPagination";
import type { useCreatorApplications } from "./CreatorApplications";

export function AvailableCampaigns({
  filters,
  catalog,
  total,
  businesses,
  counties,
  session,
  applications,
  currentApplicationId,
  onRetry,
}: {
  filters: CampaignFilters;
  catalog: CampaignCatalog;
  total: number;
  businesses: Pick<Business, "business_id" | "name" | "logo_url">[];
  counties: County[];
  session: Session;
  applications: ReturnType<typeof useCreatorApplications>;
  currentApplicationId: number | null;
  onRetry: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const summaryRef = useRef<HTMLParagraphElement>(null);
  const pageIntent = useRef(false);
  const wroteFilters = useRef(false);
  const replacingSearch = useRef(false);
  const countyKey = filters.counties.join("\0");
  const hasSearch = Boolean(filters.query.trim());
  const hasCounty = filters.counties.length > 0;
  const hasOffer = Boolean(filters.offer);
  const hasFilters = hasSearch || hasCounty || hasOffer;
  const requestedPage = readPage(new URLSearchParams(location.search).get("page"));
  const paged = pageSlice(catalog.matched, requestedPage);
  const waiting = catalog.pending || catalog.failed;
  const page = waiting ? requestedPage : paged.page;
  const pages = waiting ? Math.max(page, 1) : paged.pages;
  const noun = catalog.matched.length === 1 ? "campaign" : "campaigns";
  const place = emptyCountyPlace(filters.counties);

  useEffect(() => {
    if (wroteFilters.current) {
      wroteFilters.current = false;
      return;
    }
    replacingSearch.current = false;
    const params = new URLSearchParams(location.search);
    let changed = false;
    if (!sameCounties(params.getAll("county"), filters.counties)) {
      writeCountyParams(params, filters.counties);
      changed = true;
    }
    const offer = params.get("offer");
    if (offer && readOfferParam(offer) === "") {
      params.delete("offer");
      changed = true;
    }
    if (!changed) return;
    navigate(
      { search: params.toString(), hash: location.hash },
      { replace: true, state: location.state },
    );
  }, [location.search, location.hash, location.state, countyKey, navigate]);

  useEffect(() => {
    if (waiting) return;
    const current = new URLSearchParams(location.search).get("page");
    const wanted = page <= 1 ? null : String(page);
    if ((current ?? null) === wanted) return;
    const params = new URLSearchParams(location.search);
    if (wanted == null) params.delete("page");
    else params.set("page", wanted);
    navigate(
      { search: params.toString(), hash: location.hash },
      { replace: true, state: location.state },
    );
  }, [waiting, page, location.search, location.hash, location.state, navigate]);

  useEffect(() => {
    if (!pageIntent.current) return;
    pageIntent.current = false;
    summaryRef.current?.focus({ preventScroll: true });
    summaryRef.current?.scrollIntoView({ block: "nearest" });
  }, [location.search]);

  function updateFilters(changes: Partial<CampaignFilters>, kind: "search" | "commit" = "commit") {
    const next = { ...filters, ...changes };
    if (sameCampaignFilters(filters, next)) return;
    const params = new URLSearchParams(location.search);
    if (changes.query != null) {
      if (changes.query) params.set("q", changes.query);
      else params.delete("q");
    }
    if (changes.offer != null) {
      if (changes.offer) params.set("offer", changes.offer);
      else params.delete("offer");
    }
    if (changes.counties) writeCountyParams(params, changes.counties);
    params.delete("page");
    const replace = kind === "search" && replacingSearch.current;
    wroteFilters.current = true;
    replacingSearch.current = kind === "search";
    navigate(
      { search: params.toString(), hash: location.hash },
      { replace, state: location.state },
    );
  }

  function showPage(next: number) {
    const safe = Math.min(Math.max(1, next), pages);
    if (safe === page) return;
    pageIntent.current = true;
    const params = new URLSearchParams(location.search);
    if (safe <= 1) params.delete("page");
    else params.set("page", String(safe));
    navigate(
      { search: params.toString(), hash: location.hash },
      { state: location.state },
    );
  }

  function clearFilters() {
    updateFilters({ query: "", counties: [], offer: "" });
  }

  const clearFiltersButton = hasFilters && (
    <AppButton variant="neutral" onPress={clearFilters}>Clear filters</AppButton>
  );
  let emptyTitle = "No results found";
  let emptyMessage = "Try a different search, county, or offer.";
  if (total === 0) {
    emptyTitle = "No open campaigns";
    emptyMessage = "Check back for new collaborations from local businesses.";
  } else if (catalog.countyEmpty && !hasSearch && !hasOffer) {
    emptyTitle = `No campaigns in ${place} yet`;
    emptyMessage = `No open campaigns you can apply to are listed for ${place}.`;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl border border-[var(--cg-border)] bg-white p-3 shadow-sm md:p-4">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(12rem,16rem)_11rem] lg:items-end">
          <AppSearch
            label="Search campaigns"
            placeholder="Search name or description"
            value={filters.query}
            onChange={(query) => updateFilters({ query }, "search")}
          />
          <CountyFilterRow
            selected={filters.counties}
            onChange={(selected) => updateFilters({ counties: selected })}
          />
          <CampaignOfferField value={filters.offer} onChange={(offer) => updateFilters({ offer })} />
        </div>
      </div>

      {!catalog.failed && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p
            ref={summaryRef}
            tabIndex={-1}
            className="cg-focus scroll-mt-24 rounded-sm text-sm text-[var(--cg-muted)]"
            aria-live="polite"
            role={catalog.pending ? "status" : undefined}
          >
            {catalog.pending ? "Loading campaigns..." : catalog.matched.length === 0 ? (
              <>
                <span className="font-semibold text-[var(--cg-primary-dark)]">{catalog.matched.length}</span>
                {` ${noun}${countPlace(filters.counties)}${offerSummarySuffix(filters.offer)}`}
              </>
            ) : (
              <>
                <span className="font-semibold text-[var(--cg-primary-dark)]">
                  {`Showing ${paged.start}-${paged.end} of ${catalog.matched.length}`}
                </span>
                {` ${noun}${countPlace(filters.counties)}${offerSummarySuffix(filters.offer)}`}
              </>
            )}
          </p>
          {clearFiltersButton}
        </div>
      )}

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(300px,340px)] lg:items-start lg:gap-8">
        <DesktopCountyMap
          selected={filters.counties}
          headingId="opportunity-map-heading"
          onSelect={(name) => updateFilters({ counties: [name] })}
        />
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          {catalog.pending ? (
            <div className="grid gap-3 md:grid-cols-2" aria-busy="true" aria-label="Loading open campaigns">
              <LoadingSkeleton lines={3} />
              <LoadingSkeleton lines={3} />
            </div>
          ) : catalog.failed ? (
            <div role="alert" className="space-y-3">
              <AppNotice tone="error" message="Couldn't load counties for this filter. Please try again." />
              <AppButton variant="secondary" onPress={onRetry}>
                <RotateCw aria-hidden="true" className="size-4!" />
                Try again
              </AppButton>
            </div>
          ) : catalog.matched.length === 0 ? (
            <DashboardEmptyState
              title={emptyTitle}
              message={emptyMessage}
              actionLabel={total > 0 && hasFilters ? "Clear filters" : undefined}
              onAction={total > 0 && hasFilters ? clearFilters : undefined}
            />
          ) : (
            <OpportunityList
              campaigns={paged.items}
              businesses={businesses}
              counties={counties}
              session={session}
              applications={applications}
              currentApplicationId={currentApplicationId}
            />
          )}
          {!waiting && (
            <ResultsPagination page={paged.page} pages={paged.pages} onPage={showPage} label="Available campaigns pages" />
          )}
        </div>
      </div>
    </div>
  );
}
