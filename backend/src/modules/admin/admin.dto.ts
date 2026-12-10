import { Transform, Type } from 'class-transformer';
import { SupportTopic } from '@prisma/client';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { permissions } from './admin-access';

import { canonicalPhonePattern, normalizePhoneNumber } from '../auth/application/phone-number';

const WhenDefined = () => ValidateIf((_object, value) => value !== undefined);
const accountStates = ['active', 'disabled', 'deleted'] as const;
export class StaffLoginDto {
  @IsEmail() @Length(3, 254) email: string;
  @IsString() @Length(1, 128) password: string;
}
export class RoleDto {
  @IsString() @Length(1, 80) @Matches(/\S/) name: string;
  @IsArray()
  @ArrayUnique()
  @IsIn(permissions, { each: true })
  permissions: string[];
}
export class CreateStaffDto extends StaffLoginDto {
  @Length(12, 128) declare password: string;
  @IsString() @Length(1, 120) @Matches(/\S/) name: string;
  @IsInt() @Min(1) roleId: number;
}
export class EditStaffDto {
  @WhenDefined() @IsInt() @Min(1) roleId?: number;
  @WhenDefined() @IsBoolean() disabled?: boolean;
  @WhenDefined() @IsString() @Length(12, 128) password?: string;
}
export class PageDto {
  @WhenDefined()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page?: number;
  @WhenDefined() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
  @WhenDefined() @IsString() @Length(0, 254) search?: string;
}
export class UserListDto extends PageDto {
  @WhenDefined() @IsIn(accountStates) status?: (typeof accountStates)[number];
  @WhenDefined() @Type(() => Number) @IsInt() @Min(0) planId?: number;
  @WhenDefined() @IsDateString() since?: string;
  @WhenDefined() @IsDateString() until?: string;
  @WhenDefined()
  @IsIn([
    'id',
    'email',
    'username',
    'createdAt',
    'status',
    'firstname',
    'phoneNumber',
  ])
  sort?:
    | 'id'
    | 'email'
    | 'username'
    | 'createdAt'
    | 'status'
    | 'firstname'
    | 'phoneNumber';
  @WhenDefined() @IsIn(['asc', 'desc']) direction?: 'asc' | 'desc';
}
export class EditUserDto {
  @IsOptional() @IsEmail() @Length(3, 254) email?: string | null;
  @IsOptional()
  @Transform(({ value }) => normalizePhoneNumber(value))
  @Matches(canonicalPhonePattern)
  phoneNumber?: string | null;
  @IsOptional() @Matches(/^[a-zA-Z0-9_]{3,32}$/) username?: string | null;
  @IsOptional() @IsString() @Length(0, 80) firstname?: string | null;
  @IsOptional() @IsString() @Length(0, 80) lastname?: string | null;
  @WhenDefined() @IsIn(['active', 'disabled']) status?: 'active' | 'disabled';
}
export class CreateUserDto extends EditUserDto {
  @IsString() @Length(8, 128) password: string;
}
export class LimitsDto {
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) storageBytes: number;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) contactLimit: number | null;
}
export class PlanDto extends LimitsDto {
  @IsString() @Length(1, 80) @Matches(/\S/) name: string;
  @IsIn([1, 3, 6, 12]) months: number;
  @IsBoolean() enabled: boolean;
}
export class StorageOverrideDto {
  @ValidateIf((_object, value) => value !== null)
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  storageBytes: number | null;
}
export class SubscriptionChangeDto {
  @IsIn(['assign', 'renew', 'change', 'cancel']) action:
    | 'assign'
    | 'renew'
    | 'change'
    | 'cancel';
  @WhenDefined() @IsInt() @Min(1) planId?: number;
}
export class LogListDto extends PageDto {
  @WhenDefined() @IsIn(['info', 'warn', 'error']) level?: string;
  @WhenDefined() @IsString() @Length(1, 80) source?: string;
}
export const ticketStatuses = ['open', 'review', 'closed'] as const;
export type TicketStatus = (typeof ticketStatuses)[number];
export class TicketListDto extends PageDto {
  @WhenDefined() @IsIn([...ticketStatuses, 'resolved']) status?: TicketStatus | 'resolved';
}
export class TicketDto {
  @WhenDefined() @IsEnum(SupportTopic) topic?: SupportTopic;
  @ValidateIf((ticket: TicketDto, subject) => ticket.topic === undefined || subject !== undefined)
  @IsString() @Length(1, 160) @Matches(/\S/) subject?: string;
  @IsString() @Length(1, 4000) @Matches(/\S/) description: string;
}
export class TicketMessageDto {
  @WhenDefined() @IsString() @MaxLength(4000) description?: string;
}
export class StaffTicketMessageDto {
  @IsString() @Length(1, 4000) @Matches(/\S/) description: string;
}
export class TicketStatusDto {
  @WhenDefined() @IsIn(ticketStatuses) status?: TicketStatus;
  @ValidateIf((ticket: TicketStatusDto, resolved) => ticket.status === undefined || resolved !== undefined)
  @IsBoolean() resolved?: boolean;
}
