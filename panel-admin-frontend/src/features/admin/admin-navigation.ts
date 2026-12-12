import { Activity, ClipboardList, CreditCard, FileText, Headphones, KeyRound, ShieldCheck, Sticker, Users } from "lucide-react";
import { has, type Staff } from "./admin-api";

const overview = {
  id: "overview", label: "Overview", href: "/dashboard", icon: Activity,
  permissions: ["dashboard.read", "system.read"],
} as const;
export const sections = [
  { id: "users", label: "Users", href: "/dashboard/users", icon: Users, permissions: ["users.read"] },
  { id: "subscriptions", label: "Subscriptions", href: "/dashboard/subscriptions", icon: CreditCard, permissions: ["subscriptions.read"] },
  { id: "otp", label: "OTP queue", href: "/dashboard/otp", icon: KeyRound, permissions: ["otp.read"] },
  { id: "tickets", label: "Tickets", href: "/dashboard/tickets", icon: Headphones, permissions: ["tickets.read"] },
  { id: "animations", label: "Stickers & GIFs", href: "/dashboard/animations", icon: Sticker, permissions: ["animations.manage"] },
  { id: "logs", label: "Server logs", href: "/dashboard/logs", icon: FileText, permissions: ["logs.read"] },
  { id: "staff", label: "Staff and roles", href: "/dashboard/staff", icon: ShieldCheck, permissions: [] },
  { id: "audit", label: "Audit history", href: "/dashboard/audit", icon: ClipboardList, permissions: [] },
] as const;
export const navigation = [overview, ...sections];
export type Section = typeof navigation[number];

export function canOpen(staff: Staff, section: Section) {
  return staff.isSuperAdmin || section.permissions.some((permission) => has(staff, permission));
}

export function sectionFor(path: string) {
  return sections.find(({ href }) => path === href || path.startsWith(href + "/")) ?? overview;
}
