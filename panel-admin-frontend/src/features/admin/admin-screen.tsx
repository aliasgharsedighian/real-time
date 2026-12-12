"use client";

import { DashboardPage } from "./dashboard";
import { useWorkspace } from "./dashboard-shell";
import type { Section } from "./admin-navigation";
import { AuditPage, LogsPage, TicketsPage } from "./operations";
import { OtpQueuePage } from "./otp-queue";
import { StaffPage } from "./staff";
import { SubscriptionsPage } from "./subscriptions";
import { UserDetail, UsersPage } from "./users";
import { AnimationsPage } from "./animations";

export function AdminScreen({ section, userId }: { section: Section["id"]; userId?: number }) {
  const { api, staff } = useWorkspace();
  switch (section) {
    case "overview": return <DashboardPage api={api} staff={staff} />;
    case "users": return userId ? <UserDetail key={userId} api={api} staff={staff} id={userId} /> : <UsersPage api={api} staff={staff} />;
    case "subscriptions": return <SubscriptionsPage api={api} staff={staff} userId={userId} />;
    case "otp": return <OtpQueuePage api={api} />;
    case "tickets": return <TicketsPage api={api} staff={staff} />;
    case "animations": return <AnimationsPage api={api} />;
    case "logs": return <LogsPage api={api} />;
    case "staff": return <StaffPage api={api} staffId={staff.id} />;
    case "audit": return <AuditPage api={api} />;
  }
}
