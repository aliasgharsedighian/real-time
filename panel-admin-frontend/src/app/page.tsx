import { redirect } from "next/navigation";
import { getStaff } from "@/features/admin/admin-session.server";

export default async function HomePage() {
  redirect(await getStaff() ? "/dashboard" : "/login");
}
