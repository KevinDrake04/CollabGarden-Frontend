import { type ReactNode, useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { Campaign, CampaignInput, DeliverableRequirement, OfferType } from "../../api/campaigns";
import { AppButton, AppInput, AppNotice, AppSelect, AppTextarea } from "../../components";
import type { PublishedRequirementsCheck } from "./publicationResult";

const deliverableTypeOptions = [
  { value: "post", label: "Post" },
  { value: "story", label: "Story" },
  { value: "reel", label: "Reel" },
] as const;

type DeliverableType = (typeof deliverableTypeOptions)[number]["value"];

const deliverableTypeValues = new Set<string>(deliverableTypeOptions.map((option) => option.value));

type DeliverableRequirementDraft = {
  key: string;
  deliverableType: string;
  quantity: string;
};

export type CampaignFormValues = {
  name: string;
  description: string;
  requirements: DeliverableRequirementDraft[];
  startsOn: string;
  endsOn: string;
  countyIds: number[];
  offerType: string;
};

type RequirementRowErrors = {
  deliverableType?: string;
  quantity?: string;
};

export type CampaignFormErrors = {
  name?: string;
  description?: string;
  startsOn?: string;
  endsOn?: string;
  countyIds?: string;
  offerType?: string;
  requirements?: string;
  requirementRows?: Record<string, RequirementRowErrors>;
};

let nextRequirementKey = 1;

function blankRequirement(): DeliverableRequirementDraft {
  const key = `requirement-${nextRequirementKey}`;
  nextRequirementKey += 1;
  return { key, deliverableType: "", quantity: "" };
}

function isDeliverableType(value: string): value is DeliverableType {
  return deliverableTypeValues.has(value);
}

function parseQuantity(value: string) {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const quantity = Number(trimmed);
  if (!Number.isSafeInteger(quantity) || quantity < 1) return null;
  return quantity;
}

function toDeliverableRequirements(requirements: DeliverableRequirementDraft[]) {
  if (requirements.length === 0) return null;
  const parsed: DeliverableRequirement[] = [];
  for (const requirement of requirements) {
    if (!isDeliverableType(requirement.deliverableType)) return null;
    const quantity = parseQuantity(requirement.quantity);
    if (quantity == null) return null;
    parsed.push({ deliverable_type: requirement.deliverableType, quantity });
  }
  return parsed;
}

export function describeRequirements(requirements: DeliverableRequirementDraft[]) {
  return requirements
    .map((requirement) => {
      const label = deliverableTypeOptions.find((option) => option.value === requirement.deliverableType)?.label
        ?? requirement.deliverableType;
      const quantity = requirement.quantity.trim();
      if (!label || !quantity) return "";
      return `${quantity} ${label.toLowerCase()}${quantity === "1" ? "" : "s"}`;
    })
    .filter(Boolean)
    .join(", ");
}

export function hasCampaignErrors(errors: CampaignFormErrors) {
  if (
    errors.name
    || errors.description
    || errors.offerType
    || errors.startsOn
    || errors.endsOn
    || errors.countyIds
    || errors.requirements
  ) {
    return true;
  }
  return Object.values(errors.requirementRows ?? {}).some((row) => row.deliverableType || row.quantity);
}

type CampaignCounty = {
  county_id: number;
  name: string;
};

const offerOptions: { value: OfferType; label: string }[] = [
  { value: "gifted", label: "Gifted" },
  { value: "dining", label: "Dining" },
  { value: "paid", label: "Paid" },
];

function isOfferType(value: string): value is OfferType {
  return offerOptions.some((option) => option.value === value);
}

export function emptyCampaignForm(): CampaignFormValues {
  return {
    name: "",
    description: "",
    requirements: [blankRequirement()],
    startsOn: "",
    endsOn: "",
    countyIds: [],
    offerType: "",
  };
}

function dateInputValue(value: string | null | undefined) {
  if (!value) return "";
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match?.[1] ?? "";
}

export function campaignToFormValues(campaign: Campaign): CampaignFormValues {
  const saved = campaign.deliverable_requirements ?? [];
  const requirements = saved.length > 0
    ? saved.map((requirement) => ({
      ...blankRequirement(),
      deliverableType: requirement.deliverable_type,
      quantity: Number.isInteger(requirement.quantity) && requirement.quantity > 0
        ? String(requirement.quantity)
        : "",
    }))
    : [blankRequirement()];

  return {
    name: campaign.name ?? "",
    description: campaign.description ?? "",
    requirements,
    startsOn: dateInputValue(campaign.starts_on),
    endsOn: dateInputValue(campaign.ends_on),
    countyIds: (campaign.county_ids ?? []).filter((id) => Number.isInteger(id)),
    offerType: campaign.offer_type ?? "",
  };
}

export function campaignInputFromForm(values: CampaignFormValues, includeRequirements: boolean): CampaignInput | null {
  if (!isOfferType(values.offerType)) return null;
  const input: CampaignInput = {
    name: values.name.trim(),
    description: values.description.trim(),
    offer_type: values.offerType,
    starts_on: values.startsOn,
    ends_on: values.endsOn,
    county_ids: [...values.countyIds],
  };
  if (!includeRequirements) return input;
  const requirements = toDeliverableRequirements(values.requirements);
  if (!requirements) return null;
  return { ...input, deliverable_requirements: requirements };
}

export function validateCampaignForm(values: CampaignFormValues, includeRequirements = true): CampaignFormErrors {
  const errors: CampaignFormErrors = {};

  if (!values.name.trim()) errors.name = "Enter a campaign title.";
  if (!values.description.trim()) errors.description = "Enter a description.";
  if (includeRequirements) {
    if (values.requirements.length === 0) errors.requirements = "Add at least one deliverable requirement.";
    const requirementRows: Record<string, RequirementRowErrors> = {};
    for (const requirement of values.requirements) {
      const row: RequirementRowErrors = {};
      if (!isDeliverableType(requirement.deliverableType)) {
        row.deliverableType = "Select Post, Story, or Reel.";
      }
      if (parseQuantity(requirement.quantity) == null) {
        row.quantity = "Enter a positive whole number.";
      }
      if (row.deliverableType || row.quantity) requirementRows[requirement.key] = row;
    }
    if (Object.keys(requirementRows).length > 0) errors.requirementRows = requirementRows;
  }
  if (!values.offerType) errors.offerType = "Select an offer type.";
  else if (!isOfferType(values.offerType)) errors.offerType = "Select gifted, dining, or paid.";
  if (!values.startsOn) errors.startsOn = "Enter a start date.";
  if (!values.endsOn) errors.endsOn = "Enter an end date.";
  else if (values.startsOn && values.endsOn < values.startsOn) {
    errors.endsOn = "End date must be on or after the start date.";
  }
  if (values.countyIds.length === 0) errors.countyIds = "Select at least one county.";

  return errors;
}

type CampaignFormProps = {
  values: CampaignFormValues;
  errors: CampaignFormErrors;
  counties: CampaignCounty[];
  submitting: "draft" | "open" | null;
  onChange: (values: CampaignFormValues) => void;
  onSaveDraft: () => void;
  onPublish: () => void;
  actionsDisabled?: boolean;
  requirementsLocked?: boolean;
  requirementsCheck?: PublishedRequirementsCheck | null;
  saveMode?: "draft" | "open";
  variant?: "plain" | "page";
  banner?: ReactNode;
};

const cardClass = "scroll-mt-28 rounded-2xl border border-[var(--cg-border)] bg-white p-5 shadow-sm md:p-6";
const headingClass = "text-lg font-semibold text-[var(--cg-primary-dark)]";
const errorClass = "text-xs text-[var(--cg-error)]";

function CountyField({
  counties,
  selected,
  error,
  showLegend,
  labelId,
  disabled,
  onChange,
}: {
  counties: CampaignCounty[];
  selected: number[];
  error?: string;
  showLegend: boolean;
  labelId?: string;
  disabled: boolean;
  onChange: (countyIds: number[]) => void;
}) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const visible = counties.filter((county) => county.name.toLowerCase().includes(query));
  const selectedNames = counties
    .filter((county) => selected.includes(county.county_id))
    .map((county) => county.name);

  function toggle(countyId: number) {
    onChange(
      selected.includes(countyId)
        ? selected.filter((id) => id !== countyId)
        : [...selected, countyId],
    );
  }

  return (
    <fieldset
      className="min-w-0 space-y-2"
      disabled={disabled}
      aria-invalid={Boolean(error) || undefined}
      aria-labelledby={labelId}
    >
      {showLegend && (
        <legend className="text-sm font-medium text-[var(--cg-text)]">Counties</legend>
      )}
      <p className="text-sm">
        {selectedNames.length === 0 ? "None selected." : selectedNames.join(", ")}
      </p>

      <div className="rounded-xl border border-[var(--cg-border)] bg-white">
        <div className="flex items-center gap-2 border-b border-[var(--cg-border)] px-3">
          <Search size={16} className="shrink-0 text-[var(--cg-muted)]" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search counties"
            aria-label="Search counties"
            className="min-h-10 w-full min-w-0 bg-transparent text-sm outline-none"
          />
        </div>

        <div className="max-h-64 overflow-y-auto p-2" aria-label="Select counties">
          {visible.map((county) => {
            const checked = selected.includes(county.county_id);
            return (
              <label
                key={county.county_id}
                className={`flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm ${
                  checked
                    ? "bg-[var(--cg-background)] font-semibold text-[var(--cg-primary-dark)]"
                    : "text-[var(--cg-text)] hover:bg-[var(--cg-background)]"
                }`}
              >
                {county.name}
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(county.county_id)}
                  className="size-4 accent-[var(--cg-primary)]"
                />
              </label>
            );
          })}
          {visible.length === 0 && (
            <p className="px-3 py-4 text-center text-sm">No counties found.</p>
          )}
        </div>
      </div>

      {error && <div className={errorClass}>{error}</div>}
    </fieldset>
  );
}

