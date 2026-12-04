import { useMemo, type HTMLInputTypeAttribute, type ReactNode, type Ref } from "react";
import {
  Calendar,
  DateField,
  DatePicker,
  Description,
  FieldError,
  Input,
  InputGroup,
  Label,
  ListBox,
  Select,
  TextArea,
  TextField,
} from "@heroui/react";
import { parseDate, type CalendarDate, type DateValue } from "@internationalized/date";
import { Calendar as CalendarIcon, ChevronDown, ChevronLeft, ChevronRight, Search, X } from "lucide-react";

export interface FieldProps {
  label: ReactNode;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  helper?: string;
  error?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
}

const labelClass = "text-sm font-medium text-[var(--cg-text)]";
const helperClass = "text-xs text-[var(--cg-muted)]";
const errorClass = "text-xs text-[var(--cg-error)]";

export function AppInput({
  label,
  name,
  value,
  defaultValue,
  onChange,
  placeholder,
  helper,
  error,
  disabled,
  required,
  className = "",
  type = "text",
  autoComplete,
  autoFocus,
  ref,
}: FieldProps & {
  type?: HTMLInputTypeAttribute;
  autoComplete?: string;
  autoFocus?: boolean;
  ref?: Ref<HTMLInputElement>;
}) {
  return (
    <TextField
      name={name}
      type={type}
      isDisabled={disabled}
      isInvalid={Boolean(error)}
      isRequired={required}
      className={`flex w-full flex-col gap-1.5 ${className}`}
    >
      <Label className={labelClass}>{label}</Label>
      <Input
        ref={ref}
        autoFocus={autoFocus}
        autoComplete={autoComplete}
        className="w-full"
        placeholder={placeholder}
        value={value}
        defaultValue={defaultValue}
        onChange={(event) => onChange?.(event.target.value)}
      />
      {helper && !error && (
        <Description className={helperClass}>{helper}</Description>
      )}
      {error && <FieldError className={errorClass}>{error}</FieldError>}
    </TextField>
  );
}

export function AppTextarea({
  label,
  name,
  value,
  defaultValue,
  onChange,
  placeholder,
  helper,
  error,
  disabled,
  required,
  className = "",
  rows = 4,
}: FieldProps & { rows?: number }) {
  return (
    <TextField
      name={name}
      isDisabled={disabled}
      isInvalid={Boolean(error)}
      isRequired={required}
      className={`flex w-full flex-col gap-1.5 ${className}`}
    >
      <Label className={labelClass}>{label}</Label>
      <TextArea
        rows={rows}
        className="w-full"
        placeholder={placeholder}
        value={value}
        defaultValue={defaultValue}
        onChange={(event) => onChange?.(event.target.value)}
      />
      {helper && !error && (
        <Description className={helperClass}>{helper}</Description>
      )}
      {error && <FieldError className={errorClass}>{error}</FieldError>}
    </TextField>
  );
}

