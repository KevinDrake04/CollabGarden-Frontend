import { type ReactNode, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Modal } from "@heroui/react";
import { Camera, Check, Store, X, type LucideIcon } from "lucide-react";
import { AppButton } from "../../components";
import { authCardClass, authHeadingClass } from "./AuthFrame";

export type SignupRole = "business" | "creator";

const signupRoles: {
  id: SignupRole;
  title: string;
  description: string;
  icon: LucideIcon;
}[] = [
  {
    id: "business",
    title: "Business",
    description: "Find local creators, post a campaign, and review the work.",
    icon: Store,
  },
  {
    id: "creator",
    title: "Creator",
    description: "Get found nearby, apply to open campaigns, and deliver the work.",
    icon: Camera,
  },
];

export function parseSignupRole(value: string | null): SignupRole | null {
  if (value === "business" || value === "creator") return value;
  return null;
}

export function signupRoleSummary(role: SignupRole) {
  return signupRoles.find((option) => option.id === role)?.description ?? "";
}

export function RoleOptions({
  selected,
  onSelect,
}: {
  selected: SignupRole | null;
  onSelect: (role: SignupRole) => void;
}) {
  return (
    <div
      className="flex flex-col gap-3"
      role="radiogroup"
      aria-label="How would you like to join CollabGarden?"
    >
      {signupRoles.map((option) => {
        const Icon = option.icon;
        const isSelected = selected === option.id;

        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={isSelected}
            onClick={() => onSelect(option.id)}
            className={`cg-focus flex h-full cursor-pointer items-start gap-3 rounded-xl border p-4 text-left ${
              isSelected
                ? "border-[var(--cg-primary)] bg-[var(--cg-background)]"
                : "border-[var(--cg-border)] bg-[var(--cg-public)] hover:border-[var(--cg-primary)]"
            }`}
          >
            <span
              className={`inline-flex size-10 shrink-0 items-center justify-center rounded-xl ${
                isSelected
                  ? "bg-[var(--cg-primary)] text-white"
                  : "bg-white text-[var(--cg-primary)]"
              }`}
            >
              <Icon size={18} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-[var(--cg-primary-dark)]">
                {option.title}
              </span>
              <span className="mt-1 block text-sm leading-5 text-[var(--cg-muted)]">
                {option.description}
              </span>
            </span>
            {isSelected && (
              <Check
                size={18}
                className="mt-0.5 shrink-0 text-[var(--cg-primary)]"
                aria-hidden="true"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

export function RolePrompt({
  onContinue,
  children,
  note,
}: {
  onContinue: (role: SignupRole) => void;
  children?: ReactNode | ((role: SignupRole | null) => ReactNode);
  note?: ReactNode;
}) {
  const [role, setRole] = useState<SignupRole | null>(null);
  const extra = typeof children === "function" ? children(role) : children;

  return (
    <div className={authCardClass}>
      <h1 className={authHeadingClass}>How would you like to join CollabGarden?</h1>
      {note}
      <div className="mt-6">
        <RoleOptions selected={role} onSelect={setRole} />
      </div>
      <AppButton
        className="mt-6 w-full"
        isDisabled={!role}
        onPress={() => {
          if (role) onContinue(role);
        }}
      >
        Continue
      </AppButton>
      {extra}
    </div>
  );
}

export function RoleSelectModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [role, setRole] = useState<SignupRole | null>(null);

  useEffect(() => {
    if (!open) setRole(null);
  }, [open]);

  function onContinue() {
    if (!role) return;
    onClose();
    navigate(`/signup?role=${role}`);
  }

  return (
    <Modal>
      <Modal.Backdrop
        isOpen={open}
        onOpenChange={(isOpen) => {
          if (!isOpen) onClose();
        }}
      >
        <Modal.Container size="md" placement="center">
          <Modal.Dialog aria-label="How would you like to join CollabGarden?">
            <Modal.Header>
              <Modal.Heading className="text-lg font-bold text-balance text-[var(--cg-primary-dark)]">
                How would you like to join CollabGarden?
              </Modal.Heading>
              <Modal.CloseTrigger>
                <X size={18} aria-hidden="true" />
              </Modal.CloseTrigger>
            </Modal.Header>
            <Modal.Body>
              <RoleOptions selected={role} onSelect={setRole} />
            </Modal.Body>
            <Modal.Footer>
              <AppButton
                className="w-full"
                isDisabled={!role}
                onPress={onContinue}
              >
                Continue
              </AppButton>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
