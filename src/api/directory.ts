/// <reference types="vite/client" />

import { countyNameKey } from "../utils/countyNames";

// Railway API data used by the directory and profile pages.
export type DirectoryType = "business" | "creator";

export type County = {
  county_id: number;
  name: string;
  state: string;
};

export type DirectoryEntry = {
  id: string;
  name: string;
  category: string;
  county: string;
  imageUrl?: string;
};

export type Business = {
  business_id: number;
  name: string;
  category: string | null;
  logo_url: string | null;
  description: string | null;
  offer_types: string[] | null;
  county_ids: number[] | null;
};

type SamplePost = {
  url?: string | null;
  caption?: string | null;
};

type SocialLink = {
  platform: string;
  url: string;
};

export type Creator = {
  creator_id: number;
  display_name: string;
  niche: string | null;
  photo_url: string | null;
  bio: string | null;
  follower_range: string | null;
  county_id: number | null;
  sample_posts: SamplePost[] | null;
  // Missing or empty for creators saved before social links existed.
  social_links?: SocialLink[] | null;
};

export class ApiError extends Error {
  status: number;

  constructor(status: number) {
    super(`API request failed: ${status}`);
    this.name = "ApiError";
    this.status = status;
  }
}

export function countyNamesForIds(
  ids: number[] | null | undefined,
  counties: County[],
) {
  const names: string[] = [];
  for (const id of ids ?? []) {
    const match = counties.find((county) => county.county_id === id);
    if (match && !names.includes(match.name)) names.push(match.name);
  }
  return names;
}

export function countyNameForId(
  id: number | null | undefined,
  counties: County[],
) {
  if (id == null) return "";
  return counties.find((county) => county.county_id === id)?.name ?? "";
}

function businessCountyNames(
  ids: number[] | null | undefined,
  counties: County[],
) {
  return countyNamesForIds(ids, counties).join(", ");
}

export function profilePath(entry: Pick<DirectoryEntry, "id">) {
  const businessId = /^business-(\d+)$/.exec(entry.id)?.[1];
  if (businessId) return `/businesses/${businessId}`;
  const creatorId = /^creator-(\d+)$/.exec(entry.id)?.[1];
  if (creatorId) return `/creators/${creatorId}`;
  return "/discover";
}

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const baseUrl = import.meta.env.VITE_API_URL?.replace(/\/$/, "");
  if (!baseUrl) throw new Error("Missing VITE_API_URL in .env.local");

  const response = await fetch(`${baseUrl}${path}`, { signal });
  if (!response.ok) throw new ApiError(response.status);
  return response.json() as Promise<T>;
}

export async function getCounties(signal: AbortSignal): Promise<County[]> {
  return get<County[]>("/api/v1/counties?state=NJ", signal);
}

async function getDirectory(
  type: DirectoryType,
  selected: County[],
  counties: County[],
  signal: AbortSignal,
  force: boolean,
): Promise<Saved<DirectoryEntry[]>> {
  if (type === "creator") {
    const { value: creators, savedAt } = await loadCreators(signal, force);
    const selectedIds = new Set(selected.map((county) => county.county_id));

    const entries = creators
      .filter((creator) => {
        if (selected.length === 0) return true;
        return creator.county_id != null && selectedIds.has(creator.county_id);
      })
      .map((creator) => ({
        id: `creator-${creator.creator_id}`,
        name: creator.display_name,
        category: creator.niche || "Creator",
        county: countyNameForId(creator.county_id, counties),
        imageUrl: creator.photo_url ?? undefined,
      }));
    return { value: entries, savedAt };
  }

  // Ask for each selected county with county_id, then keep one card per business.
  // county_ids on the business lists every county it operates in.
  const unfiltered = selected.length === 0 ? await loadBusinessList(force) : null;
  const groups = unfiltered ? [unfiltered.value] : await Promise.all(selected.map((county) =>
    get<Business[]>(`/api/v1/businesses?county_id=${county.county_id}`, signal),
  ));

  const unique = new Map<string, DirectoryEntry>();
  for (const businesses of groups) {
    for (const business of businesses) {
      const id = `business-${business.business_id}`;
      if (!unique.has(id)) {
        unique.set(id, {
          id,
          name: business.name,
          category: business.category || "Business",
          county: businessCountyNames(business.county_ids, counties),
          imageUrl: business.logo_url ?? undefined,
        });
      }
    }
  }
  return { value: [...unique.values()], savedAt: unfiltered?.savedAt ?? Date.now() };
}

// In-memory only. These maps outlive page components, so going back to a
// page can show the last result instead of a loading skeleton.
const CACHE_MS = 60_000;

type Saved<T> = {
  value: T;
  savedAt: number;
};

export function isFresh(savedAt: number) {
  return Date.now() - savedAt < CACHE_MS;
}

let savedCounties: Saved<County[]> | null = null;
let countyGeneration = 0;

type CountyFlight = {
  promise: Promise<County[]>;
  failed: boolean;
};

let countyFlight: CountyFlight | null = null;

export function readCounties() {
  return savedCounties;
}

// Pass force when the saved list is stale and should be requested again.
// A retry after a failed lookup starts a new request even if that failed
// request is still recorded as in flight. A healthy in-flight request is shared.
export function loadCounties(force = false) {
  if (!force && savedCounties && isFresh(savedCounties.savedAt)) {
    return Promise.resolve(savedCounties.value);
  }
  if (countyFlight && !(force && countyFlight.failed)) return countyFlight.promise;

  const generation = ++countyGeneration;
  const controller = new AbortController();
  const flight: CountyFlight = { failed: false, promise: Promise.resolve([]) };
  flight.promise = getCounties(controller.signal)
    .then((counties) => {
      if (generation === countyGeneration) {
        savedCounties = { value: counties, savedAt: Date.now() };
      }
      return counties;
    })
    .catch((error: unknown) => {
      flight.failed = true;
      throw error;
    })
    .finally(() => {
      if (countyFlight === flight) countyFlight = null;
    });

  countyFlight = flight;
  return flight.promise;
}

