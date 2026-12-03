import { notFound, redirect } from "next/navigation";
import { requireStaff } from "@/features/admin/admin-session.server";
import { has } from "@/features/admin/admin-api";
import { AdminScreen } from "@/features/admin/admin-screen";

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const userId = Number(id);
  if (!/^[1-9]\d{0,9}$/.test(id) || userId > 2147483647) notFound();
  const staff = await requireStaff("/dashboard/users/" + id);
  if (!has(staff, "users.read")) redirect("/dashboard");
  return <AdminScreen section="users" userId={userId} />;
}
