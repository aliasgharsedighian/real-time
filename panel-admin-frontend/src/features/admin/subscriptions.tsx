"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { has, type ApiRequest, type Limits, type Plan, type Plans, type Staff, type Subscription } from "./admin-api";
import { bytes, date, ErrorMessage, Field, Form, inputStyle, Loading, optionalNumber, Panel, tableStyle, useAdminQuery, value } from "./admin-ui";

function limitFields(limits?: Limits) {
  return <div className="grid gap-3 sm:grid-cols-2">
    <Field label="Storage limit (bytes)"><input className={inputStyle} name="storageBytes" type="number" required
      min={0} max={Number.MAX_SAFE_INTEGER} step={1} defaultValue={limits?.storageBytes} /></Field>
    <Field label="Direct contacts (empty means unlimited)"><input className={inputStyle} name="contactLimit" type="number"
      min={0} max={1_000_000} step={1} defaultValue={limits?.contactLimit ?? ""} /></Field>
  </div>;
}
function limitValues(data: FormData) {
  return { storageBytes: Number(value(data, "storageBytes")), contactLimit: optionalNumber(data, "contactLimit") };
}

function PlanForm({ api, plan }: { api: ApiRequest; plan?: Plan }) {
  return <Form reset={!plan} label={plan ? "Save plan" : "Create plan"} submit={(data) => api(
    plan ? "plans/" + plan.id : "plans", plan ? "PUT" : "POST", {
      ...limitValues(data), name: value(data, "name"), months: Number(value(data, "months")), enabled: data.has("enabled"),
    },
  )}>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Plan name"><input className={inputStyle} name="name" required maxLength={80} defaultValue={plan?.name} /></Field>
      <Field label="Duration"><select className={inputStyle} name="months" defaultValue={plan?.months ?? 1}>
        {[1, 3, 6, 12].map((months) => <option key={months} value={months}>{months} month{months === 1 ? "" : "s"}</option>)}
      </select></Field>
    </div>
    {limitFields(plan)}
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={plan?.enabled ?? true} /> Enabled for assignment</label>
  </Form>;
}

export function AccountSubscriptions({ api, staff, userId, editable = true }: {
  api: ApiRequest; staff: Staff; userId: number; editable?: boolean;
}) {
  const path = "users/" + userId + "/subscriptions";
  const history = useAdminQuery<Subscription[]>(api, path);
  const writable = editable && has(staff, "subscriptions.write");
  const plans = useAdminQuery<Plans>(api, "plans", writable);
  const current = history.data?.find((row) => row.status === "active");
  const choices = plans.data?.plans.filter((plan) => plan.enabled && plan.id !== current?.plan.id) ?? [];
  return <Panel title={"Subscription history · Account #" + userId}>
    <ErrorMessage error={history.error || (writable && plans.error)} /><Loading pending={history.isPending} />
    {history.data && <>
      {history.data.length === 0 ? <p className="text-sm text-muted-foreground">No subscription history.</p> :
        <div className="overflow-auto"><table className={tableStyle}>
          <thead><tr><th>Plan</th><th>Starts</th><th>Ends</th><th>Status</th><th>Cancelled or replaced</th></tr></thead>
          <tbody>{history.data.map((item) => <tr key={item.id}>
            <td>{item.plan.name}</td><td>{date(item.startsAt)}</td><td>{date(item.endsAt)}</td>
            <td>{item.status}</td><td>{date(item.cancelledAt ?? item.replacedAt)}</td>
          </tr>)}</tbody>
        </table></div>}
      {writable && <div className="mt-4 grid gap-4">
        {choices.length > 0 && <Form key={current?.id ?? "free"} label={current ? "Change subscription" : "Assign subscription"}
          submit={(data) => api(path, "POST", { action: current ? "change" : "assign", planId: Number(value(data, "planId")) })}>
          <Field label="Select an enabled plan"><select className={inputStyle} name="planId" required>
            <option value="">Select a plan</option>
            {choices.map((plan) => <option key={plan.id} value={plan.id}>{plan.name} · {plan.months} month(s)</option>)}
          </select></Field>
        </Form>}
        {current && <div className="grid gap-3 sm:grid-cols-2">
          {plans.data?.plans.some((plan) => plan.id === current.plan.id && plan.enabled) &&
            <Form label="Renew current plan" submit={() => api(path, "POST", { action: "renew" })}>{null}</Form>}
          <Form label="Cancel subscription" submit={() => api(path, "POST", { action: "cancel" })}>
            <label className="flex gap-2 text-sm"><input type="checkbox" required /> Confirm immediate cancellation</label>
          </Form>
        </div>}
      </div>}
    </>}
  </Panel>;
}

export function SubscriptionsPage({ api, staff, userId }: { api: ApiRequest; staff: Staff; userId?: number }) {
  const router = useRouter();
  const [editing, setEditing] = useState<number | null>(null);
  const [create, setCreate] = useState(false);
  const request = useAdminQuery<Plans>(api, "plans");
  const data = request.data;
  const writable = has(staff, "subscriptions.write");
  return <div className="grid gap-5">
    <Panel title="Free plan limits">
      <ErrorMessage error={request.error} /><Loading pending={request.isPending} />
      {data && <><p className="mb-3 text-sm">{bytes(data.free.storageBytes)} storage · {data.free.contactLimit ?? "Unlimited"} direct contacts</p>
        {writable && <Form submit={(values) => api("free-limits", "PUT", limitValues(values))}>{limitFields(data.free)}</Form>}
      </>}
    </Panel>
    <Panel title="Subscription plans">
      {writable && <div className="mb-4"><Button variant="outline" type="button" onClick={() => setCreate(!create)}>
        {create ? "Close form" : "New plan"}
      </Button></div>}
      {create && writable && <div className="mb-4"><PlanForm api={api} /></div>}
      {data?.plans.length === 0 && <p className="text-sm text-muted-foreground">No paid plans yet.</p>}
      {data && data.plans.length > 0 && <div className="overflow-auto"><table className={tableStyle}>
        <thead><tr><th>Name</th><th>Months</th><th>Storage</th><th>Direct contacts</th><th>Status</th>{writable && <th>Actions</th>}</tr></thead>
        <tbody>{data.plans.map((plan) => <tr key={plan.id}><td>{plan.name}</td><td>{plan.months}</td><td>{bytes(plan.storageBytes)}</td>
          <td>{plan.contactLimit ?? "Unlimited"}</td><td>{plan.enabled ? "Enabled" : "Disabled"}</td>
          {writable && <td><Button type="button" size="sm" variant="outline" onClick={() => setEditing(editing === plan.id ? null : plan.id)}>Edit</Button></td>}
        </tr>)}</tbody>
      </table></div>}
      {writable && data?.plans.find((plan) => plan.id === editing) && <div className="mt-4 rounded-lg border p-3">
        <PlanForm key={editing} api={api} plan={data.plans.find((plan) => plan.id === editing)} />
      </div>}
    </Panel>
    <Panel title="Find account subscription">
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
        event.preventDefault();
        router.push("/dashboard/subscriptions?account=" + Number(value(new FormData(event.currentTarget), "id")));
      }}>
        <Field label="Account ID"><input className={inputStyle} name="id" type="number" required min={1} max={2147483647} step={1} defaultValue={userId} /></Field>
        <Button type="submit">Show history</Button>
      </form>
    </Panel>
    {userId !== undefined && <AccountSubscriptions key={userId} api={api} staff={staff} userId={userId} />}
  </div>;
}
