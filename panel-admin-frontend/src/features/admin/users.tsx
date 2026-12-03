"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { has, queryString, type Account, type ApiRequest, type Identity, type List, type Staff, type Usage } from "./admin-api";
import { bytes, date, ErrorMessage, Field, Form, inputStyle, Loading, optionalNumber, Pager, Panel, tableStyle, useAdminQuery, value } from "./admin-ui";
import { AccountSubscriptions } from "./subscriptions";

const emptyFilters = { search: "", status: "", planId: "", since: "", until: "", sort: "createdAt", direction: "desc" };
const name = (user: Account) => [user.profile?.firstname, user.profile?.lastname].filter(Boolean).join(" ") || "—";
const exact = (amount: string) => BigInt(amount).toLocaleString() + " B";

function accountFields(user?: Account) {
  return <div className="grid gap-3 sm:grid-cols-2">
    <Field label="First name"><input className={inputStyle} name="firstname" defaultValue={user?.profile?.firstname ?? ""} maxLength={80} /></Field>
    <Field label="Last name"><input className={inputStyle} name="lastname" defaultValue={user?.profile?.lastname ?? ""} maxLength={80} /></Field>
    <Field label="Username"><input className={inputStyle} name="username" defaultValue={user?.username ?? ""} pattern="[A-Za-z0-9_]{3,32}" /></Field>
    <Field label="Phone"><input className={inputStyle} name="phoneNumber" type="tel" defaultValue={user?.phoneNumber ?? ""} pattern="\+?[0-9]{7,20}" /></Field>
    <Field label="Email"><input className={inputStyle} name="email" type="email" defaultValue={user?.email ?? ""} required={!user} maxLength={254} /></Field>
    <Field label="Status"><select className={inputStyle} name="status" defaultValue={user?.status ?? "active"}>
      <option value="active">Active</option><option value="disabled">Disabled</option>
    </select></Field>
  </div>;
}

function accountValues(data: FormData) {
  return {
    firstname: value(data, "firstname") || null, lastname: value(data, "lastname") || null,
    username: value(data, "username") || null, phoneNumber: value(data, "phoneNumber") || null,
    email: value(data, "email") || null, status: value(data, "status"),
  };
}

function UserDetail({ api, staff, id, close }: {
  api: ApiRequest; staff: Staff; id: number; close: () => void;
}) {
  const request = useAdminQuery<Account & { usage: Usage }>(api, "users/" + id);
  const user = request.data;
  const writable = has(staff, "users.write") && user?.status !== "deleted";
  return <div className="grid gap-5">
    <div><Button variant="outline" type="button" onClick={close}>Back to users</Button></div>
    <Panel title={"Account #" + id}>
      <Loading pending={request.isPending} /><ErrorMessage error={request.error} />
      {user && <>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          {Object.entries({
            Name: name(user), Email: user.email ?? "—", Username: user.username ?? "—",
            Phone: user.phoneNumber ?? "—", Status: user.status, Joined: date(user.createdAt), Plan: user.plan?.name ?? "Free",
          }).map(([label, detail]) => <div key={label} className="min-w-0">
            <dt className="text-muted-foreground">{label}</dt><dd className="wrap-break-word">{detail}</dd>
          </div>)}
        </dl>
        {writable && <details className="mt-4 rounded-lg border p-3">
          <summary className="cursor-pointer font-medium">Edit account</summary>
          <div className="mt-4"><Form submit={(data) => api("users/" + id, "PATCH", accountValues(data))}>
            {accountFields(user)}
          </Form></div>
        </details>}
      </>}
    </Panel>
    {user && <Panel title="Resource usage">
      <dl className="mb-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        {Object.entries({
          Files: user.usage.fileCount.toLocaleString(),
          "Used space": bytes(user.usage.usedBytes) + " · " + exact(user.usage.usedBytes),
          "Allowed space": bytes(user.usage.storageBytes) + " · " + exact(user.usage.storageBytes),
          "Remaining space": bytes(user.usage.remainingBytes) + " · " + exact(user.usage.remainingBytes),
          "Override": user.usage.storageOverrideBytes === null ? "Use plan limit" : exact(user.usage.storageOverrideBytes),
          "Direct contacts": user.usage.contacts + " / " + (user.usage.contactLimit ?? "Unlimited"),
        }).map(([label, detail]) => <div key={label} className="rounded-lg border p-3">
          <dt className="text-muted-foreground">{label}</dt><dd>{detail}</dd>
        </div>)}
      </dl>
      {writable && <Form submit={(data) => api("users/" + id + "/storage", "PUT", { storageBytes: optionalNumber(data, "storageBytes") })}>
        <Field label="Storage override (bytes). Leave empty to use the plan limit.">
          <input className={inputStyle} name="storageBytes" type="number" min={0} step={1} max={Number.MAX_SAFE_INTEGER}
            defaultValue={user.usage.storageOverrideBytes ?? ""} />
        </Field>
      </Form>}
    </Panel>}
    {user && has(staff, "subscriptions.read") && <AccountSubscriptions api={api} staff={staff} userId={id} editable={writable || user.status !== "deleted"} />}
    {user && writable && <Panel title="Delete account">
      <Form label="Delete account" submit={async (data) => {
        if (value(data, "confirm") !== String(id)) throw new Error("Enter the account ID to confirm.");
        await api("users/" + id, "DELETE");
        close();
      }}>
        <Field label={"Enter account ID " + id + " to confirm permanent account anonymization."}>
          <input className={inputStyle} name="confirm" required inputMode="numeric" />
        </Field>
      </Form>
    </Panel>}
  </div>;
}

