"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import type { ApiRequest } from "./admin-api";

export const inputStyle = "min-h-10 w-full rounded-lg border border-input bg-background/70 px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-ring/50";
export const tableStyle = "w-full whitespace-nowrap text-left text-sm [&_td]:px-3 [&_td]:py-3 [&_th]:bg-background/45 [&_th]:px-3 [&_th]:py-3 [&_th]:text-xs [&_th]:font-semibold [&_th]:text-muted-foreground [&_tbody_tr]:border-t [&_tbody_tr:hover]:bg-accent/35";
const units = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
export function bytes(value: string | number | null | undefined) {
  if (value == null) return "Unavailable";
  let amount = Number(value);
  let unit = 0;
  while (amount >= 1024 && unit < units.length - 1) {
    amount /= 1024;
    unit++;
  }
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(amount) + " " + units[unit];
}
export const date = (value: string | null) => value ? new Date(value).toLocaleString() : "—";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid gap-1.5 text-sm font-medium">{label}{children}</label>;
}
export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="min-w-0 rounded-xl border bg-card p-4 text-card-foreground shadow-sm shadow-black/15 sm:p-6">
    <h2 className="mb-4 text-lg font-semibold">{title}</h2>{children}
  </section>;
}
export function ErrorMessage({ error }: { error: unknown }) {
  return error ? <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
    {error instanceof Error ? error.message : "The request failed."}
  </p> : null;
}
export function useAdminQuery<T>(api: ApiRequest, path: string, enabled = true, refresh?: number) {
  return useQuery({
    queryKey: ["admin", path],
    queryFn: ({ signal }) => api<T>(path, "GET", undefined, signal),
    enabled,
    refetchInterval: refresh,
    retry: false,
  });
}
export function Form({
  children, submit, label = "Save", reset = false,
}: {
  children: ReactNode; submit: (data: FormData) => Promise<unknown>;
  label?: string; reset?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<"saved" | Error | null>(null);
  const cache = useQueryClient();
  async function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setMessage(null);
    try {
      await submit(values);
      if (reset) form.reset();
      await cache.invalidateQueries({ queryKey: ["admin"] });
      setMessage("saved");
    } catch (error) {
      setMessage(error instanceof Error ? error : new Error("The request failed."));
    } finally { setBusy(false); }
  }
  return <form onSubmit={handle} className="grid gap-3">
    <fieldset disabled={busy} className="grid gap-3">{children}</fieldset>
    <div className="flex flex-wrap items-center gap-3">
      <Button type="submit" disabled={busy}>{busy ? "Saving…" : label}</Button>
      {message === "saved" ? <span role="status" className="text-sm">Saved.</span> : <ErrorMessage error={message} />}
    </div>
  </form>;
}
export function Pager({ page, total, onPage }: { page: number; total: number; onPage: (page: number) => void }) {
  const last = Math.max(1, Math.ceil(total / 25));
  return <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
    <Button variant="outline" type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
    <span>Page {page} of {last} · {total} records</span>
    <Button variant="outline" type="button" disabled={page >= last} onClick={() => onPage(page + 1)}>Next</Button>
  </div>;
}
export function Loading({ pending }: { pending: boolean }) {
  return pending ? <p role="status" className="text-sm text-muted-foreground">Loading…</p> : null;
}
export const value = (data: FormData, key: string) => String(data.get(key) ?? "").trim();
export const optionalNumber = (data: FormData, key: string) => value(data, key) === "" ? null : Number(value(data, key));
