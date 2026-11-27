import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { getCounties, type County } from "../../api/directory";
import {
  AdminApiError,
  isAbort,
  listAccounts,
  listAdminCampaigns,
  listBusinessNames,
  listWaitlist,
  type AccountSummary,
  type BusinessName,
  type CampaignQuery,
  type CampaignRecord,
  type WaitlistEntry,
  type WaitlistQuery,
} from "../../api/admin";
import { expireSession, isCurrentSession, type Session } from "../auth/session";

export type Resource<T> = {
  status: "loading" | "ready" | "error";
  message: string;
  data: T;
};

type AccountsByStatus = {
  pending: AccountSummary[];
  approved: AccountSummary[];
  suspended: AccountSummary[];
};

const emptyAccounts: AccountsByStatus = {
  pending: [],
  approved: [],
  suspended: [],
};

function resource<T>(data: T, status: Resource<T>["status"] = "loading"): Resource<T> {
  return { status, message: "", data };
}

function toMessage(error: unknown) {
  if (error instanceof AdminApiError) return error.message;
  if (error instanceof Error && error.message.includes("VITE_API_URL")) return error.message;
  return "Couldn't load administrator data.";
}

function isUnauthorized(error: unknown) {
  return error instanceof AdminApiError && error.status === 401;
}

function useFilteredList<T, Query>(
  session: Session | null,
  query: Query | null,
  retry: number,
  list: (token: string, query: Query, signal: AbortSignal) => Promise<T[]>,
) {
  const [result, setResult] = useState<{ query: Query; resource: Resource<T[]> } | null>(null);

  useEffect(() => {
    if (!session || !query || !isCurrentSession(session)) return;
    const controller = new AbortController();
    const { signal } = controller;
    const active = () => !signal.aborted && isCurrentSession(session);

    setResult({ query, resource: resource([]) });
    list(session.accessToken, query, signal)
      .then((data) => {
        if (active()) setResult({ query, resource: resource(data, "ready") });
      })
      .catch((error: unknown) => {
        if (!active() || isAbort(error)) return;
        if (isUnauthorized(error)) {
          expireSession(session);
          return;
        }
        setResult({ query, resource: { status: "error", message: toMessage(error), data: [] } });
      });
    return () => controller.abort();
  }, [session, query, retry, list]);

  if (!session || !query) return null;
  return result?.query === query ? result.resource : resource<T[]>([]);
}

export function useAdminData({ session, preview, waitlistQuery, campaignQuery }: {
  session: Session | null;
  preview: "loading" | "empty" | null;
  waitlistQuery: WaitlistQuery | null;
  campaignQuery: CampaignQuery | null;
}) {
  const [retry, setRetry] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [counties, setCounties] = useState<County[]>([]);
  const [businesses, setBusinesses] = useState<BusinessName[]>([]);
  const [accounts, setAccounts] = useState(() => resource(emptyAccounts));
  const [waitlist, setWaitlist] = useState(() => resource<WaitlistEntry[]>([]));
  const [campaigns, setCampaigns] = useState(() => resource<CampaignRecord[]>([]));

  useEffect(() => {
    if (!session || !isCurrentSession(session)) return;
    const controller = new AbortController();
    const { signal } = controller;
    const token = session.accessToken;
    const active = () => !signal.aborted && isCurrentSession(session);
    setRefreshing(retry > 0);

    const load = <T>(request: Promise<T>, setResource: Dispatch<SetStateAction<Resource<T>>>) => {
      setResource((current) => resource(current.data, current.status === "ready" ? "ready" : "loading"));
      return request.then((data) => {
        if (active()) setResource(resource(data, "ready"));
      }).catch((error: unknown) => {
        if (!active() || isAbort(error)) return;
        if (isUnauthorized(error)) {
          expireSession(session);
          return;
        }
        setResource((current) => ({
          status: current.status === "ready" ? "ready" : "error",
          message: toMessage(error),
          data: current.data,
        }));
      });
    };

    const accountLists = Promise.all([
      listAccounts(token, "pending", signal),
      listAccounts(token, "approved", signal),
      listAccounts(token, "suspended", signal),
    ]).then(([pending, approved, suspended]) => ({ pending, approved, suspended }));
    void Promise.all([
      load(accountLists, setAccounts),
      load(listWaitlist(token, {}, signal), setWaitlist),
      load(listAdminCampaigns(token, {}, signal), setCampaigns),
    ]).then(() => {
      if (active()) setRefreshing(false);
    });

    void Promise.all([
      getCounties(signal).catch(() => []),
      listBusinessNames(signal).catch(() => []),
    ]).then(([countyRows, businessRows]) => {
      if (!active()) return;
      setCounties(countyRows);
      setBusinesses(businessRows);
    });
    return () => controller.abort();
  }, [session, retry]);

  const waitlistView = useFilteredList(session, preview ? null : waitlistQuery, retry, listWaitlist);
  const campaignView = useFilteredList(session, preview ? null : campaignQuery, retry, listAdminCampaigns);
  const previewStatus = preview === "empty" ? "ready" : "loading";

  return {
    reload: () => setRetry((value) => value + 1),
    refreshing: !preview && refreshing,
    accountRefreshError: !preview && accounts.status === "ready" ? accounts.message : "",
    waitlistRefreshError: !preview && waitlist.status === "ready" ? waitlist.message : "",
    campaignRefreshError: !preview && campaigns.status === "ready" ? campaigns.message : "",
    counties,
    businesses,
    accounts: preview ? resource(emptyAccounts, previewStatus) : accounts,
    waitlist: preview ? resource<WaitlistEntry[]>([], previewStatus) : waitlist,
    campaigns: preview ? resource<CampaignRecord[]>([], previewStatus) : campaigns,
    waitlistView,
    campaignView,
  };
}
