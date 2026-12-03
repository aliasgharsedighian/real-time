"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { ApiRequest, Role, StaffIndex, StaffRecord } from "./admin-api";
import { ErrorMessage, Field, Form, inputStyle, Loading, Panel, tableStyle, useAdminQuery, value } from "./admin-ui";

function roleFields(roles: Role[], defaultValue?: number | null) {
  return <Field label="Role"><select className={inputStyle} name="roleId" required defaultValue={defaultValue ?? ""}>
    <option value="">Select a role</option>
    {roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
  </select></Field>;
}

function RoleForm({ api, options, role }: { api: ApiRequest; options: string[]; role?: Role }) {
  return <Form reset={!role} label={role ? "Save role" : "Create role"} submit={(data) => api(
    role ? "roles/" + role.id : "roles", role ? "PUT" : "POST",
    { name: value(data, "name"), permissions: data.getAll("permissions") },
  )}>
    <Field label="Role name"><input className={inputStyle} name="name" required maxLength={80} defaultValue={role?.name} /></Field>
    <fieldset className="grid gap-2 sm:grid-cols-2">
      <legend className="mb-2 text-sm font-medium">Permissions</legend>
      {options.map((permission) => <label key={permission} className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="permissions" value={permission} defaultChecked={role?.permissions.includes(permission)} />
        {permission}
      </label>)}
    </fieldset>
  </Form>;
}

function StaffEdit({ api, staff, roles }: { api: ApiRequest; staff: StaffRecord; roles: Role[] }) {
  return <Form label="Update staff account" submit={(data) => api("staff/" + staff.id, "PATCH", {
    ...(!staff.isSuperAdmin && { roleId: Number(value(data, "roleId")), disabled: data.has("disabled") }),
    password: String(data.get("password") ?? "") || undefined,
  })}>
    {!staff.isSuperAdmin && <>
      {roleFields(roles, staff.roleId)}
      <label className="flex items-center gap-2 text-sm"><input name="disabled" type="checkbox" defaultChecked={!!staff.disabledAt} /> Disable access</label>
    </>}
    <Field label="New password (optional)">
      <input className={inputStyle} name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} />
    </Field>
  </Form>;
}

export function StaffPage({ api, staffId }: { api: ApiRequest; staffId: number }) {
  const request = useAdminQuery<StaffIndex>(api, "staff");
  const [activeRole, setActiveRole] = useState<number | null>(null);
  const [activeStaff, setActiveStaff] = useState<number | null>(null);
  const [creating, setCreating] = useState<"role" | "staff" | null>(null);
  const data = request.data;
  const editedRole = data?.roles.find((role) => role.id === activeRole);
  const editedStaff = data?.staff.find((staff) => staff.id === activeStaff);
  if (!data) return <><ErrorMessage error={request.error} /><Loading pending={request.isPending} /></>;
  return <div className="grid gap-5">
    <Panel title="Staff accounts">
      <div className="mb-4"><Button type="button" variant="outline" onClick={() => setCreating(creating === "staff" ? null : "staff")}>
        {creating === "staff" ? "Close form" : "Add staff account"}
      </Button></div>
      {creating === "staff" && <div className="mb-4">
        <Form reset label="Create staff account" submit={(values) => api("staff", "POST", {
          name: value(values, "name"), email: value(values, "email"),
          password: String(values.get("password") ?? ""), roleId: Number(value(values, "roleId")),
        })}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name"><input className={inputStyle} name="name" maxLength={120} required /></Field>
            <Field label="Email"><input className={inputStyle} name="email" type="email" maxLength={254} required /></Field>
            <Field label="Initial password"><input className={inputStyle} name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></Field>
            {roleFields(data.roles)}
          </div>
        </Form>
      </div>}
      <div className="overflow-auto"><table className={tableStyle}>
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{data.staff.map((staff) => <tr key={staff.id}>
          <td>{staff.name}{staff.id === staffId ? " (you)" : ""}</td><td>{staff.email}</td>
          <td>{staff.isSuperAdmin ? "Super Admin" : data.roles.find((role) => role.id === staff.roleId)?.name ?? "—"}</td>
          <td>{staff.disabledAt ? "Disabled" : "Enabled"}</td>
          <td><Button type="button" size="sm" variant="outline" onClick={() => setActiveStaff(activeStaff === staff.id ? null : staff.id)}>Edit</Button></td>
        </tr>)}</tbody>
      </table></div>
      {editedStaff && <div className="mt-4 rounded-lg border p-3">
        <h3 className="mb-3 font-medium">Edit {editedStaff.name}</h3>
        <StaffEdit key={editedStaff.id} api={api} staff={editedStaff} roles={data.roles} />
      </div>}
    </Panel>
    <Panel title="Permission roles">
      <div className="mb-4"><Button type="button" variant="outline" onClick={() => setCreating(creating === "role" ? null : "role")}>
        {creating === "role" ? "Close form" : "New role"}
      </Button></div>
      {creating === "role" && <div className="mb-4"><RoleForm api={api} options={data.permissions} /></div>}
      <ul className="grid gap-2">{data.roles.map((role) => <li key={role.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
        <div><h3 className="font-medium">{role.name}</h3><p className="text-sm text-muted-foreground">{role.permissions.join(", ") || "No permissions"}</p></div>
        <Button type="button" size="sm" variant="outline" onClick={() => setActiveRole(activeRole === role.id ? null : role.id)}>Edit</Button>
      </li>)}</ul>
      {editedRole && <div className="mt-4 rounded-lg border p-3">
        <h3 className="mb-3 font-medium">Edit {editedRole.name}</h3>
        <RoleForm key={editedRole.id} api={api} options={data.permissions} role={editedRole} />
      </div>}
    </Panel>
  </div>;
}
