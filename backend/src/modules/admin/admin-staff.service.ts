import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as argon from 'argon2';
import { PrismaService } from '../../libs/db/prisma/prisma.service';
import { audit, recordError } from './admin-write';
import type { CreateStaffDto, EditStaffDto, RoleDto } from './admin.dto';
import { permissions } from './admin-access';

const staffFields = {
  id: true,
  email: true,
  name: true,
  roleId: true,
  isSuperAdmin: true,
  disabledAt: true,
  createdAt: true,
} as const;

@Injectable()
export class AdminStaffService {
  constructor(private readonly db: PrismaService) {}

  async list() {
    const [staff, roles] = await Promise.all([
      this.db.adminStaff.findMany({
        orderBy: { id: 'asc' },
        select: staffFields,
      }),
      this.db.adminRole.findMany({ orderBy: { name: 'asc' } }),
    ]);
    return { staff, roles, permissions };
  }

  async saveRole(dto: RoleDto, actor: number, id?: number) {
    return this.db
      .$transaction(async (tx) => {
        const assigned = new Set(dto.permissions);
        for (const resource of ['users', 'subscriptions', 'tickets'] as const)
          if (assigned.has(`${resource}.write`))
            assigned.add(`${resource}.read`);
        const data = { name: dto.name.trim(), permissions: [...assigned] };
        const old =
          id === undefined
            ? null
            : await tx.adminRole.findUnique({ where: { id } });
        const role =
          id === undefined
            ? await tx.adminRole.create({ data })
            : await tx.adminRole.update({ where: { id }, data });
        await audit(
          tx,
          actor,
          old ? 'role.updated' : 'role.created',
          String(role.id),
          {
            before: old?.permissions ?? [],
            after: role.permissions,
          },
        );
        return { id: role.id };
      })
      .catch(recordError);
  }

  async create(dto: CreateStaffDto, actor: number) {
    const passwordHash = await argon.hash(dto.password);
    return this.db
      .$transaction(async (tx) => {
        const staff = await tx.adminStaff.create({
          data: {
            email: dto.email.toLowerCase(),
            name: dto.name.trim(),
            passwordHash,
            roleId: dto.roleId,
          },
          select: { id: true },
        });
        await audit(tx, actor, 'staff.created', String(staff.id), {
          roleId: dto.roleId,
        });
        return staff;
      })
      .catch(recordError);
  }

  async edit(id: number, dto: EditStaffDto, actor: number) {
    const passwordHash =
      dto.password === undefined ? undefined : await argon.hash(dto.password);
    await this.db
      .$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "AdminStaff" WHERE id = ${id} FOR UPDATE`;
        const old = await tx.adminStaff.findUnique({
          where: { id },
          select: staffFields,
        });
        if (!old) throw new NotFoundException('Staff account unavailable');
        if (
          old.isSuperAdmin &&
          (dto.roleId !== undefined || dto.disabled !== undefined)
        )
          throw new ForbiddenException(
            'The Super Admin must remain enabled and cannot change role',
          );
        const disabledAt =
          dto.disabled === undefined
            ? undefined
            : dto.disabled
              ? (old.disabledAt ?? new Date())
              : null;
        await tx.adminStaff.update({
          where: { id },
          data: { disabledAt, roleId: dto.roleId, passwordHash },
        });
        if (dto.disabled || passwordHash)
          await tx.adminSession.deleteMany({ where: { staffId: id } });
        await audit(tx, actor, 'staff.updated', String(id), {
          previousRoleId: old.roleId,
          roleId: dto.roleId ?? old.roleId,
          disabled: dto.disabled ?? Boolean(old.disabledAt),
        });
      })
      .catch(recordError);
  }
}
