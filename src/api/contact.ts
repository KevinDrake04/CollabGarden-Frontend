/// <reference types="vite/client" />

// POST /api/v1/contact
// GET  /api/v1/admin/messages?status=new|replied|closed
// GET  /api/v1/admin/messages/{message_id}
// POST /api/v1/admin/messages/{message_id}/replies
// POST /api/v1/admin/messages/{message_id}/close
// A reply that was saved but not emailed is HTTP 502 with a string detail.

export class ContactApiError extends Error {
  readonly status: number;
  readonly fields: Partial<Record<ContactField, string>>;

  constructor(
    status: number,
    message: string,
    fields: Partial<Record<ContactField, string>> = {},
  ) {
    super(message);
    this.name = "ContactApiError";
    this.status = status;
    this.fields = fields;
  }
}

export type ContactRole = "creator" | "business" | "other";
export type ContactMessageStatus = "new" | "replied" | "closed";
export type EmailDeliveryStatus = "pending" | "sent" | "failed";
export type ContactField = "name" | "email" | "role" | "message";

export type ContactSubmission = {
  name: string;
  email: string;
  role: ContactRole;
  message: string;
  website?: string;
};

export type ContactMessage = {
  message_id: number;
  name: string;
  email: string;
  role: ContactRole;
  message: string;
  status: ContactMessageStatus;
  email_status: EmailDeliveryStatus;
  created_at: string;
  updated_at: string;
};

export type ContactReply = {
  reply_id: number;
  message_id: number;
  admin_user_id: string;
  body: string;
  email_status: EmailDeliveryStatus;
  created_at: string;
};

export type ContactMessageDetail = {
  message: ContactMessage;
  replies: ContactReply[];
};

const contactFields = new Set<string>(["name", "email", "role", "message"]);

export const contactReceivedMessage = "Thanks for reaching out. We received your message.";

export function isAbort(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}

function apiUrl() {
  const url = import.meta.env.VITE_API_URL?.replace(/\/$/, "");
  if (!url) throw new ContactApiError(0, "Missing VITE_API_URL in .env.local");
  return url;
}

function errorFromBody(status: number, body: unknown) {
  const fields: Partial<Record<ContactField, string>> = {};
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string" && detail.trim()) {
      return new ContactApiError(status, detail.trim());
    }
    if (Array.isArray(detail)) {
      const messages = detail.flatMap((item) => {
        if (!item || typeof item !== "object" || !("msg" in item)) return [];
        const record = item as { msg: unknown; loc?: unknown };
        if (typeof record.msg !== "string" || !record.msg.trim()) return [];
        const text = record.msg.replace(/^Value error,\s*/i, "").trim();
        if (!text) return [];
        const field = Array.isArray(record.loc)
          ? record.loc.find((part) => part !== "body" && part !== "query" && part !== "path")
          : undefined;
        if (typeof field === "string" && contactFields.has(field)) {
          fields[field as ContactField] = text;
        }
        return [text];
      });
      if (messages.length > 0) return new ContactApiError(status, messages.join(" "), fields);
    }
  }
  if (status === 401) return new ContactApiError(status, "Not authenticated");
  if (status === 403) return new ContactApiError(status, "You do not have permission to do that.");
  if (status === 429) return new ContactApiError(status, "Too many messages, please try again later");
  if (status === 0) return new ContactApiError(status, "The request could not be completed.");
  return new ContactApiError(status, `API request failed: ${status}`);
}

async function request(path: string, token: string | null, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body) headers.set("Content-Type", "application/json");

  let response: Response;
  try {
    response = await fetch(`${apiUrl()}${path}`, { ...init, headers, credentials: "omit" });
  } catch (error) {
    if (isAbort(error)) throw error;
    throw new ContactApiError(0, "The request could not be completed.");
  }

  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      body = null;
    }
  }
  if (!response.ok) throw errorFromBody(response.status, body);
  return body;
}

export async function submitContact(input: ContactSubmission) {
  const payload: ContactSubmission = {
    name: input.name,
    email: input.email,
    role: input.role,
    message: input.message,
  };
  if (input.website) payload.website = input.website;
  const body = await request("/api/v1/contact", null, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (body && typeof body === "object" && "message" in body) {
    const message = (body as { message: unknown }).message;
    if (typeof message === "string" && message.trim()) return message.trim();
  }
  return contactReceivedMessage;
}

export async function listContactMessages(
  token: string,
  status: ContactMessageStatus,
  signal?: AbortSignal,
) {
  const body = await request(`/api/v1/admin/messages?status=${status}`, token, { signal });
  if (!Array.isArray(body)) {
    throw new ContactApiError(0, "The contact inbox returned an unexpected message list.");
  }
  return body as ContactMessage[];
}

export async function getContactMessage(token: string, messageId: number, signal?: AbortSignal) {
  const body = await request(`/api/v1/admin/messages/${messageId}`, token, { signal });
  return body as ContactMessageDetail;
}

export async function replyToContactMessage(token: string, messageId: number, body: string) {
  const response = await request(`/api/v1/admin/messages/${messageId}/replies`, token, {
    method: "POST",
    body: JSON.stringify({ body }),
  });
  return response as ContactReply;
}

export async function closeContactMessage(token: string, messageId: number) {
  const body = await request(`/api/v1/admin/messages/${messageId}/close`, token, { method: "POST" });
  return body as ContactMessage;
}
