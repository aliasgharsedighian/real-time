import { redirect } from "next/navigation";
import { getStaff } from "@/features/admin/admin-session.server";
import { dashboardDestination } from "@/features/admin/admin-api";
import { SignIn } from "@/features/admin/sign-in";

export default async function LoginPage({
  searchParams,
}: { searchParams: Promise<{ next?: string | string[]; expired?: string }> }) {
  const query = await searchParams;
  const destination = dashboardDestination(query.next);
  if (await getStaff()) redirect(destination);
  return <SignIn destination={destination} expired={query.expired === "1"} />;
}
