import { notFound, redirect } from "next/navigation";
import { requireStaff } from "@/features/admin/admin-session.server";
import { canOpen, sections } from "@/features/admin/admin-navigation";
import { AdminScreen } from "@/features/admin/admin-screen";

export default async function SectionPage({
  params, searchParams,
}: { params: Promise<{ section: string }>; searchParams: Promise<{ account?: string }> }) {
  const { section } = await params;
  const entry = sections.find(({ id }) => id === section);
  if (!entry) notFound();
  const account = entry.id === "subscriptions" ? (await searchParams).account : undefined;
  const accountId = account && /^[1-9]\d{0,9}$/.test(account) && Number(account) <= 2147483647
    ? Number(account) : undefined;
  const staff = await requireStaff(entry.href + (accountId ? "?account=" + accountId : ""));
  if (!canOpen(staff, entry)) redirect("/dashboard");
  return <AdminScreen section={entry.id} userId={accountId} />;
}
