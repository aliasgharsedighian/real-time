"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Menu, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ApiError, adminFetch, loginPath, type ApiRequest, type Staff } from "./admin-api";
import { canOpen, navigation, sectionFor } from "./admin-navigation";
import { ErrorMessage, useAdminQuery } from "./admin-ui";

const WorkspaceContext = createContext<{ api: ApiRequest; staff: Staff } | null>(null);

export function useWorkspace() {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error("The dashboard needs a staff session.");
  return workspace;
}

export function DashboardShell({ initialStaff, children }: { initialStaff: Staff; children: ReactNode }) {
  const path = usePathname();
  const [logoutError, setLogoutError] = useState<unknown>();
  const [signingOut, setSigningOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const api: ApiRequest = useCallback(async (resource, method, data, signal) => {
    try {
      return await adminFetch(resource, method, data, signal);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401)
        window.location.replace(loginPath(window.location.pathname + window.location.search, true));
      throw error;
    }
  }, []);
  const identity = useAdminQuery<Staff>(api, "me", true, 30_000);
  const staff = identity.data ?? initialStaff;
  const section = sectionFor(path);
  const userDetail = /^\/dashboard\/users\/(\d+)$/.exec(path)?.[1];
  const available = navigation.filter((entry) => canOpen(staff, entry));
  const canRender = canOpen(staff, section) || path === "/dashboard";

  useEffect(() => {
    if (!menuOpen) return;
    const desktop = window.matchMedia("(min-width: 64rem)");
    function closeOnDesktop(event: MediaQueryListEvent) {
      if (event.matches) setMenuOpen(false);
    }
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [menuOpen]);

  async function signOut() {
    setSigningOut(true);
    setLogoutError(null);
    try {
      await adminFetch("sessions/current", "DELETE");
      window.location.replace("/login");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) window.location.replace("/login");
      else setLogoutError(error);
      setSigningOut(false);
    }
  }

  const sidebar = <>
        <Link href="/dashboard" onNavigate={() => setMenuOpen(false)} className="flex w-fit shrink-0 items-center gap-3 rounded-lg px-1 focus-visible:outline-2 focus-visible:outline-primary">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sidebar-accent text-sidebar-primary ring-1 ring-sidebar-primary/20">
            <ShieldCheck aria-hidden className="size-5" />
          </span>
          <div>
            <span className="block font-semibold tracking-tight">Batgram</span>
            <span className="block text-xs font-medium text-admin-mark">Admin console</span>
          </div>
        </Link>
        <nav aria-label="Administration" className="-mx-1 grid content-start gap-1 overflow-y-auto px-1 pb-1">
          {available.map(({ id, label, href, icon: Icon }) => <Link key={id} href={href}
            onNavigate={() => setMenuOpen(false)}
            aria-current={section.id === id ? "page" : undefined}
            className="flex min-h-10 shrink-0 items-center gap-2.5 rounded-lg border border-transparent px-3 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-foreground focus-visible:outline-2 focus-visible:outline-primary aria-[current=page]:border-sidebar-primary/25 aria-[current=page]:bg-sidebar-accent aria-[current=page]:text-sidebar-accent-foreground">
            <Icon aria-hidden className="size-4 shrink-0" />{label}
          </Link>)}
        </nav>
  </>;

  return <WorkspaceContext.Provider value={{ api, staff }}>
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="hidden min-w-0 flex-col gap-8 border-r border-sidebar-border bg-sidebar px-4 py-6 text-sidebar-foreground lg:sticky lg:top-0 lg:flex lg:h-dvh">
        {sidebar}
      </aside>

      <main className="min-w-0">
        <header className="sticky top-0 z-30 border-b bg-[color-mix(in_srgb,var(--card)_65%,var(--background))]">
          <div className="mx-auto flex max-w-[94rem] flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-7 lg:px-9">
            <div className="flex min-w-0 items-center gap-3">
              <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
                <SheetTrigger aria-label="Open navigation" render={<Button type="button" size="icon-lg" variant="outline" className="lg:hidden" />}>
                  <Menu aria-hidden />
                </SheetTrigger>
                <SheetContent side="left" className="max-w-72! gap-6 border-sidebar-border bg-sidebar px-4 py-6 text-sidebar-foreground data-starting-style:-translate-x-full! data-ending-style:-translate-x-full! motion-reduce:transition-none">
                  <SheetTitle className="sr-only">Administration navigation</SheetTitle>
                  {sidebar}
                </SheetContent>
              </Sheet>
              <div className="min-w-0">
                {userDetail && <Link href="/dashboard/users" className="mb-1 inline-block rounded text-xs font-medium text-primary hover:underline focus-visible:outline-2">Users</Link>}
                <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{userDetail ? "User #" + userDetail : section.label}</h1>
              </div>
            </div>
            <div className="flex min-w-0 items-center gap-3 text-sm">
              <span className="max-w-40 truncate text-muted-foreground">{staff.name}</span>
              <Button type="button" variant="outline" className="h-9" disabled={signingOut} onClick={signOut}>
                <LogOut aria-hidden />{signingOut ? "Signing out…" : "Sign out"}
              </Button>
            </div>
          </div>
        </header>
        <div className="mx-auto grid max-w-[94rem] gap-4 px-4 py-5 sm:px-7 sm:py-7 lg:px-9">
          <ErrorMessage error={identity.error} />
          <ErrorMessage error={logoutError} />
          {canRender ? children : <p>Your role no longer has access to this page.</p>}
        </div>
      </main>
    </div>
  </WorkspaceContext.Provider>;
}
