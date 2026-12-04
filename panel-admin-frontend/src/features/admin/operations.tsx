"use client";

import { useState } from "react";
import Image from "next/image";
import { has, queryString, type ApiRequest, type AuditEntry, type List, type OperationalLog, type Staff, type Ticket, type TicketDetail } from "./admin-api";
import { date, ErrorMessage, Field, Form, inputStyle, Loading, Pager, Panel, tableStyle, useAdminQuery, value } from "./admin-ui";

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
  const [selected, setSelected] = useState<number>();
  const request = useAdminQuery<List<Ticket>>(api, queryString("tickets", { page, search, status }));
  return <Panel title="Support requests">
    <div className="mb-4 grid gap-3 sm:grid-cols-2">
      <Field label="Subject"><input className={inputStyle} value={search} maxLength={254}
        onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></Field>
      <Field label="Status"><select className={inputStyle} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
        <option value="">All tickets</option><TicketStatusOptions />
      </select></Field>
    </div>
    <ErrorMessage error={request.error} /><Loading pending={request.isPending} />
    {request.data && <>
      <div className="grid gap-2">{request.data.data.map((ticket) => (
        <article className="rounded-lg border" key={ticket.id}>
          <button type="button" className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left hover:bg-accent/40"
            aria-expanded={selected === ticket.id} onClick={() => setSelected(selected === ticket.id ? undefined : ticket.id)}>
            <span className="min-w-0 flex-1 truncate font-medium" dir="auto">{ticket.subject} · #{ticket.id}</span>
            <span className="shrink-0 rounded-full border px-2.5 py-1 text-xs">{ticketStatusLabels[ticket.status]}</span>
          </button>
          {selected === ticket.id && <TicketThread api={api} staff={staff} id={ticket.id} />}
        </article>
      ))}</div>
      {request.data.total === 0 && <p className="mt-3 text-sm">No matching tickets.</p>}
      <Pager page={page} total={request.data.total} onPage={setPage} />
    </>}
  </Panel>;
}

const ticketStatusLabels = { open: "Open", review: "In review", closed: "Closed" } as const;

function TicketStatusOptions() {
  return Object.entries(ticketStatusLabels).map(([status, label]) => <option key={status} value={status}>{label}</option>);
}

function TicketThread({ api, staff, id }: { api: ApiRequest; staff: Staff; id: number }) {
  const path = `tickets/${id}`;
  const request = useAdminQuery<TicketDetail>(api, path, true, 60_000);
  const detail = request.data;
  return (
    <div className="space-y-4 border-t px-3 py-4">
      <ErrorMessage error={request.error} />
      <Loading pending={request.isPending} />
      {detail && <>
        <p className="text-sm text-muted-foreground">Account #{detail.userId} · {date(detail.createdAt)}</p>
        <ol className="flex max-h-[34rem] flex-col gap-3 overflow-y-auto rounded-lg bg-background/50 p-3" aria-label="Ticket conversation">
          {detail.messages.map((message) => {
            const imageUrl = message.image && message.id !== null ? `/api/admin/${path}/messages/${message.id}/image` : undefined;
            return <li key={message.id ?? "initial"}
              className={`max-w-[90%] space-y-2 rounded-xl border p-3 text-sm sm:max-w-[75%] ${message.fromStaff ? "self-end bg-accent/70" : "self-start bg-card"}`}>
              <p className="text-xs font-medium text-muted-foreground">{message.fromStaff ? "Support" : "Customer"}</p>
              {message.description && <p className="whitespace-pre-wrap wrap-break-word" dir="auto">{message.description}</p>}
              {message.image && imageUrl && <a href={imageUrl} target="_blank" rel="noreferrer" aria-label="Open ticket image">
                <Image unoptimized src={imageUrl} alt="Ticket attachment" width={message.image.width} height={message.image.height}
                  className="max-h-72 w-auto max-w-full rounded-lg object-contain" />
              </a>}
              <time className="block text-xs text-muted-foreground" dateTime={message.createdAt}>{date(message.createdAt)}</time>
            </li>;
          })}
        </ol>
        {has(staff, "tickets.write") && <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Form key={detail.status} label="Update status" submit={(values) => api(path, "PATCH", { status: value(values, "status") })}>
            <Field label="Ticket status"><select name="status" className={inputStyle} defaultValue={detail.status}><TicketStatusOptions /></select></Field>
          </Form>
          {detail.status !== "closed" && <Form label="Send reply" reset submit={(values) => api(path + "/messages", "POST", { description: value(values, "description") })}>
            <Field label="Reply to customer"><textarea name="description" rows={3} required maxLength={4000} className={inputStyle} dir="auto" /></Field>
          </Form>}
        </div>}
      </>}
    </div>
  );
}