export function UsersPage({ api, staff }: { api: ApiRequest; staff: Staff }) {
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number | null>(null);
  const [create, setCreate] = useState(false);
  const end = filters.until ? new Date(filters.until + "T00:00:00Z") : null;
  if (end) end.setUTCDate(end.getUTCDate() + 1);
  const options = useAdminQuery<Identity[]>(api, "users/filters");
  const results = useAdminQuery<List<Account>>(api, queryString("users", {
    ...filters, until: end?.toISOString(), page,
  }));
  function filter(field: keyof typeof emptyFilters, input: string) {
    setFilters((previous) => ({ ...previous, [field]: input }));
    setPage(1);
  }
  if (selected !== null) return <UserDetail api={api} staff={staff} id={selected} close={() => setSelected(null)} />;
  return <div className="grid gap-5">
    {has(staff, "users.write") && <div>
      <Button type="button" variant="outline" onClick={() => setCreate(!create)}>{create ? "Close form" : "Create account"}</Button>
    </div>}
    {create && has(staff, "users.write") && <Panel title="New account">
      <Form reset label="Create account" submit={(data) => api("users", "POST", {
        ...accountValues(data), password: String(data.get("password") ?? ""),
      })}>
        {accountFields()}
        <Field label="Initial password"><input className={inputStyle} name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></Field>
      </Form>
    </Panel>}
    <Panel title="Registered users">
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Field label="Search"><input className={inputStyle} value={filters.search} maxLength={254}
          placeholder="Name, username, phone or email" onChange={(e) => filter("search", e.target.value)} /></Field>
        <Field label="Status"><select className={inputStyle} value={filters.status} onChange={(e) => filter("status", e.target.value)}>
          <option value="">All statuses</option><option value="active">Active</option>
          <option value="disabled">Disabled</option><option value="deleted">Deleted</option>
        </select></Field>
        <Field label="Plan"><select className={inputStyle} value={filters.planId} onChange={(e) => filter("planId", e.target.value)}>
          <option value="">All plans</option><option value="0">Free</option>
          {options.data?.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
        </select></Field>
        <Field label="Sort"><select className={inputStyle} value={filters.sort} onChange={(e) => filter("sort", e.target.value)}>
          <option value="createdAt">Registration date</option><option value="id">ID</option>
          <option value="email">Email</option><option value="username">Username</option>
          <option value="firstname">First name</option><option value="phoneNumber">Phone</option><option value="status">Status</option>
        </select></Field>
        <Field label="Registered from (UTC)"><input className={inputStyle} type="date" value={filters.since} onChange={(e) => filter("since", e.target.value)} /></Field>
        <Field label="Registered through (UTC)"><input className={inputStyle} type="date" value={filters.until} onChange={(e) => filter("until", e.target.value)} /></Field>
        <Field label="Order"><select className={inputStyle} value={filters.direction} onChange={(e) => filter("direction", e.target.value)}>
          <option value="desc">Descending</option><option value="asc">Ascending</option>
        </select></Field>
      </div>
      <ErrorMessage error={options.error || results.error} /><Loading pending={results.isPending} />
      {results.data && <><div className="overflow-auto"><table className={tableStyle}>
        <thead><tr><th>ID</th><th>Name</th><th>Username</th><th>Email</th><th>Phone</th><th>Status</th><th>Plan</th><th>Joined</th><th>Details</th></tr></thead>
        <tbody>{results.data.data.map((user) => <tr key={user.id}>
          <td>{user.id}</td><td>{name(user)}</td><td>{user.username ?? "—"}</td><td>{user.email ?? "—"}</td>
          <td>{user.phoneNumber ?? "—"}</td><td>{user.status}</td><td>{user.plan?.name ?? "Free"}</td><td>{date(user.createdAt)}</td>
          <td><Button type="button" size="sm" variant="outline" onClick={() => setSelected(user.id)}>Open #{user.id}</Button></td>
        </tr>)}</tbody>
      </table></div>
      {results.data.total === 0 && <p className="mt-3 text-sm">No matching users.</p>}
      <Pager page={page} total={results.data.total} onPage={setPage} /></>}
    </Panel>
  </div>;
}