function RequirementFields({
  values,
  errors,
  locked,
  disabled,
  requirementsCheck,
  onEdit,
  onRemove,
  onAdd,
}: {
  values: CampaignFormValues;
  errors: CampaignFormErrors;
  locked: boolean;
  disabled: boolean;
  requirementsCheck?: PublishedRequirementsCheck | null;
  onEdit: (key: string, patch: Partial<DeliverableRequirementDraft>) => void;
  onRemove: (key: string) => void;
  onAdd: () => void;
}) {
  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="text-sm font-medium text-[var(--cg-text)]">Deliverable requirements</legend>
      <p className="text-sm">
        {locked
          ? "Deliverable requirements cannot be changed after the campaign is published."
          : "Add each post, story, or reel and how many you need."}
      </p>

      {requirementsCheck?.status === "loading" && <p role="status" className="text-sm">Checking saved deliverable requirements...</p>}
      {requirementsCheck?.status === "error" && (
        <div className="space-y-3">
          <AppNotice tone="info" message="The campaign was published, but its saved deliverable requirements could not be verified." />
          <AppButton variant="secondary" isDisabled={disabled} onPress={requirementsCheck.retry}>
            Retry saved requirements
          </AppButton>
        </div>
      )}
      {!requirementsCheck && values.requirements.map((requirement, index) => {
        const rowErrors = errors.requirementRows?.[requirement.key];
        const position = index + 1;
        return (
          <div
            key={requirement.key}
            className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_9rem_auto] md:items-end"
          >
            <AppSelect
              label={`Type ${position}`}
              name={`deliverable-type-${requirement.key}`}
              value={requirement.deliverableType}
              onChange={(deliverableType) => onEdit(requirement.key, { deliverableType })}
              options={[...deliverableTypeOptions]}
              placeholder="Select a type"
              error={rowErrors?.deliverableType}
              disabled={disabled || locked}
              required
            />
            <AppInput
              label={`Quantity ${position}`}
              name={`deliverable-quantity-${requirement.key}`}
              type="number"
              value={requirement.quantity}
              onChange={(quantity) => onEdit(requirement.key, { quantity })}
              placeholder={locked ? undefined : "1"}
              error={rowErrors?.quantity}
              disabled={disabled || locked}
              required
            />
            <AppButton
              type="button"
              variant="secondary"
              className="w-full md:mb-0.5 md:w-auto"
              isDisabled={disabled || locked}
              onPress={() => onRemove(requirement.key)}
              aria-label={`Remove requirement ${position}`}
            >
              Remove
            </AppButton>
          </div>
        );
      })}

      {errors.requirements && <div className={errorClass}>{errors.requirements}</div>}

      {!requirementsCheck && (
        <AppButton
          type="button"
          variant="secondary"
          className="w-full sm:w-auto"
          isDisabled={disabled || locked}
          onPress={onAdd}
        >
          Add requirement
        </AppButton>
      )}
    </fieldset>
  );
}

