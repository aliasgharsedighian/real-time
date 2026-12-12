import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { loginPath } from "./admin-api";
import type { Staff } from "./admin-api";

export const staffCookie = "batgram-admin-session";

export function fetchAdminBackend(
  path: string, method = "GET", token?: string, body?: BodyInit, contentType = "application/json",
) {
  const base = new URL(process.env.ADMIN_BACKEND_URL ?? "http://127.0.0.1:3333");
  return fetch(new URL("/api/v1/admin/" + path, base.origin), {
    method,
    body,
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body !== undefined ? { "Content-Type": contentType } : {}),
    },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(contentType === "application/json" ? 10_000 : 90_000),
  });
}

export const getStaff = cache(async (): Promise<Staff | null> => {
  const token = (await cookies()).get(staffCookie)?.value;
  if (!token) return null;
  const response = await fetchAdminBackend("me", "GET", token);
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Unable to validate the staff session.");
  return response.json();
});

export async function requireStaff(path: string) {
  const staff = await getStaff();
  if (!staff) redirect(loginPath(path));
  return staff;
}
