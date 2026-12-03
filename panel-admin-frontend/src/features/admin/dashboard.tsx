"use client";

import { Activity, UserCheck, Users } from "lucide-react";
import type { ApiRequest, Dashboard, System, Staff } from "./admin-api";
import { has } from "./admin-api";
import { bytes, date, ErrorMessage, Loading, Panel, tableStyle, useAdminQuery } from "./admin-ui";

export function DashboardPage({ api, staff }: { api: ApiRequest; staff: Staff }) {
  const dashboard = useAdminQuery<Dashboard>(api, "dashboard", has(staff, "dashboard.read"), 30_000);
  const system = useAdminQuery<System>(api, "system", has(staff, "system.read"), 30_000);
  const activity = dashboard.data;
  const host = system.data;
  return <div className="grid gap-5">
    {has(staff, "dashboard.read") && <Panel title="Platform activity">
      <ErrorMessage error={dashboard.error} /><Loading pending={dashboard.isPending} />
      {activity && <>
        <dl className="grid gap-4 sm:grid-cols-3">
          {[
            { label: "Registered", count: activity.registered, Icon: Users },
            { label: "Enabled", count: activity.enabled, Icon: UserCheck },
            { label: "Online", count: activity.online, Icon: Activity },
          ].map(({ label, count, Icon }) => <div key={label} className="relative rounded-lg border bg-background/50 px-4 py-4">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{count.toLocaleString()}</dd>
              <Icon aria-hidden className="absolute top-4 right-4 size-5 text-primary" />
            </div>)}
        </dl>
        <div className="mt-4 overflow-auto"><table className={tableStyle}>
          <thead><tr><th>Period</th><th>Active users</th><th>New users</th></tr></thead>
          <tbody>{activity.periods.map((period) => <tr key={period.days}>
            <td>Last {period.days} day{period.days === 1 ? "" : "s"}</td>
            <td>{period.active.toLocaleString()}</td><td>{period.registered.toLocaleString()}</td>
          </tr>)}</tbody>
        </table></div>
        <p className="mt-3 text-sm text-muted-foreground">Updated {date(activity.sampledAt)}</p>
      </>}
    </Panel>}
    {has(staff, "system.read") && <Panel title="Server and services">
      <ErrorMessage error={system.error} /><Loading pending={system.isPending} />
      {host && <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {Object.entries({
          Status: host.status,
          CPU: host.cpuPercent === null ? "Unavailable" : host.cpuPercent + "%",
          "RAM used": bytes(host.ramUsedBytes) + " of " + bytes(host.ramBytes),
          "Upload disk used": bytes(host.disk?.usedBytes),
          "Upload disk available": bytes(host.disk?.availableBytes),
          "API process memory": bytes(host.processRssBytes),
          "Host uptime": Math.floor(host.uptimeSeconds / 3600).toLocaleString() + " hours",
          ...Object.fromEntries(Object.entries(host.services).map(([name, up]) => [name, up ? "Available" : "Unavailable"])),
          Sampled: date(host.sampledAt),
        }).map(([label, detail]) => <div key={label} className="rounded-lg border bg-background/40 p-3">
          <dt className="text-muted-foreground">{label}</dt><dd className="mt-1 font-medium">{detail}</dd>
        </div>)}
      </dl>}
    </Panel>}
  </div>;
}
