"use client";

import { useCallback, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Activity, ClipboardList, CreditCard, FileText, Headphones, ShieldCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiError, adminFetch, has, type ApiRequest, type Session, type Staff } from "./admin-api";
import { ErrorMessage, Field, inputStyle, useAdminQuery, value } from "./admin-ui";
import { DashboardPage } from "./dashboard";
import { AuditPage, LogsPage, TicketsPage } from "./operations";
import { StaffPage } from "./staff";
import { SubscriptionsPage } from "./subscriptions";
import { UsersPage } from "./users";

const navigation = [
  { id: "overview", label: "Overview", icon: Activity, permissions: ["dashboard.read", "system.read"] },
  { id: "users", label: "Users", icon: Users, permissions: ["users.read"] },
  { id: "subscriptions", label: "Subscriptions", icon: CreditCard, permissions: ["subscriptions.read"] },
  { id: "tickets", label: "Tickets", icon: Headphones, permissions: ["tickets.read"] },
  { id: "logs", label: "Server logs", icon: FileText, permissions: ["logs.read"] },
  { id: "staff", label: "Staff and roles", icon: ShieldCheck, permissions: [] },
  { id: "audit", label: "Audit history", icon: ClipboardList, permissions: [] },
] as const;
type Section = typeof navigation[number]["id"];

function SignIn({ accept, expired }: { accept: (session: Session) => void; expired: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      accept(await adminFetch<Session>("sessions", "POST", {
        email: value(data, "email"), password: String(data.get("password") ?? ""),
      }));
    } catch (problem) { setError(problem); }
    finally { setBusy(false); }
  }
  return <main className="grid min-h-dvh place-items-center bg-muted/40 p-5">
    <section className="w-full max-w-sm rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Batgram Admin</h1>
      <form className="grid gap-4" onSubmit={submit}>
        <Field label="Staff email"><input name="email" className={inputStyle} type="email" autoComplete="username" required maxLength={254} /></Field>
        <Field label="Password"><input name="password" className={inputStyle} type="password" autoComplete="current-password" required maxLength={128} /></Field>
        {expired && !error && <p role="status" className="text-sm text-muted-foreground">Your session ended. Sign in again.</p>}
        <ErrorMessage error={error} />
        <Button disabled={busy} type="submit">{busy ? "Signing in…" : "Sign in"}</Button>
      </form>
    </section>
  </main>;
}

function Workspace({ session, release }: { session: Session; release: (token: string, expired: boolean) => void }) {
  const [selected, setSelected] = useState<Section>("overview");
  const [logoutError, setLogoutError] = useState<unknown>();
  const [signingOut, setSigningOut] = useState(false);
  const api: ApiRequest = useCallback(async (path, method, data, signal) => {
    try {
      return await adminFetch(path, method, data, signal, session.token);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) release(session.token, true);
      throw error;
    }
  }, [session.token, release]);
  const identity = useAdminQuery<Staff>(api, "me", true, 30_000);
  const staff = identity.data ?? session.staff;
  const available = navigation.filter((section) => staff.isSuperAdmin ||
    section.permissions.some((permission) => has(staff, permission)));
  const section = available.find((entry) => entry.id === selected) ?? available[0];
  const pages = {
    overview: <DashboardPage api={api} staff={staff} />,
    users: <UsersPage api={api} staff={staff} />,
    subscriptions: <SubscriptionsPage api={api} staff={staff} />,
    tickets: <TicketsPage api={api} staff={staff} />,
    logs: <LogsPage api={api} />,
    staff: <StaffPage api={api} staffId={staff.id} />,
    audit: <AuditPage api={api} />,
  };
  return <div className="min-h-dvh bg-muted/35 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]">
    <aside className="border-b bg-card p-4 lg:min-h-dvh lg:border-r lg:border-b-0">
      <div className="mb-5 text-lg font-semibold">Batgram Admin</div>
      <nav aria-label="Administration" className="flex flex-wrap gap-1 lg:grid">
        {available.map(({ id, label, icon: Icon }) => <button key={id} type="button"
          aria-current={section?.id === id ? "page" : undefined} onClick={() => setSelected(id)}
          className={"flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-muted " +
            (section?.id === id ? "bg-muted font-semibold" : "")}>
          <Icon aria-hidden size={16} />{label}
        </button>)}
      </nav>
    </aside>
    <main className="min-w-0">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-card px-4 py-4 sm:px-7">
        <h1 className="text-xl font-semibold">{section?.label ?? "Administration"}</h1>
        <div className="flex items-center gap-3 text-sm">
          <span>{staff.name}</span>
          <Button type="button" variant="outline" disabled={signingOut} onClick={async () => {
            setSigningOut(true);
            setLogoutError(null);
            try {
              await api("sessions/current", "DELETE");
              release(session.token, false);
            } catch (error) {
              setLogoutError(error);
            } finally { setSigningOut(false); }
          }}>{signingOut ? "Signing out…" : "Sign out"}</Button>
        </div>
      </header>
      <div className="mx-auto max-w-7xl p-4 sm:p-7">
        <ErrorMessage error={identity.error} />
        <ErrorMessage error={logoutError} />
        {section ? pages[section.id] : <p>No sections are assigned to your staff role.</p>}
      </div>
    </main>
  </div>;
}

export function AdminPanel() {
  const cache = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [expired, setExpired] = useState(false);
  const currentToken = useRef<string | null>(null);
  const release = useCallback((token: string, ended: boolean) => {
    if (currentToken.current !== token) return;
    currentToken.current = null;
    cache.clear();
    setSession(null);
    setExpired(ended);
  }, [cache]);
  return session
    ? <Workspace session={session} release={release} />
    : <SignIn expired={expired} accept={(next) => {
      cache.clear();
      currentToken.current = next.token;
      setSession(next);
      setExpired(false);
    }} />;
}
