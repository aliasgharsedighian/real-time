import { NotificationSettings } from "@/features/notifications/NotificationSettings";
import { BlockedUsersSettings } from "@/features/chat/components/BlockedUsersSettings";
import { ThemePicker } from "@/shared/components/ThemePicker";
import { DashboardLink } from "@/app/dashboard-navigation";
import { ChevronRight, Database, KeyRound } from "lucide-react";

export default function SettingsPage() {
  return (
    <div className="brand-scene flex-1 p-4 pb-8 sm:p-8">
      <section className="brand-panel mx-auto max-w-xl rounded-3xl p-6">
        <ThemePicker />
      </section>
      <NotificationSettings />
      <BlockedUsersSettings />
      <DashboardLink to="/dashboard/settings/change-password" className="brand-panel mx-auto mt-5 flex max-w-xl items-center gap-3 rounded-3xl p-6 font-semibold hover:text-brand">
        <KeyRound className="size-5 text-brand" />
        Change password
        <ChevronRight className="ml-auto size-4 shrink-0" />
      </DashboardLink>
      <DashboardLink to="/dashboard/settings/storage" className="brand-panel mx-auto mt-5 flex max-w-xl items-center gap-3 rounded-3xl p-6 font-semibold hover:text-brand">
        <Database className="size-5 text-brand" />
        Storage &amp; Usage Management
        <ChevronRight className="ml-auto size-4 shrink-0" />
      </DashboardLink>
    </div>
  );
}
