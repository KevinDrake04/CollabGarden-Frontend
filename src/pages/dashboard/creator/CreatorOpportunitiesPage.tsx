import { AppButton, AppNotice, DashboardEmptyState, LoadingSkeleton } from "../../../components";
import {
  CreatorApplicationFeedback,
  CreatorApplicationHistory,
  useCreatorApplications,
} from "../../campaigns/CreatorApplications";
import { OpportunityList, useOpportunities } from "../../campaigns/OpportunityList";
import {
  AccountCheck,
  titleClass,
  useWorkspaceSession,
  WorkspaceAccess,
} from "../shared/workspaceSession";

export default function CreatorOpportunitiesPage() {
  const { session, accountState, accountError, retry } = useWorkspaceSession();
  const ready = accountState === "ready" && session?.role === "creator";
  const applications = useCreatorApplications(ready ? session : null);
  const { load: opportunities, retry: retryOpportunities } = useOpportunities(ready);

  if (!session || session.role !== "creator") {
    return (
      <WorkspaceAccess
        title="Opportunities"
        role="creator"
        session={session}
        from="/dashboard/creator/opportunities"
        signedOut="Sign in with a creator account to see open campaigns."
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="max-w-2xl">
        <h1 className={titleClass}>Opportunities</h1>
        <p className="mt-2 text-base text-[var(--cg-muted)]">
          Apply to open campaigns from local businesses and check your application status.
        </p>
      </div>

      <AccountCheck state={accountState} message={accountError} onRetry={retry} />

      {ready && (
        <section aria-label="My applications" className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold text-[var(--cg-primary-dark)]">My applications</h2>
          <CreatorApplicationFeedback applications={applications} />
          {applications.load.status === "ready" && (
            <CreatorApplicationHistory items={applications.load.items} />
          )}
        </section>
      )}

      {ready && opportunities.status === "loading" && (
        <div className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Loading open campaigns">
          <LoadingSkeleton lines={3} />
          <LoadingSkeleton lines={3} />
        </div>
      )}
      {ready && opportunities.status === "error" && (
        <div className="space-y-3">
          <AppNotice tone="error" message={opportunities.message} />
          <AppButton variant="secondary" onPress={retryOpportunities}>
            Try again
          </AppButton>
        </div>
      )}
      {ready && opportunities.status === "ready" && opportunities.campaigns.length === 0 && (
        <DashboardEmptyState title="No open campaigns" message="Check back for new collaborations from local businesses." />
      )}
      {ready && opportunities.status === "ready" && opportunities.campaigns.length > 0 && (
        <OpportunityList
          campaigns={opportunities.campaigns}
          businesses={opportunities.businesses}
          counties={opportunities.counties}
          session={session}
          applications={applications}
        />
      )}
    </div>
  );
}
