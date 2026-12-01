import { useRef, type Key, type ReactNode, type RefObject } from "react";
import {
  Autocomplete,
  Description,
  EmptyState,
  FieldError,
  Label,
  ListBox,
  SearchField,
} from "@heroui/react";
import { ChevronDown, Search } from "lucide-react";
import { countyNameKey } from "../../utils/countyNames";

const CLEAR_KEY = "cg-all-counties";

const labelClass = "text-sm font-medium text-[var(--cg-text)]";
const helperClass = "text-xs text-[var(--cg-muted)]";
const errorClass = "text-xs text-[var(--cg-error)]";

export type CountyChoice = {
  value: string;
  label: string;
};

type SharedProps = {
  label?: ReactNode;
  labelledBy?: string;
  name?: string;
  options: CountyChoice[];
  placeholder?: string;
  helper?: string;
  error?: string;
  disabled?: boolean;
  className?: string;
};

type SingleCountySelectProps = SharedProps & {
  selectionMode?: "single";
  value?: string;
  onChange?: (value: string) => void;
};

type MultipleCountySelectProps = SharedProps & {
  selectionMode: "multiple";
  value?: string[];
  onChange?: (value: string[]) => void;
  /** Row that clears the selection. It stays selected while no county is selected. */
  clearLabel?: string;
  selectionLabel?: (labels: string[]) => string;
};

export type AppCountySelectProps = SingleCountySelectProps | MultipleCountySelectProps;

function sameList(left: string[], right: string[]) {
  return left.length === right.length && left.every((item, index) => item === right[index]);
}

function labelsFor(keys: string[], options: CountyChoice[]) {
  return keys.flatMap((key) => {
    const label = options.find((option) => option.value === key)?.label;
    return label ? [label] : [];
  });
}

function nextMultiple(
  current: string[],
  nextKeys: string[],
  options: CountyChoice[],
  clearLabel?: string,
) {
  const known = new Set(options.map((option) => option.value));
  const hidden = current.filter((item) => !known.has(item));
  const visible = nextKeys.filter((item) => known.has(item));
  if (clearLabel && nextKeys.includes(CLEAR_KEY)) {
    return current.some((item) => known.has(item)) ? hidden : [...hidden, ...visible];
  }
  const selected = new Set(visible);
  const kept = current.filter((item) => selected.has(item) || !known.has(item));
  const added = visible.filter((item) => !current.includes(item));
  return [...kept, ...added];
}

function selectionText(
  keys: string[],
  options: CountyChoice[],
  placeholder: string,
  clearLabel?: string,
  selectionLabel?: (labels: string[]) => string,
) {
  const labels = labelsFor(keys, options);
  if (selectionLabel) return selectionLabel(labels);
  if (labels.length > 0) return labels.join(", ");
  return clearLabel ?? placeholder;
}

function keyList(value: Key | Key[] | null) {
  if (Array.isArray(value)) return value.map(String);
  if (value == null) return [];
  return [String(value)];
}

function restoreTriggerFocus(trigger: HTMLElement | null) {
  if (!trigger) return;
  const active = document.activeElement;
  if (active instanceof Element && trigger.contains(active)) return;
  const closingMenu = active instanceof Element && active.closest(".cg-county-menu") != null;
  const lost = active == null || active === document.body || active === document.documentElement;
  if (lost || closingMenu) trigger.querySelector<HTMLElement>("button")?.focus();
}

