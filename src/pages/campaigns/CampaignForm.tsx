import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Campaign, CampaignInput, DeliverableRequirement, OfferType } from "../../api/campaigns";
import { AppButton, AppCountySelect, AppDateField, AppInput, AppNotice, AppSelect, AppTextarea } from "../../components";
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

export const publishedCampaignEditingNote =
  "Published campaigns have restricted editing. Only the description can be changed. Title, offer type, schedule, counties, and deliverable requirements stay as published.";

export function campaignInputFromForm(values: CampaignFormValues, includeRequirements: boolean): CampaignInput | null {
  const description = values.description.trim();
  // Open saves only persist the description. The other values are retained so
  // the input stays complete, and campaignPatch drops them before the request.
  if (!includeRequirements) {
    if (!description) return null;
    const offerType = isOfferType(values.offerType) ? values.offerType : "gifted";
    return {
      name: values.name.trim(),
      description,
      offer_type: offerType,
      starts_on: values.startsOn,
      ends_on: values.endsOn,
      county_ids: [...values.countyIds],
    };
  }
  if (!isOfferType(values.offerType)) return null;
  const input: CampaignInput = {
    name: values.name.trim(),
    description,
    offer_type: values.offerType,
    starts_on: values.startsOn,
    ends_on: values.endsOn,
    county_ids: [...values.countyIds],
  };
  const requirements = toDeliverableRequirements(values.requirements);
  if (!requirements) return null;
  return { ...input, deliverable_requirements: requirements };
}

export function validateCampaignForm(values: CampaignFormValues, includeRequirements = true): CampaignFormErrors {
  const errors: CampaignFormErrors = {};

  if (!values.description.trim()) errors.description = "Enter a description.";
  // An open campaign can only change its description, so locked fields are not checked.
  if (!includeRequirements) return errors;
  if (!values.name.trim()) errors.name = "Enter a campaign title.";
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
  submitting: "draft" | "open" | "closed" | null;
  onChange: (values: CampaignFormValues) => void;
  onSaveDraft: () => void;
  onPublish: () => void;
  actionsDisabled?: boolean;
  requirementsLocked?: boolean;
  fieldsLocked?: boolean;
  showLockedNote?: boolean;
  requirementsCheck?: PublishedRequirementsCheck | null;
  saveMode?: "draft" | "open" | "closed";
  variant?: "plain" | "page";
  banner?: ReactNode;
};

const cardClass = "scroll-mt-28 rounded-2xl border border-[var(--cg-border)] bg-white p-5 shadow-sm md:p-6";
const headingClass = "text-xl font-semibold text-[var(--cg-primary-dark)]";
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
  return (
    <AppCountySelect
      label={showLegend ? "Counties" : undefined}
      labelledBy={labelId}
      selectionMode="multiple"
      options={counties.map((county) => ({ value: String(county.county_id), label: county.name }))}
      value={selected.map(String)}
      onChange={(ids) => onChange(ids.map(Number).filter((id) => Number.isInteger(id)))}
      placeholder="None selected."
      error={error}
      disabled={disabled}
    />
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
              required={!locked}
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
              required={!locked}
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
  fieldsLocked,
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
  fieldsLocked: boolean;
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
          disabled={disabled || fieldsLocked}
          required={!fieldsLocked}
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
          disabled={disabled || fieldsLocked}
          required={!fieldsLocked}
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
  const editable = !disabled;
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <AppDateField
        label="Start date"
        name="starts-on"
        value={values.startsOn}
        onChange={(startsOn) => onChange({ startsOn })}
        error={errors.startsOn}
        disabled={disabled}
        required={editable}
      />
      <AppDateField
        label="End date"
        name="ends-on"
        value={values.endsOn}
        onChange={(endsOn) => onChange({ endsOn })}
        error={errors.endsOn}
        disabled={disabled}
        required={editable}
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
  submitting: "draft" | "open" | "closed" | null;
  onSaveDraft: () => void;
  onPublish: () => void;
  showHint: boolean;
  actionsDisabled: boolean;
  saveMode: "draft" | "open" | "closed";
}) {
  const busy = submitting !== null;
  const draft = saveMode === "draft";
  const hint = saveMode === "open"
    ? "Saving updates the description and keeps this campaign open."
    : saveMode === "closed"
      ? "Saving updates this campaign and keeps it closed."
      : "Save Draft keeps the offer unpublished. Publish sets the campaign status to open.";

  return (
    <div className="space-y-3" aria-busy={busy}>
      {showHint && <p className="text-sm">{hint}</p>}
      <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
        {draft && (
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
          {draft
            ? (submitting === "open" ? "Publishing..." : "Publish")
            : (busy ? "Saving..." : "Save changes")}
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
  fieldsLocked = false,
  showLockedNote = true,
  requirementsCheck,
  saveMode = "draft",
  variant = "plain",
  banner,
}: CampaignFormProps) {
  const checkingRequirements = requirementsCheck?.status === "loading";
  const disabled = submitting !== null || checkingRequirements;
  const requirementsAreLocked = requirementsLocked || fieldsLocked;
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
    const allowed = fieldsLocked && patch.description !== undefined
      ? { description: patch.description }
      : patch;
    if (fieldsLocked && allowed.description === undefined) return;
    const next = { ...latest.current, ...allowed };
    latest.current = next;
    onChange(next);
  }

  function editRequirement(key: string, patch: Partial<DeliverableRequirementDraft>) {
    if (requirementsAreLocked) return;
    update({
      requirements: latest.current.requirements.map((item) => (
        item.key === key ? { ...item, ...patch } : item
      )),
    });
  }

  function removeRequirement(key: string) {
    if (requirementsAreLocked) return;
    update({
      requirements: latest.current.requirements.filter((item) => item.key !== key),
    });
  }

  function addRequirement() {
    if (requirementsAreLocked) return;
    update({ requirements: [...latest.current.requirements, blankRequirement()] });
  }

  const lockedNote = fieldsLocked && showLockedNote
    ? <AppNotice tone="info" message={publishedCampaignEditingNote} />
    : null;
  const details = (
    <DetailFields
      values={values}
      errors={errors}
      locked={requirementsAreLocked}
      fieldsLocked={fieldsLocked}
      disabled={disabled}
      requirementsCheck={requirementsCheck}
      onChange={update}
      onEditRequirement={editRequirement}
      onRemoveRequirement={removeRequirement}
      onAddRequirement={addRequirement}
    />
  );
  const schedule = (
    <ScheduleFields values={values} errors={errors} disabled={disabled || fieldsLocked} onChange={update} />
  );
  const countiesField = (
    <CountyField
      counties={counties}
      selected={values.countyIds}
      error={errors.countyIds}
      disabled={disabled || fieldsLocked}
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
        {lockedNote}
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
      {lockedNote}
      {details}
      {schedule}
      {countiesField}
      {banner}
      {actions}
    </div>
  );
}
