"use client";

import { useState } from "react";
import { has, queryString, type ApiRequest, type AuditEntry, type List, type OperationalLog, type Staff, type Ticket } from "./admin-api";
import { date, ErrorMessage, Field, Form, inputStyle, Loading, Pager, Panel, tableStyle, useAdminQuery } from "./admin-ui";

export function LogsPage({ api }: { api: ApiRequest }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [source, setSource] = useState("");
  const [level, setLevel] = useState("");
  const request = useAdminQuery<List<OperationalLog>>(api, queryString("logs", { page, search, source, level }));
  return <Panel title="Operational logs">
    <div className="mb-4 grid gap-3 sm:grid-cols-3">
      <Field label="Search"><input className={inputStyle} value={search} maxLength={254} placeholder="Event, service or error code"
        onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></Field>
      <Field label="Service"><input className={inputStyle} value={source} maxLength={80} placeholder="For example, media"
        onChange={(e) => { setSource(e.target.value); setPage(1); }} /></Field>
      <Field label="Level"><select className={inputStyle} value={level} onChange={(e) => { setLevel(e.target.value); setPage(1); }}>
        <option value="">All levels</option><option value="info">Info</option><option value="warn">Warning</option><option value="error">Error</option>
      </select></Field>
    </div>
    <ErrorMessage error={request.error} /><Loading pending={request.isPending} />
    {request.data && <>
      <div className="overflow-auto"><table className={tableStyle}>
        <thead><tr><th>Time</th><th>Level</th><th>Service</th><th>Event</th><th>Details</th></tr></thead>
        <tbody>{request.data.data.map((log) => <tr key={log.id}>
          <td>{date(log.occurredAt)}</td><td>{log.level}</td><td>{log.source}</td><td>{log.event}</td>
          <td>{Object.entries(log.details).map(([field, detail]) => field + "=" + detail).join(" · ") || "—"}</td>
        </tr>)}</tbody>
      </table></div>
      {request.data.total === 0 && <p className="mt-3 text-sm">No matching logs.</p>}
      <Pager page={page} total={request.data.total} onPage={setPage} />
    </>}
  </Panel>;
}

export function AuditPage({ api }: { api: ApiRequest }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const request = useAdminQuery<List<AuditEntry>>(api, queryString("audit", { page, search }));
  return <Panel title="Administrative audit">
    <Field label="Search action or target"><input className={inputStyle} value={search} maxLength={254}
      onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></Field>
    <ErrorMessage error={request.error} /><Loading pending={request.isPending} />
    {request.data && <>
      <div className="overflow-auto"><table className={tableStyle}>
        <thead><tr><th>Time</th><th>Staff ID</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
        <tbody>{request.data.data.map((log) => <tr key={log.id}>
          <td>{date(log.createdAt)}</td><td>{log.staffId}</td><td>{log.action}</td><td>{log.target}</td>
          <td><code>{JSON.stringify(log.detail)}</code></td>
        </tr>)}</tbody>
      </table></div>
      {request.data.total === 0 && <p className="mt-3 text-sm">No matching entries.</p>}
      <Pager page={page} total={request.data.total} onPage={setPage} />
    </>}
  </Panel>;
}

export function TicketsPage({ api, staff }: { api: ApiRequest; staff: Staff }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const request = useAdminQuery<List<Ticket>>(api, queryString("tickets", { page, search, status }));
  return <Panel title="Support requests">
    <div className="mb-4 grid gap-3 sm:grid-cols-2">
      <Field label="Subject"><input className={inputStyle} value={search} maxLength={254}
        onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></Field>
      <Field label="Status"><select className={inputStyle} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
        <option value="">All tickets</option><option value="open">Open</option><option value="resolved">Resolved</option>
      </select></Field>
    </div>
    <ErrorMessage error={request.error} /><Loading pending={request.isPending} />
    {request.data && <>
      <div className="grid gap-2">{request.data.data.map((ticket) => <details key={ticket.id} className="rounded-lg border p-3">
        <summary className="cursor-pointer font-medium">{ticket.subject} · #{ticket.id} · {ticket.resolvedAt ? "Resolved" : "Open"}</summary>
        <p className="my-2 text-sm text-muted-foreground">Account #{ticket.userId} · {date(ticket.createdAt)}</p>
        <p className="mb-3 whitespace-pre-wrap wrap-break-word text-sm">{ticket.description}</p>
        {has(staff, "tickets.write") && <Form label={ticket.resolvedAt ? "Reopen" : "Resolve"}
          submit={() => api("tickets/" + ticket.id, "PATCH", { resolved: !ticket.resolvedAt })}>{null}</Form>}
      </details>)}</div>
      {request.data.total === 0 && <p className="mt-3 text-sm">No matching tickets.</p>}
      <Pager page={page} total={request.data.total} onPage={setPage} />
    </>}
  </Panel>;
}
