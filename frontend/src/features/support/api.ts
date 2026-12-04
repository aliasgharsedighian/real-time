import { api } from "@/shared/lib/api";

export const topics = {
  SITE_ISSUE: "Site issue",
  BUG: "Bug report",
  SUGGESTION: "Suggestion",
  FEEDBACK: "Feedback or complaint",
  USER_REPORT: "Report a user",
} as const;
export type Topic = keyof typeof topics;

export const statusLabels = { open: "Open", review: "In review", closed: "Closed" } as const;
export type Ticket = {
  id: number;
  subject: string;
  status: keyof typeof statusLabels;
  createdAt: string;
};
export type TicketMessage = {
  id: number | null;
  description: string;
  fromStaff: boolean;
  createdAt: string;
  image: { width: number; height: number } | null;
};
export type TicketDetail = Ticket & { messages: TicketMessage[] };

const root = "support/tickets";
export const ticketsKey = (identity?: string) => ["support-tickets", identity] as const;

export async function listTickets(page: number, signal: AbortSignal) {
  return (await api.get<{ data: Ticket[]; total: number }>(root, { params: { page }, signal })).data;
}

export async function ticketDetail(id: number, signal: AbortSignal) {
  return (await api.get<TicketDetail>(`${root}/${id}`, { signal })).data;
}

function messageForm(description: string, file?: File) {
  const form = new FormData();
  if (description.trim()) form.set("description", description.trim());
  if (file) form.set("file", file);
  return form;
}

export async function createTicket(topic: Topic, description: string, file?: File) {
  const form = messageForm(description, file);
  form.set("topic", topic);
  return (await api.post<{ id: number }>(root, form, file ? { timeout: 120_000 } : undefined)).data;
}

export async function replyToTicket(id: number, description: string, file?: File) {
  return (await api.post<{ id: number }>(`${root}/${id}/messages`, messageForm(description, file),
    file ? { timeout: 120_000 } : undefined)).data;
}

export async function ticketImage(id: number, messageId: number, signal: AbortSignal) {
  return (await api.get<Blob>(`${root}/${id}/messages/${messageId}/image`, { responseType: "blob", signal })).data;
}
