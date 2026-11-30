import { Link } from "react-router";
import { RotateCw } from "lucide-react";
import { AppButton, AppNotice, EmptyState, LoadingSkeleton } from "../../components";
import { useLiveSession } from "../auth/session";
import { CreatorApplicationFeedback, useCreatorApplications } from "./CreatorApplications";
import { OpportunityList, useOpportunities } from "./OpportunityList";

export default function CampaignListPage() {
  const session = useLiveSession();
  const creator = session?.role === "creator" ? session : null;
  const applications = useCreatorApplications(creator);
  const { load, retry } = useOpportunities(true);
  const campaigns = load.status === "ready" ? load.campaigns : [];
  const countLabel = campaigns.length === 1 ? "open campaign" : "open campaigns";

  return (
    <div className="-mx-12 -mt-12 flex-1 bg-[#f8f8f0] max-[700px]:-mx-5 max-[700px]:-mt-8">
      <div className="mx-auto w-full min-w-0 max-w-6xl space-y-8 px-4 py-10 text-[var(--cg-text)] md:px-8 md:py-14">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <h1 className="font-bold tracking-tight text-[var(--cg-primary-dark)]">Campaigns</h1>
            <p className="mt-3 text-base">
              Open collaboration offers from New Jersey businesses. Drafts are not shown.
            </p>
          </div>
          <Link
            to={session?.role === "creator" ? "/dashboard/creator/opportunities" : "/campaigns/new"}
            className="inline-flex min-h-10 w-full items-center justify-center rounded-xl bg-[var(--cg-primary)] px-4 py-2 text-sm font-semibold text-white no-underline sm:w-auto"
          >
            {session?.role === "creator" ? "My opportunities" : "Post a campaign"}
          </Link>
        </div>

        {creator && <CreatorApplicationFeedback applications={applications} />}
        {!session && load.status === "ready" && campaigns.length > 0 && (
          <Link to="/login" state={{ from: "/campaigns" }} className="text-sm font-semibold text-[var(--cg-primary-dark)]">
            Log in as a creator to apply
          </Link>
        )}

        {load.status === "loading" ? (
          <div className="grid gap-4 md:grid-cols-2" aria-label="Loading campaigns">
            <LoadingSkeleton />
            <div className="hidden md:block"><LoadingSkeleton /></div>
          </div>
        ) : load.status === "error" ? (
          <div role="alert" className="space-y-3">
            <AppNotice tone="error" message="Couldn't load campaigns. Please try again." />
            <AppButton variant="secondary" onPress={retry}>
              <RotateCw aria-hidden="true" className="size-4!" />
              Try again
            </AppButton>
          </div>
        ) : campaigns.length === 0 ? (
          <EmptyState
            title="No open campaigns"
            description="Published campaigns will appear here. Drafts stay hidden."
            action={
              <Link
                to={session?.role === "creator" ? "/dashboard/creator/opportunities" : "/campaigns/new"}
                className="inline-flex min-h-10 items-center justify-center rounded-xl bg-[var(--cg-primary)] px-4 py-2 text-sm font-semibold text-white no-underline"
              >
                {session?.role === "creator" ? "My opportunities" : "Post a campaign"}
              </Link>
            }
          />
        ) : (
          <>
            <p className="text-sm font-medium" aria-live="polite">
              {campaigns.length} {countLabel}
            </p>
            <OpportunityList
              campaigns={campaigns}
              businesses={load.businesses}
              counties={load.counties}
              session={creator}
              applications={applications}
              publicList
            />
          </>
        )}
      </div>
    </div>
  );
}