function DetailFields({
  values,
  errors,
  locked,
  disabled,
  requirementsCheck,
  onChange,
  onEditRequirement,
  onRemoveRequirement,
  onAddRequirement,
}: {
  values: CampaignFormValues;
  errors: CampaignFormErrors;
  locked: boolean;
  disabled: boolean;
  requirementsCheck?: PublishedRequirementsCheck | null;
  onChange: (patch: Partial<CampaignFormValues>) => void;
  onEditRequirement: (key: string, patch: Partial<DeliverableRequirementDraft>) => void;
  onRemoveRequirement: (key: string) => void;
  onAddRequirement: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <AppInput
          label="Campaign title"
          name="campaign-title"
          value={values.name}
          onChange={(name) => onChange({ name })}
          placeholder="Spring tasting menu"
          error={errors.name}
          disabled={disabled}
          required
        />
        <AppSelect
          label="Offer type"
          name="offer-type"
          value={values.offerType}
          onChange={(offerType) => onChange({ offerType })}
          options={offerOptions}
          placeholder="Select an offer type"
          helper="Gifted, dining, or paid."
          error={errors.offerType}
          disabled={disabled}
          required
        />
      </div>

      <AppTextarea
        label="Description"
        name="description"
        value={values.description}
        onChange={(description) => onChange({ description })}
        placeholder="What creators should know about this collaboration."
        error={errors.description}
        disabled={disabled}
        required
        rows={4}
      />

      <RequirementFields
        values={values}
        errors={errors}
        locked={locked}
        disabled={disabled}
        requirementsCheck={requirementsCheck}
        onEdit={onEditRequirement}
        onRemove={onRemoveRequirement}
        onAdd={onAddRequirement}
      />
    </div>
  );
}

