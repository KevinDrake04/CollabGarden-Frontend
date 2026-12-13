import { useEffect, useState } from "react";
import { Link } from "react-router";
import { CreatorProfileLinks } from "../../../components";
import { loadBusiness, loadCounties, loadCreator, type County } from "../../../api/directory";
import { countyLabel } from "./campaignLabels";
import { businessPath } from "./selectedBusiness";
import { textLinkClass } from "./workspaceSession";

export function PrivateContactNote() {
  return (
    <p className="text-sm leading-6 text-[var(--cg-muted)]">
      Private contact details are not shared in CollabGarden. Email addresses and phone numbers stay on each account.
    </p>
  );
}

export function savedTermsNote(status: string | null | undefined) {
  if (status === "closed") {
    return "This campaign is closed, so its saved dates, offer, and deliverable requirements could not be loaded.";
  }
  return "The saved dates, offer, and deliverable requirements could not be loaded for this campaign.";
}

export function MapSearchLink({ name, county }: { name: string; county: string }) {
  const query = `${name}, ${county}`;
  const href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  return (
    <p className="text-sm leading-6">
      <a href={href} target="_blank" rel="noopener noreferrer" className={textLinkClass}>
        {`Search map for ${name}`}
      </a>
      <span className="mt-1 block text-xs leading-5 text-[var(--cg-muted)]">
        Map search using the public business name and county. This is not a verified street address.
      </span>
    </p>
  );
}

export function BusinessProfileLink({
  businessId,
  label = "Business profile",
  returnState,
}: {
  businessId: number;
  label?: string;
  returnState?: { returnTo: string };
}) {
  return (
    <Link to={`/businesses/${businessId}`} state={returnState} className={textLinkClass}>
      {label}
    </Link>
  );
}

export function CreatorDeliverableLink({ campaignId }: { campaignId: number }) {
  const params = new URLSearchParams({ campaign: String(campaignId) });
  return (
    <Link to={`/dashboard/creator/deliverables?${params}`} className={textLinkClass}>
      Open deliverables
    </Link>
  );
}

export function BusinessReviewLink({ businessId, campaignId }: { businessId: number; campaignId: number }) {
  return (
    <Link
      to={businessPath("/dashboard/business/review", businessId, { campaign: campaignId })}
      className={textLinkClass}
    >
      Open deliverables
    </Link>
  );
}

export function CampaignApplicationsLink({
  businessId,
  campaignId,
  status = "open",
}: {
  businessId: number;
  campaignId: number;
  status?: string | null;
}) {
  const listed = status === "closed" || status === "draft" || status === "open" ? status : "open";
  return (
    <Link
      to={businessPath("/dashboard/business/campaigns", businessId, { status: listed, campaign: campaignId })}
      className={textLinkClass}
    >
      View applications
    </Link>
  );
}

export function PublicCreatorSocialLinks({ creatorId }: { creatorId: number }) {
  const [links, setLinks] = useState<Array<{ platform: string; url: string }> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    setLinks(null);
    setFailed(false);
    loadCreator(creatorId)
      .then((saved) => {
        if (!current) return;
        setLinks(saved.creator.social_links ?? []);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [creatorId]);

  if (failed) {
    return <p className="text-xs leading-5 text-[var(--cg-muted)]">Public social links could not be loaded.</p>;
  }
  if (!links) return null;
  if (links.length === 0) {
    return <p className="text-xs leading-5 text-[var(--cg-muted)]">No public social links on this profile.</p>;
  }
  return <CreatorProfileLinks links={links} />;
}

export function BusinessMapSearch({
  businessId,
  countyIds,
}: {
  businessId: number;
  countyIds?: number[];
}) {
  const [name, setName] = useState("");
  const [counties, setCounties] = useState<County[]>([]);
  const [profileCountyIds, setProfileCountyIds] = useState<number[]>([]);

  useEffect(() => {
    let current = true;
    loadBusiness(businessId)
      .then((saved) => {
        if (!current) return;
        setName(saved.business.name.trim());
        setProfileCountyIds(saved.business.county_ids ?? []);
      })
      .catch(() => {
        if (current) setName("");
      });
    loadCounties()
      .then((rows) => {
        if (current) setCounties(rows);
      })
      .catch(() => {
        if (current) setCounties([]);
      });
    return () => {
      current = false;
    };
  }, [businessId]);

  const ids = countyIds && countyIds.length > 0 ? countyIds : profileCountyIds;
  const place = ids.length > 0 ? countyLabel(ids, counties) : "";
  if (!name || !place || place === "No county listed" || counties.length === 0) return null;
  return <MapSearchLink name={name} county={place} />;
}
