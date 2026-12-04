import type { ContactRole } from "../../api/contact";

export const contactRoles = {
  creator: "Creator",
  business: "Business",
  other: "Other",
} as const satisfies Record<ContactRole, string>;

export function isContactRole(value: string): value is ContactRole {
  return Object.hasOwn(contactRoles, value);
}
