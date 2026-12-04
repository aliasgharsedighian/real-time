import {
  array,
  boolean,
  integer,
  object,
  text,
  uuid,
} from '../../documentation/schemas';
import { SupportTopic } from '@prisma/client';
import { ticketStatuses } from './admin.dto';

const date = { type: 'string', format: 'date-time' } as const;
const nullableDate = { ...date, nullable: true };
const nullableText = { ...text, nullable: true };
const nullableInteger = { ...integer, nullable: true };
const json = { type: 'object', additionalProperties: true } as const;
const idFields = { id: integer };
export const adminId = object(idFields);
export const adminList = (item: ReturnType<typeof object>) =>
  object({ data: array(item), total: integer });
const role = object({ ...idFields, name: text, permissions: array(text) });
const staff = object({
  ...idFields,
  email: text,
  name: text,
  roleId: nullableInteger,
  isSuperAdmin: boolean,
  disabledAt: nullableDate,
  createdAt: date,
});
export const adminStaffIndex = object({
  staff: array(staff),
  roles: array(role),
  permissions: array(text),
});
export const adminIdentity = object({
  ...idFields,
  name: text,
  isSuperAdmin: boolean,
  permissions: array(text),
});
export const adminSession = object({
  token: text,
  expiresAt: date,
  staff: adminIdentity,
});
const plan = { ...idFields, name: text };
export const adminPlanFilters = array(object(plan));
const user = {
  ...idFields,
  username: nullableText,
  email: nullableText,
  phoneNumber: nullableText,
  createdAt: date,
  disabledAt: nullableDate,
  deletedAt: nullableDate,
  profile: {
    ...object({ firstname: nullableText, lastname: nullableText }),
    nullable: true,
  },
  status: { type: 'string', enum: ['active', 'disabled', 'deleted'] },
  plan: { ...object(plan), nullable: true },
};
export const adminUsers = adminList(object(user));
export const adminUser = object({
  ...user,
  usage: object({
    fileCount: integer,
    usedBytes: text,
    storageBytes: text,
    remainingBytes: text,
    storageOverrideBytes: nullableText,
    contacts: integer,
    contactLimit: nullableInteger,
  }),
});
const limits = { storageBytes: text, contactLimit: nullableInteger };
export const adminPlans = object({
  plans: array(
    object({ ...plan, ...limits, months: integer, enabled: boolean }),
  ),
  free: object({ ...idFields, ...limits }),
});
export const adminHistory = array(
  object({
    ...idFields,
    planId: integer,
    startsAt: date,
    endsAt: date,
    cancelledAt: nullableDate,
    replacedAt: nullableDate,
    plan: object(plan),
    status: {
      type: 'string',
      enum: ['active', 'expired', 'cancelled', 'replaced'],
    },
  }),
);
export const adminDashboard = object({
  registered: integer,
  enabled: integer,
  online: integer,
  sampledAt: date,
  periods: array(
    object({ days: integer, active: integer, registered: integer }),
  ),
});
export const adminSystem = object({
  status: text,
  services: object({
    api: boolean,
    database: boolean,
    storage: boolean,
    realtime: boolean,
  }),
  cpuPercent: nullableInteger,
  ramBytes: integer,
  ramUsedBytes: integer,
  processRssBytes: integer,
  disk: {
    ...object({ totalBytes: text, usedBytes: text, availableBytes: text }),
    nullable: true,
  },
  uptimeSeconds: integer,
  sampledAt: date,
});
export const adminLogs = adminList(
  object({
    id: uuid,
    occurredAt: date,
    level: text,
    event: text,
    source: text,
    details: json,
  }),
);
export const adminAudit = adminList(
  object({
    ...idFields,
    staffId: integer,
    action: text,
    target: text,
    detail: json,
    createdAt: date,
  }),
);
export const supportTopic = { type: 'string', enum: Object.values(SupportTopic) } as const;
const ticketFields = {
  ...idFields,
  userId: integer,
  subject: text,
  topic: { ...supportTopic, nullable: true },
  description: text,
  resolvedAt: nullableDate,
  createdAt: date,
  status: { type: 'string', enum: Array.from(ticketStatuses) },
} as const;
export const adminTickets = adminList(object(ticketFields));
export const ticketDetail = object({
  ...ticketFields,
  messages: array(object({
    id: nullableInteger, description: text, fromStaff: boolean, createdAt: date,
    image: { ...object({ width: integer, height: integer }), nullable: true },
  })),
});
export const ticketImageField = { type: 'string', format: 'binary', description: 'Optional JPEG, PNG or WebP, up to 5 MiB' } as const;
