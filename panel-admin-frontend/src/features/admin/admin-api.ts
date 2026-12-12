export type Staff = { id: number; name: string; isSuperAdmin: boolean; permissions: string[] };
export type List<T> = { data: T[]; total: number };
export type Identity = { id: number; name: string };
export type Account = {
  id: number; username: string | null; email: string | null; phoneNumber: string | null;
  createdAt: string; status: "active" | "disabled" | "deleted"; plan: Identity | null;
  profile: { firstname: string | null; lastname: string | null } | null;
};
export type Usage = {
  fileCount: number; usedBytes: string; storageBytes: string; remainingBytes: string;
  storageOverrideBytes: string | null; contacts: number; contactLimit: number | null;
};
export type Limits = { storageBytes: string; contactLimit: number | null };
export type Plan = Identity & Limits & { months: number; enabled: boolean };
export type Plans = { plans: Plan[]; free: Limits };
export type Subscription = {
  id: number; plan: Identity; startsAt: string; endsAt: string;
  status: "active" | "cancelled" | "expired" | "replaced"; cancelledAt: string | null; replacedAt: string | null;
};
export type Role = Identity & { permissions: string[] };
export type StaffRecord = {
  id: number; name: string; email: string; roleId: number | null;
  isSuperAdmin: boolean; disabledAt: string | null;
};
export type StaffIndex = { staff: StaffRecord[]; roles: Role[]; permissions: string[] };
export type Dashboard = {
  registered: number; enabled: number; online: number; sampledAt: string;
  periods: { days: number; active: number; registered: number }[];
};
export type System = {
  status: string; services: Record<string, boolean>; cpuPercent: number | null;
  ramBytes: number; ramUsedBytes: number; processRssBytes: number; uptimeSeconds: number;
  disk: { totalBytes: string; usedBytes: string; availableBytes: string } | null;
  sampledAt: string;
};
export type OperationalLog = {
  id: string; occurredAt: string; level: string; event: string; source: string;
  details: Record<string, string | number>;
};
export type AuditEntry = {
  id: number; staffId: number; action: string; target: string;
  detail: Record<string, unknown>; createdAt: string;
};
export type Ticket = {
  id: number; userId: number; subject: string; description: string;
  status: "open" | "review" | "closed"; resolvedAt: string | null; createdAt: string;
};
export type TicketDetail = Ticket & {
  messages: {
    id: number | null;
    description: string;
    fromStaff: boolean;
    createdAt: string;
    image: { width: number; height: number } | null;
  }[];
};

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export type ApiRequest = <T>(path: string, method?: string, data?: object, signal?: AbortSignal) => Promise<T>;

export async function adminFetch<T>(
  path: string, method = "GET", data?: object, signal?: AbortSignal,
): Promise<T> {
  const multipart = data instanceof FormData;
  const response = await fetch("/api/admin/" + path, {
    method, signal, cache: "no-store",
    headers: data && !multipart ? { "Content-Type": "application/json" } : undefined,
    body: multipart ? data : data ? JSON.stringify(data) : undefined,
  });
  if (response.status === 204) return undefined as T;
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    const message = Array.isArray(json?.message) ? json.message.join(". ") : json?.message;
    throw new ApiError(response.status, message ?? "The admin service is unavailable.");
  }
  return json as T;
}

export const has = (staff: Staff, permission: string) =>
  staff.isSuperAdmin || staff.permissions.includes(permission);

export function dashboardDestination(value?: string | string[]) {
  const base = "https://panel.invalid";
  if (typeof value !== "string" || !value.startsWith("/dashboard") || !URL.canParse(value, base))
    return "/dashboard";
  const url = new URL(value, base);
  if (url.origin !== base || !/^\/dashboard(?:\/[a-z0-9-]+)*\/?$/.test(url.pathname))
    return "/dashboard";
  return url.pathname + url.search;
}

export function loginPath(destination: string, expired = false) {
  const query = new URLSearchParams({ next: dashboardDestination(destination) });
  if (expired) query.set("expired", "1");
  return "/login?" + query.toString();
}

export function queryString(path: string, values: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== "") params.set(key, String(value));
  return path + "?" + params.toString();
}
