import type { ReactNode } from "react";
import { getStaff } from "@/features/admin/admin-session.server";
import { DashboardShell } from "@/features/admin/dashboard-shell";
import { RefineProvider } from "../refine-provider";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const staff = await getStaff();
  // Each page validates the session with its own destination for deep links.
  if (!staff) return children;
  return <RefineProvider><DashboardShell initialStaff={staff}>{children}</DashboardShell></RefineProvider>;
}
