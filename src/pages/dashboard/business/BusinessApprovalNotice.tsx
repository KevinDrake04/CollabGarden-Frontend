import type { BusinessProfile } from "../../../api/businessProfile";
import { AppNotice } from "../../../components";

export function BusinessApprovalNotice({
  profile,
  businessId,
}: {
  profile: BusinessProfile | null | undefined;
  businessId: number | null;
}) {
  // The approval status belongs to the signed-in profile, which can differ from the selected business.
  if (!profile || profile.business_id !== businessId || profile.status !== "pending") return null;
  const name = profile.name.trim();
  const subject = name ? `${name} is pending approval.` : "This business is pending approval.";
  return (
    <AppNotice
      tone="info"
      message={`${subject} Public profile and campaign visibility may be limited while approval is pending.`}
    />
  );
}
