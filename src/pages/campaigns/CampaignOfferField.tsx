import { AppSelect } from "../../components";
import { readOfferParam, type CampaignOfferFilter } from "./campaignDiscovery";

const offerOptions = [
  { value: "all", label: "All offers" },
  { value: "gifted", label: "Gifted" },
  { value: "dining", label: "Dining" },
  { value: "paid", label: "Paid" },
];

export function CampaignOfferField({
  value,
  onChange,
}: {
  value: CampaignOfferFilter;
  onChange: (offer: CampaignOfferFilter) => void;
}) {
  return (
    <AppSelect
      label="Offer"
      name="offer"
      value={value || "all"}
      onChange={(next) => onChange(next === "all" ? "" : readOfferParam(next))}
      options={offerOptions}
    />
  );
}
