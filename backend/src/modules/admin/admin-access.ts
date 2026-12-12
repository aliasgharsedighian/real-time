import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as argon from 'argon2';
import { createHash, randomBytes } from 'node:crypto';
import type { Request } from 'express';
import { PrismaService } from '../../libs/db/prisma/prisma.service';
import { DocumentBearerAuth } from '../../documentation/http';

export const permissions = [
  'dashboard.read',
  'system.read',
  'users.read',
  'users.write',
  'subscriptions.read',
  'subscriptions.write',
  'logs.read',
  'tickets.read',
  'tickets.write',
  'otp.read',
  'animations.manage',
] as const;
export type AdminPermission = (typeof permissions)[number];
export type StaffIdentity = {
  id: number;
  name: string;
  isSuperAdmin: boolean;
  permissions: string[];
};
type AdminRequest = Request & { staff: StaffIdentity; adminTokenHash: string };
const requiredPermission = Symbol('adminPermission');
const hash = (token: string) =>
  createHash('sha256').update(token).digest('hex');

function identity(staff: {
  id: number;
  name: string;
  isSuperAdmin: boolean;
  role: { permissions: string[] } | null;
}): StaffIdentity {
  return {
    id: staff.id,
    name: staff.name,
    isSuperAdmin: staff.isSuperAdmin,
    permissions: staff.isSuperAdmin
      ? [...permissions]
      : (staff.role?.permissions ?? []),
  };
}

@Injectable()
export class AdminAccess implements CanActivate {
  private dummyHash?: Promise<string>;
  constructor(
    private readonly db: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async signIn(email: string, password: string) {
    const staff = await this.db.adminStaff.findUnique({
      where: { email: email.toLowerCase(), disabledAt: null },
      include: { role: true },
    });
    const candidate =
      staff?.passwordHash ??
      (await (this.dummyHash ??= argon.hash(randomBytes(32))));
    if (!(await argon.verify(candidate, password)) || !staff)
      throw new UnauthorizedException('Invalid staff credentials');
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000);
    const current = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "AdminStaff" WHERE id = ${staff.id} FOR UPDATE`;
      const current = await tx.adminStaff.findUnique({
        where: { id: staff.id, disabledAt: null, passwordHash: candidate },
        include: { role: true },
      });
      if (!current)
        throw new UnauthorizedException('Invalid staff credentials');
      await tx.adminSession.deleteMany({
        where: { staffId: staff.id, expiresAt: { lte: new Date() } },
      });
      await tx.adminSession.create({
        data: { tokenHash: hash(token), staffId: staff.id, expiresAt },
      });
      return current;
    });
    return { token, expiresAt, staff: identity(current) };
  }

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AdminRequest>();
    const token = /^Bearer ([\w-]{43})$/.exec(
      request.headers.authorization ?? '',
    )?.[1];
    if (!token) throw new UnauthorizedException();
    const tokenHash = hash(token);
    const session = await this.db.adminSession.findUnique({
      where: {
        tokenHash,
        expiresAt: { gt: new Date() },
        staff: { disabledAt: null },
      },
      include: { staff: { include: { role: true } } },
    });
    if (!session) throw new UnauthorizedException();
    const staff = identity(session.staff);
    const permission = this.reflector.get<
      AdminPermission | 'super' | undefined
    >(requiredPermission, context.getHandler());
    if (
      permission &&
      !staff.isSuperAdmin &&
      (permission === 'super' || !staff.permissions.includes(permission))
    )
      throw new ForbiddenException();
    request.staff = staff;
    request.adminTokenHash = tokenHash;
    return true;
  }
}

export function StaffOnly(permission?: AdminPermission | 'super') {
  return applyDecorators(
    UseGuards(AdminAccess),
    DocumentBearerAuth('staff'),
    SetMetadata(requiredPermission, permission),
  );
}
export const Staff = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest<AdminRequest>().staff,
);
export const StaffTokenHash = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest<AdminRequest>().adminTokenHash,
);
