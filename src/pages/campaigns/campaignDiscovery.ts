import type { Campaign, OfferType } from "../../api/campaigns";
import type { County } from "../../api/directory";
import { readCountyParams } from "../../components/maps/countyPaths";
import { countyNameKey } from "../../utils/countyNames";
import { countyLabel } from "../dashboard/shared/campaignLabels";

// Open-campaign endpoints return the full collection. Search, county, and offer
// filters run first, then this page size is applied.
export const CAMPAIGN_PAGE_SIZE = 12;

export type CampaignOfferFilter = OfferType | "";
export type CountyLookupStatus = "loading" | "ready" | "error";

export type CampaignFilters = {
  query: string;
  counties: string[];
  offer: CampaignOfferFilter;
};

export type CampaignCatalog = {
  pending: boolean;
  failed: boolean;
  countyEmpty: boolean;
  matched: Campaign[];
};

const offerLabels = {
  gifted: "Gifted",
  dining: "Dining",
  paid: "Paid",
} as const;

export function readOfferParam(value: string | null): CampaignOfferFilter {
  if (value === "gifted" || value === "dining" || value === "paid") return value;
  return "";
}

export function offerSummarySuffix(offer: CampaignOfferFilter) {
  return offer ? ` · ${offerLabels[offer]}` : "";
}

export function readCampaignFilters(params: URLSearchParams): CampaignFilters {
  return {
    query: params.get("q") ?? "",
    counties: readCountyParams(params),
    offer: readOfferParam(params.get("offer")),
  };
}

export function sameCounties(left: string[], right: string[]) {
  return left.length === right.length && left.every((name, index) => name === right[index]);
}

export function sameCampaignFilters(left: CampaignFilters, right: CampaignFilters) {
  return left.query === right.query
    && left.offer === right.offer
    && sameCounties(left.counties, right.counties);
}

export function writeCountyParams(params: URLSearchParams, counties: string[]) {
  params.delete("county");
  counties.forEach((county) => params.append("county", county));
}

export function readPage(value: string | null) {
  if (!value || !/^[1-9]\d*$/.test(value)) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) ? page : 1;
}

export function pageCount(total: number) {
  return Math.max(1, Math.ceil(total / CAMPAIGN_PAGE_SIZE));
}

export function pageSlice<T>(items: readonly T[], requestedPage: number) {
  const pages = pageCount(items.length);
  const page = Math.min(Math.max(1, requestedPage), pages);
  const startIndex = (page - 1) * CAMPAIGN_PAGE_SIZE;
  return {
    page,
    pages,
    start: items.length === 0 ? 0 : startIndex + 1,
    end: Math.min(items.length, startIndex + CAMPAIGN_PAGE_SIZE),
    items: items.slice(startIndex, startIndex + CAMPAIGN_PAGE_SIZE),
  };
}

export function emptyCountyPlace(names: string[]) {
  const labeled = names.map((name) => `${name} County`);
  if (labeled.length === 1) return labeled[0];
  if (labeled.length === 2) return `${labeled[0]} or ${labeled[1]}`;
  return "these counties";
}

export function countPlace(names: string[]) {
  if (names.length === 0) return "";
  if (names.length === 1) return ` in ${names[0]} County`;
  if (names.length === 2) return ` in ${names[0]} and ${names[1]} Counties`;
  return ` in ${names.length} counties`;
}

// Several selected counties are applied here because the open-campaign
// request accepts one county id at a time. Null means a selected name did
// not resolve, which is a failed filter rather than "all counties".
export function selectedCountyIds(names: string[], counties: County[]) {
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

export function searchCampaigns(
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

function searchOpportunityCampaigns(campaigns: Campaign[], query: string) {
  const search = query.trim().toLowerCase();
  if (!search) return campaigns;
  return campaigns.filter((campaign) =>
    [campaign.name, campaign.description ?? ""].some((value) => value.toLowerCase().includes(search)));
}

export function filterCampaignCatalog({
  campaigns,
  filters,
  businesses,
  counties,
  countyStatus,
  countyLookupSettled = false,
  mode,
}: {
  campaigns: Campaign[];
  filters: CampaignFilters;
  businesses: { business_id: number; name: string }[];
  counties: County[];
  countyStatus: CountyLookupStatus;
  // True only after the county rows are the completed lookup, including a
  // completed empty list. An empty placeholder with status "ready" stays loading.
  countyLookupSettled?: boolean;
  mode: "discover" | "opportunity";
}): CampaignCatalog {
  const hasCounty = filters.counties.length > 0;
  const rowsReady = countyStatus === "ready" && (counties.length > 0 || countyLookupSettled);
  const selectedIds = hasCounty && rowsReady
    ? selectedCountyIds(filters.counties, counties)
    : null;
  const failed = hasCounty && (
    countyStatus === "error"
    || (rowsReady && selectedIds === null)
  );
  const pending = hasCounty && !failed && !rowsReady;
  const inCounty = !hasCounty
    ? campaigns
    : selectedIds
      ? campaigns.filter((campaign) => campaign.county_ids.some((id) => selectedIds.has(id)))
      : [];
  const offered = filters.offer
    ? inCounty.filter((campaign) => campaign.offer_type === filters.offer)
    : inCounty;
  const matched = pending || failed
    ? []
    : mode === "opportunity"
      ? searchOpportunityCampaigns(offered, filters.query)
      : searchCampaigns(offered, filters.query, businesses, counties);
  return {
    pending,
    failed,
    countyEmpty: hasCounty && !pending && !failed && inCounty.length === 0,
    matched,
  };
}
