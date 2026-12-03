import { redirect } from "next/navigation";
import { requireStaff } from "@/features/admin/admin-session.server";
import { canOpen, navigation } from "@/features/admin/admin-navigation";
import { AdminScreen } from "@/features/admin/admin-screen";

export default async function OverviewPage() {
  const staff = await requireStaff("/dashboard");
  const first = navigation.find((section) => canOpen(staff, section));
  if (first && first.id !== "overview") redirect(first.href);
  return first ? <AdminScreen section="overview" /> : <p>No sections are assigned to your staff role.</p>;
}