function ScheduleFields({
  values,
  errors,
  disabled,
  onChange,
}: {
  values: CampaignFormValues;
  errors: CampaignFormErrors;
  disabled: boolean;
  onChange: (patch: Partial<CampaignFormValues>) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <AppInput
        label="Start date"
        name="starts-on"
        type="date"
        value={values.startsOn}
        onChange={(startsOn) => onChange({ startsOn })}
        error={errors.startsOn}
        disabled={disabled}
        required
      />
      <AppInput
        label="End date"
        name="ends-on"
        type="date"
        value={values.endsOn}
        onChange={(endsOn) => onChange({ endsOn })}
        error={errors.endsOn}
        disabled={disabled}
        required
      />
    </div>
  );
}

function Actions({
  submitting,
  onSaveDraft,
  onPublish,
  showHint,
  actionsDisabled,
  saveMode,
}: {
  submitting: "draft" | "open" | null;
  onSaveDraft: () => void;
  onPublish: () => void;
  showHint: boolean;
  actionsDisabled: boolean;
  saveMode: "draft" | "open";
}) {
  const busy = submitting !== null;
  const openCampaign = saveMode === "open";

  return (
    <div className="space-y-3" aria-busy={busy}>
      {showHint && (
        <p className="text-sm">
          {openCampaign
            ? "Saving keeps this campaign open. Deliverable requirements stay as they were published."
            : "Save Draft keeps the offer unpublished. Publish sets the campaign status to open."}
        </p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
        {!openCampaign && (
          <AppButton
            type="button"
            variant="secondary"
            className="w-full sm:w-auto"
            isDisabled={busy || actionsDisabled}
            onPress={onSaveDraft}
          >
            {submitting === "draft" ? "Saving draft..." : "Save Draft"}
          </AppButton>
        )}
        <AppButton
          type="button"
          className="w-full sm:w-auto"
          isDisabled={busy || actionsDisabled}
          onPress={onPublish}
        >
          {openCampaign
            ? (submitting === "open" ? "Saving..." : "Save changes")
            : (submitting === "open" ? "Publishing..." : "Publish")}
        </AppButton>
      </div>
    </div>
  );
}

function firstErrorSection(errors: CampaignFormErrors) {
  if (
    errors.name
    || errors.description
    || errors.offerType
    || errors.requirements
    || Object.values(errors.requirementRows ?? {}).some((row) => row.deliverableType || row.quantity)
  ) {
    return "campaign-details";
  }
  if (errors.startsOn || errors.endsOn) return "campaign-schedule";
  if (errors.countyIds) return "campaign-counties";
  return null;
}

function scrollBelowHeader(element: HTMLElement) {
  element.style.scrollMarginTop = "7rem";
  element.scrollIntoView({ block: "start" });
}

export default function CampaignForm({
  values,
  errors,
  counties,
  submitting,
  onChange,
  onSaveDraft,
  onPublish,
  actionsDisabled = false,
  requirementsLocked = false,
  requirementsCheck,
  saveMode = "draft",
  variant = "plain",
  banner,
}: CampaignFormProps) {
  const checkingRequirements = requirementsCheck?.status === "loading";
  const disabled = submitting !== null || checkingRequirements;
  const latest = useRef(values);
  latest.current = values;

  useEffect(() => {
    if (variant !== "page") return;
    const sectionId = firstErrorSection(errors);
    if (!sectionId) return;
    const section = document.getElementById(sectionId);
    if (!section) return;
    const invalid = section.querySelector<HTMLElement>("[aria-invalid='true']");
    scrollBelowHeader(invalid ?? section);
  }, [errors, variant]);

  function update(patch: Partial<CampaignFormValues>) {
    if (disabled) return;
    const next = { ...latest.current, ...patch };
    latest.current = next;
    onChange(next);
  }

  function editRequirement(key: string, patch: Partial<DeliverableRequirementDraft>) {
    if (requirementsLocked) return;
    update({
      requirements: latest.current.requirements.map((item) => (
        item.key === key ? { ...item, ...patch } : item
      )),
    });
  }

  function removeRequirement(key: string) {
    if (requirementsLocked) return;
    update({
      requirements: latest.current.requirements.filter((item) => item.key !== key),
    });
  }

  function addRequirement() {
    if (requirementsLocked) return;
    update({ requirements: [...latest.current.requirements, blankRequirement()] });
  }

  const details = (
    <DetailFields
      values={values}
      errors={errors}
      locked={requirementsLocked}
      disabled={disabled}
      requirementsCheck={requirementsCheck}
      onChange={update}
      onEditRequirement={editRequirement}
      onRemoveRequirement={removeRequirement}
      onAddRequirement={addRequirement}
    />
  );
  const schedule = <ScheduleFields values={values} errors={errors} disabled={disabled} onChange={update} />;
  const countiesField = (
    <CountyField
      counties={counties}
      selected={values.countyIds}
      error={errors.countyIds}
      disabled={disabled}
      showLegend={variant !== "page"}
      labelId={variant === "page" ? "campaign-counties-label" : undefined}
      onChange={(countyIds) => update({ countyIds })}
    />
  );
  const actions = (
    <Actions
      submitting={submitting}
      onSaveDraft={onSaveDraft}
      onPublish={onPublish}
      showHint={variant === "page"}
      actionsDisabled={actionsDisabled || checkingRequirements}
      saveMode={saveMode}
    />
  );

  if (variant === "page") {
    return (
      <div className="space-y-5">
        <section id="campaign-details" className={`${cardClass} space-y-4`}>
          <h2 className={headingClass}>Campaign details</h2>
          {details}
        </section>
        <section id="campaign-schedule" className={`${cardClass} space-y-4`}>
          <h2 className={headingClass}>Schedule</h2>
          {schedule}
        </section>
        <section id="campaign-counties" className={`${cardClass} space-y-4`}>
          <h2 id="campaign-counties-label" className={headingClass}>Counties</h2>
          {countiesField}
        </section>
        <section className={cardClass}>
          {banner && <div className="mb-4">{banner}</div>}
          {actions}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {details}
      {schedule}
      {countiesField}
      {banner}
      {actions}
    </div>
  );
}
