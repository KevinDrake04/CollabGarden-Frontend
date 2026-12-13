/**
 * Frontend availability for campaigns whose end date has passed.
 *
 * GET /api/v1/campaigns?status=open does not check ends_on, and applying does
 * not either. These helpers hide past-end campaigns from discovery and from
 * new applications in this app. They do not update campaign records.
 *
 * A campaign is unavailable when ends_on is a calendar date before today's
 * local date. The end date itself is still available. A missing or non-ISO
 * end date is not treated as expired.
 */

export function localDateStamp(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function campaignEndHasPassed(endsOn: string | null | undefined, today = localDateStamp()) {
  if (!endsOn || !/^\d{4}-\d{2}-\d{2}$/.test(endsOn)) return false;
  return endsOn < today;
}

export function isAvailableOpportunity(
  campaign: { status: string; ends_on?: string | null },
  today = localDateStamp(),
) {
  return campaign.status === "open" && !campaignEndHasPassed(campaign.ends_on, today);
}

// A withdrawn application keeps its row, and a later submission reuses it.
// Pending, accepted, and rejected applications still occupy the campaign.
export function applicationBlocksOpportunity(status: string) {
  return status !== "withdrawn";
}