let savedBusinesses: Saved<Business[]> | null = null;
let businessListRequest: Promise<Saved<Business[]>> | null = null;

function loadBusinessList(force = false) {
  if (!force && savedBusinesses && isFresh(savedBusinesses.savedAt)) return Promise.resolve(savedBusinesses);
  if (businessListRequest) return businessListRequest;

  businessListRequest = get<Business[]>("/api/v1/businesses", new AbortController().signal)
    .then((businesses) => {
      savedBusinesses = { value: businesses, savedAt: Date.now() };
      return savedBusinesses;
    })
    .finally(() => { businessListRequest = null; });
  return businessListRequest;
}

export async function loadBusinesses() {
  return (await loadBusinessList()).value;
}

let savedCreators: Saved<Creator[]> | null = null;
let creatorListRequest: Promise<Saved<Creator[]>> | null = null;

function loadCreators(signal: AbortSignal, force: boolean) {
  if (!force && savedCreators && isFresh(savedCreators.savedAt)) {
    return Promise.resolve(savedCreators);
  }
  if (creatorListRequest) return creatorListRequest;

  creatorListRequest = get<Creator[]>("/api/v1/creators", signal)
    .then((creators) => {
      savedCreators = { value: creators, savedAt: Date.now() };
      return savedCreators;
    })
    .finally(() => {
      creatorListRequest = null;
    });
  return creatorListRequest;
}

export function directoryCacheKey(
  type: DirectoryType,
  counties: string[],
  query = "",
) {
  return `${type}|${[...counties].sort().join(",")}|${query.trim().toLowerCase()}`;
}

export function searchEntries(entries: DirectoryEntry[], query: string) {
  const search = query.trim().toLowerCase();
  if (!search) return entries;
  return entries.filter((entry) =>
    [entry.name, entry.category, entry.county].some((value) =>
      value.toLowerCase().includes(search),
    ),
  );
}

const directoryCache = new Map<string, Saved<DirectoryEntry[]>>();
const directoryRequests = new Map<string, Promise<DirectoryEntry[]>>();

export function readDirectory(
  type: DirectoryType,
  selectedCounties: string[],
  query = "",
) {
  const saved = directoryCache.get(directoryCacheKey(type, selectedCounties));
  if (!saved) return null;
  return {
    entries: searchEntries(saved.value, query),
    savedAt: saved.savedAt,
  };
}

export function loadDirectory(type: DirectoryType, selectedCounties: string[], force = false) {
  const key = directoryCacheKey(type, selectedCounties);
  const pending = directoryRequests.get(key);
  if (pending) return pending;

  const controller = new AbortController();
  const request = loadCounties()
    .then((counties) => {
      const missing = new Set(selectedCounties.map(countyNameKey));
      const selected = counties.filter((county) =>
        Number.isInteger(county?.county_id)
        && typeof county.name === "string"
        && missing.delete(countyNameKey(county.name)),
      );
      if (missing.size > 0) {
        // Retry must reload the incomplete lookup and replace any saved result for this view.
        if (savedCounties?.value === counties) savedCounties = null;
        directoryCache.delete(key);
        throw new Error("The county list is missing a selected county.");
      }
      return getDirectory(type, selected, counties, controller.signal, force);
    })
    .then((saved) => {
      directoryCache.set(key, saved);
      return saved.value;
    })
    .finally(() => {
      if (directoryRequests.get(key) === request) directoryRequests.delete(key);
    });

  directoryRequests.set(key, request);
  return request;
}

type SavedBusiness = {
  business: Business;
  savedAt: number;
};

type SavedCreator = {
  creator: Creator;
  savedAt: number;
};

const businessCache = new Map<number, SavedBusiness>();
const creatorCache = new Map<number, SavedCreator>();
const profileRequests = new Map<string, Promise<SavedBusiness | SavedCreator>>();

export function readBusiness(id: number) {
  return businessCache.get(id) ?? null;
}

export function readCreator(id: number) {
  return creatorCache.get(id) ?? null;
}

export function loadBusiness(id: number, force = false) {
  const key = `business:${id}`;
  const pending = profileRequests.get(key) as Promise<SavedBusiness> | undefined;
  if (pending) return pending;
  const cached = readBusiness(id);
  if (!force && cached && isFresh(cached.savedAt)) return Promise.resolve(cached);

  const request = get<Business>(`/api/v1/businesses/${id}`).then((business) => {
    if (business?.business_id !== id) throw new ApiError(404);
    const saved = { business, savedAt: Date.now() };
    businessCache.set(id, saved);
    return saved;
  }).finally(() => {
    if (profileRequests.get(key) === request) profileRequests.delete(key);
  });

  profileRequests.set(key, request);
  return request;
}

export function loadCreator(id: number, force = false) {
  const key = `creator:${id}`;
  const pending = profileRequests.get(key) as Promise<SavedCreator> | undefined;
  if (pending) return pending;
  const cached = readCreator(id);
  if (!force && cached && isFresh(cached.savedAt)) return Promise.resolve(cached);

  const request = get<Creator>(`/api/v1/creators/${id}`).then((creator) => {
    if (creator?.creator_id !== id) throw new ApiError(404);
    const saved = { creator, savedAt: Date.now() };
    creatorCache.set(id, saved);
    return saved;
  }).finally(() => {
    if (profileRequests.get(key) === request) profileRequests.delete(key);
  });

  profileRequests.set(key, request);
  return request;
}