function CountyMenu({
  options,
  clearLabel,
}: {
  options: CountyChoice[];
  clearLabel?: string;
}) {
  const filter = (text: string, input: string) => {
    const key = countyNameKey(input);
    if (clearLabel && text === clearLabel) return key.length === 0;
    return countyNameKey(text).includes(key);
  };

  return (
    <Autocomplete.Popover placement="bottom start" className="cg-field cg-county-menu">
      <Autocomplete.Filter filter={filter}>
        <SearchField autoFocus aria-label="Search counties" variant="secondary" fullWidth>
          <SearchField.Group>
            <SearchField.SearchIcon>
              <Search size={16} aria-hidden="true" className="shrink-0 text-[var(--cg-muted)]" />
            </SearchField.SearchIcon>
            <SearchField.Input placeholder="Search counties..." autoComplete="off" form="cg-county-search" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
        <ListBox
          aria-label="Select counties"
          renderEmptyState={() => <EmptyState>No counties found.</EmptyState>}
        >
          {clearLabel ? (
            <ListBox.Item id={CLEAR_KEY} textValue={clearLabel}>
              {clearLabel}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ) : null}
          {options.map((option) => (
            <ListBox.Item key={option.value} id={option.value} textValue={option.label}>
              {option.label}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Autocomplete.Filter>
    </Autocomplete.Popover>
  );
}

function CountyChrome({
  label,
  text,
  helper,
  error,
  triggerRef,
  menu,
}: {
  label?: ReactNode;
  text: string;
  helper?: string;
  error?: string;
  triggerRef: RefObject<HTMLDivElement | null>;
  menu: ReactNode;
}) {
  return (
    <>
      {label ? <Label className={labelClass}>{label}</Label> : null}
      <Autocomplete.Trigger ref={triggerRef} className="min-w-0">
        <Autocomplete.Value>
          {() => text}
        </Autocomplete.Value>
        <Autocomplete.Indicator>
          <ChevronDown size={16} aria-hidden="true" />
        </Autocomplete.Indicator>
      </Autocomplete.Trigger>
      {helper && !error ? <Description className={helperClass}>{helper}</Description> : null}
      {error ? <FieldError className={errorClass}>{error}</FieldError> : null}
      {menu}
    </>
  );
}

export function AppCountySelect(props: AppCountySelectProps) {
  const {
    label,
    labelledBy,
    name,
    options,
    helper,
    error,
    disabled,
    className = "",
  } = props;
  const placeholder = props.placeholder ?? (props.selectionMode === "multiple" ? "None selected." : "Select a county");
  const triggerRef = useRef<HTMLDivElement>(null);
  const clearLabel = props.selectionMode === "multiple" ? props.clearLabel : undefined;
  const classNames = `cg-field flex w-full min-w-0 flex-col gap-1.5 ${className}`;
  const menu = <CountyMenu options={options} clearLabel={clearLabel} />;

  function onOpenChange(open: boolean) {
    if (open) return;
    const trigger = triggerRef.current;
    window.setTimeout(() => restoreTriggerFocus(trigger), 180);
  }

  const field = {
    className: classNames,
    fullWidth: true as const,
    placeholder,
    isDisabled: disabled,
    isInvalid: Boolean(error),
    name,
    "aria-labelledby": label ? undefined : labelledBy,
    allowsEmptyCollection: true as const,
    onOpenChange,
  };

  if (props.selectionMode === "multiple") {
    const value = props.value ?? [];
    const known = value.filter((item) => options.some((option) => option.value === item));
    const shown = clearLabel && known.length === 0 ? [CLEAR_KEY] : known;
    const text = selectionText(value, options, placeholder, clearLabel, props.selectionLabel);
    return (
      <Autocomplete
        {...field}
        selectionMode="multiple"
        value={shown}
        onChange={(next) => {
          const updated = nextMultiple(value, keyList(next), options, clearLabel);
          if (!sameList(updated, value)) props.onChange?.(updated);
        }}
      >
        <CountyChrome label={label} text={text} helper={helper} error={error} triggerRef={triggerRef} menu={menu} />
      </Autocomplete>
    );
  }

  const value = props.value ?? "";
  const shown = value && options.some((option) => option.value === value) ? value : null;
  const text = shown ? (options.find((option) => option.value === shown)?.label ?? placeholder) : placeholder;
  return (
    <Autocomplete
      {...field}
      selectionMode="single"
      value={shown}
      onChange={(next) => {
        if (next == null || Array.isArray(next)) return;
        const updated = String(next);
        if (updated !== value) props.onChange?.(updated);
      }}
    >
      <CountyChrome label={label} text={text} helper={helper} error={error} triggerRef={triggerRef} menu={menu} />
    </Autocomplete>
  );
}
