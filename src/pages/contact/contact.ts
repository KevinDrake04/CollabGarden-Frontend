export const contactRoles = {
  creator: "Creator",
  business: "Business",
  other: "Other",
} as const;

export type ContactRole = keyof typeof contactRoles;

export type ContactSubmission = {
  name: string;
  email: string;
  role: ContactRole;
  message: string;
};
