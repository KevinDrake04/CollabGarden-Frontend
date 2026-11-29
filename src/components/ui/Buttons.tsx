import { type ComponentProps } from "react";
import { Button as HeroButton, ToggleButton } from "@heroui/react";
import { Check } from "lucide-react";

export type AppButtonVariant =
  | "primary"
  | "secondary"
  | "neutral"
  | "ghost"
  | "destructive";

const buttonVariants = {
  primary: {
    variant: "primary",
    className: "[--button-bg:var(--cg-primary)] [--button-bg-hover:var(--cg-primary-dark)] [--button-bg-pressed:var(--cg-primary-dark)] [--button-fg:white]",
  },
  secondary: {
    variant: "outline",
    className: "border-[var(--cg-primary)] [--button-bg-hover:var(--cg-background)] [--button-bg-pressed:var(--cg-background)] [--button-fg:var(--cg-primary-dark)]",
  },
  neutral: {
    variant: "outline",
    className: "border-[var(--cg-border)] [--button-bg-hover:var(--cg-border)] [--button-bg-pressed:var(--cg-border)] [--button-fg:var(--cg-text)]",
  },
  ghost: { variant: "ghost", className: "" },
  destructive: { variant: "danger", className: "" },
} as const;

export type AppButtonProps = Omit<
  ComponentProps<typeof HeroButton>,
  "variant" | "className"
> & {
  variant?: AppButtonVariant;
  className?: string;
};

export function AppButton({
  variant = "primary",
  className = "",
  ...props
}: AppButtonProps) {
  const style = buttonVariants[variant];
  return (
    <HeroButton
      {...props}
      variant={style.variant}
      className={[
        "focus-visible:outline-2! focus-visible:outline-offset-2! focus-visible:outline-solid! focus-visible:outline-[var(--cg-primary)]!",
        style.className,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    />
  );
}

interface FilterChipProps {
  label: string;
  selected: boolean;
  onChange?: (selected: boolean) => void;
  disabled?: boolean;
}

export function FilterChip({
  label,
  selected,
  onChange,
  disabled = false,
}: FilterChipProps) {
  return (
    <ToggleButton
      variant="ghost"
      size="sm"
      isSelected={selected}
      onChange={onChange}
      isDisabled={disabled}
      className={
        selected
          ? "border-[var(--cg-primary)] text-[var(--cg-primary-dark)]"
          : ""
      }
    >
      {selected && <Check size={14} aria-hidden="true" />}
      {label}
    </ToggleButton>
  );
}
