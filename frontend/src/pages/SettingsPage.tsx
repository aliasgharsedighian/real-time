import { NotificationSettings } from "@/features/notifications/NotificationSettings";
import { BlockedUsersSettings } from "@/features/chat/components/BlockedUsersSettings";
import { ThemePicker } from "@/shared/components/ThemePicker";

export default function SettingsPage() {
  return (
    <div className="brand-scene flex-1 p-4 pb-8 sm:p-8">
      <section className="brand-panel mx-auto max-w-xl rounded-3xl p-6">
        <ThemePicker />
      </section>
      <NotificationSettings />
      <BlockedUsersSettings />
    </div>
  );
}