export function AppSearch({
  label = "Search",
  name,
  value,
  defaultValue,
  onChange,
  placeholder = "Search creators…",
  helper,
  error,
  disabled,
  required,
  className = "",
}: FieldProps) {
  return (
    <TextField
      name={name}
      type="search"
      isDisabled={disabled}
      isInvalid={Boolean(error)}
      isRequired={required}
      className={`flex w-full flex-col gap-1.5 ${className}`}
    >
      <Label className={labelClass}>{label}</Label>
      <InputGroup fullWidth>
        <InputGroup.Prefix>
          <Search size={18} aria-hidden="true" />
        </InputGroup.Prefix>
        <InputGroup.Input
          type="search"
          placeholder={placeholder}
          value={value}
          defaultValue={defaultValue}
          onChange={(event) => onChange?.(event.target.value)}
        />
      </InputGroup>
      {helper && !error && (
        <Description className={helperClass}>{helper}</Description>
      )}
      {error && <FieldError className={errorClass}>{error}</FieldError>}
    </TextField>
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

export type AppSelectProps = FieldProps & {
  options: SelectOption[];
  popoverRef?: Ref<HTMLDivElement>;
};

export function AppSelect({
  label,
  name,
  value,
  defaultValue,
  onChange,
  options,
  popoverRef,
  placeholder = "Select an option",
  helper,
  error,
  disabled,
  required,
  className = "",
}: AppSelectProps) {
  return (
    <Select
      className={`flex w-full flex-col gap-1.5 ${className}`}
      placeholder={placeholder}
      name={name}
      value={value}
      defaultValue={defaultValue}
      onChange={(key) =>
        onChange?.(key === null || Array.isArray(key) ? "" : String(key))
      }
      isDisabled={disabled}
      isRequired={required}
      isInvalid={Boolean(error)}
    >
      <Label className={labelClass}>{label}</Label>
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator>
          <ChevronDown size={16} aria-hidden="true" />
        </Select.Indicator>
      </Select.Trigger>
      {helper && !error && (
        <Description className={helperClass}>{helper}</Description>
      )}
      {error && <FieldError className={errorClass}>{error}</FieldError>}
      <Select.Popover ref={popoverRef}>
        <ListBox>
          {options.map((option) => (
            <ListBox.Item
              key={option.value}
              id={option.value}
              textValue={option.label}
            >
              {option.label}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

// CalendarDate is date-only. Keep YYYY-MM-DD on that value so a timezone cannot shift the day.

function calendarDate(value: string | undefined): CalendarDate | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  try {
    const date = parseDate(value);
    return date.toString() === value ? date : null;
  } catch {
    return null;
  }
}

function isoDate(value: DateValue | null) {
  if (!value) return "";
  const iso = value.toString();
  return calendarDate(iso) ? iso : "";
}

export function AppDateField({
  label,
  name,
  value = "",
  onChange,
  helper,
  error,
  disabled,
  required,
  className = "",
}: FieldProps) {
  const selected = useMemo(() => calendarDate(value), [value]);
  const calendarLabel = typeof label === "string" ? label : "Date";
  const clearLabel = typeof label === "string" ? `Clear ${label.toLowerCase()}` : "Clear date";

  return (
    <DatePicker
      name={name}
      granularity="day"
      shouldForceLeadingZeros
      validationBehavior="aria"
      value={selected}
      onChange={(next) => onChange?.(isoDate(next))}
      isDisabled={disabled}
      isRequired={required}
      isInvalid={Boolean(error)}
      className={`cg-date-field w-full min-w-0 ${className}`}
    >
      <Label className={labelClass}>{label}</Label>
      <DateField.Group fullWidth className="min-w-0">
        <DateField.Input>
          {(segment) => <DateField.Segment segment={segment} />}
        </DateField.Input>
        <DateField.Suffix>
          {!required && !disabled && value ? (
            <button
              type="button"
              aria-label={clearLabel}
              className="cg-focus me-1 inline-flex size-6 shrink-0 items-center justify-center rounded-md text-[var(--cg-muted)] hover:text-[var(--cg-text)]"
              onClick={() => onChange?.("")}
            >
              <X size={14} aria-hidden="true" />
            </button>
          ) : null}
          <DatePicker.Trigger aria-label={`Open ${calendarLabel} calendar`} className="w-auto! shrink-0">
            <DatePicker.TriggerIndicator>
              <CalendarIcon size={16} aria-hidden="true" />
            </DatePicker.TriggerIndicator>
          </DatePicker.Trigger>
        </DateField.Suffix>
      </DateField.Group>
      {helper && !error && (
        <Description className={helperClass}>{helper}</Description>
      )}
      {error && <FieldError className={errorClass}>{error}</FieldError>}
      <DatePicker.Popover
        placement="bottom start"
        className="cg-date-field max-w-[calc(100vw-1rem)] overflow-x-hidden border border-[var(--cg-border)]"
      >
        <Calendar
          aria-label={calendarLabel}
          weeksInMonth={6}
          className="w-[min(15.75rem,calc(100vw-2.75rem))]! max-w-[calc(100vw-2.75rem)]!"
        >
          <Calendar.Header>
            <Calendar.YearPickerTrigger>
              <Calendar.YearPickerTriggerHeading />
              <Calendar.YearPickerTriggerIndicator>
                <ChevronDown size={14} aria-hidden="true" />
              </Calendar.YearPickerTriggerIndicator>
            </Calendar.YearPickerTrigger>
            <Calendar.NavButton slot="previous">
              <ChevronLeft size={16} aria-hidden="true" />
            </Calendar.NavButton>
            <Calendar.NavButton slot="next">
              <ChevronRight size={16} aria-hidden="true" />
            </Calendar.NavButton>
          </Calendar.Header>
          <Calendar.Grid>
            <Calendar.GridHeader>
              {(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}
            </Calendar.GridHeader>
            <Calendar.GridBody>
              {(date) => <Calendar.Cell date={date} />}
            </Calendar.GridBody>
          </Calendar.Grid>
          <Calendar.YearPickerGrid visibleYears={12}>
            <Calendar.YearPickerGridBody>
              {({ year }) => <Calendar.YearPickerCell year={year} />}
            </Calendar.YearPickerGridBody>
          </Calendar.YearPickerGrid>
        </Calendar>
      </DatePicker.Popover>
    </DatePicker>
  );
}
