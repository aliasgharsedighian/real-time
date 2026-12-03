import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { DocumentBearerAuth, DocumentEndpoint } from '../../documentation/http';
import { PrismaService } from '../../libs/db/prisma/prisma.service';
import { GetUser } from '../../libs/decorators';
import { JwtGuard } from '../../libs/guard';
import { DeleteAccountService } from '../user/commands/delete-account';
import {
  AdminAccess,
  Staff,
  StaffOnly,
  StaffTokenHash,
  type StaffIdentity,
} from './admin-access';
import {
  CreateStaffDto,
  CreateUserDto,
  EditStaffDto,
  EditUserDto,
  LimitsDto,
  LogListDto,
  PageDto,
  PlanDto,
  RoleDto,
  StaffLoginDto,
  StorageOverrideDto,
  SubscriptionChangeDto,
  TicketDto,
  TicketListDto,
  TicketStatusDto,
  UserListDto,
} from './admin.dto';
import { AdminOperations } from './admin-operations.service';
import { AdminStaffService } from './admin-staff.service';
import { AdminSubscriptions } from './admin-subscriptions.service';
import { AdminUsers } from './admin-users.service';
import * as schema from './admin.schemas';

const privateResponse = { noStore: true };

@ApiTags('Admin Panel')
@Controller('api/v1/admin')
export class AdminController {
  constructor(
    private readonly access: AdminAccess,
    private readonly db: PrismaService,
    private readonly staff: AdminStaffService,
    private readonly users: AdminUsers,
    private readonly subscriptions: AdminSubscriptions,
    private readonly operations: AdminOperations,
    private readonly deletion: DeleteAccountService,
  ) {}

  @Post('sessions')
  @HttpCode(200)
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @DocumentEndpoint(
    'Sign in with a staff account',
    200,
    schema.adminSession,
    [400, 401],
    privateResponse,
  )
  login(@Body() dto: StaffLoginDto) {
    return this.access.signIn(dto.email, dto.password);
  }

  @Get('me')
  @StaffOnly()
  @DocumentEndpoint(
    'Get staff identity and current permissions',
    200,
    schema.adminIdentity,
    [],
    privateResponse,
  )
  me(@Staff() staff: StaffIdentity) {
    return staff;
  }

  @Delete('sessions/current')
  @HttpCode(204)
  @StaffOnly()
  @DocumentEndpoint(
    'Revoke the current staff session',
    204,
    undefined,
    [],
    privateResponse,
  )
  async logout(@StaffTokenHash() tokenHash: string) {
    await this.db.adminSession.deleteMany({ where: { tokenHash } });
  }

  @Get('staff')
  @StaffOnly('super')
  @DocumentEndpoint(
    'List staff accounts and assignable roles',
    200,
    schema.adminStaffIndex,
    [403],
    privateResponse,
  )
  listStaff() {
    return this.staff.list();
  }

  @Post('staff')
  @StaffOnly('super')
  @DocumentEndpoint(
    'Create a staff account',
    201,
    schema.adminId,
    [400, 403, 404, 409],
    privateResponse,
  )
  createStaff(@Body() dto: CreateStaffDto, @Staff() actor: StaffIdentity) {
    return this.staff.create(dto, actor.id);
  }

  @Patch('staff/:id')
  @HttpCode(204)
  @StaffOnly('super')
  @DocumentEndpoint(
    'Change role, password or account availability',
    204,
    undefined,
    [400, 403, 404],
    privateResponse,
  )
  editStaff(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditStaffDto,
    @Staff() actor: StaffIdentity,
  ) {
    return this.staff.edit(id, dto, actor.id);
  }

  @Post('roles')
  @StaffOnly('super')
  @DocumentEndpoint(
    'Create a permission role',
    201,
    schema.adminId,
    [400, 403, 409],
    privateResponse,
  )
  createRole(@Body() dto: RoleDto, @Staff() actor: StaffIdentity) {
    return this.staff.saveRole(dto, actor.id);
  }

  @Put('roles/:id')
  @StaffOnly('super')
  @DocumentEndpoint(
    'Replace the role name and permissions',
    200,
    schema.adminId,
    [400, 403, 404, 409],
    privateResponse,
  )
  editRole(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: RoleDto,
    @Staff() actor: StaffIdentity,
  ) {
    return this.staff.saveRole(dto, actor.id, id);
  }

  @Get('dashboard')
  @StaffOnly('dashboard.read')
  @DocumentEndpoint(
    'Get aggregate platform activity and online counts',
    200,
    schema.adminDashboard,
    [403],
    privateResponse,
  )
  dashboard() {
    return this.operations.dashboard();
  }

  @Get('system')
  @StaffOnly('system.read')
  @DocumentEndpoint(
    'Sample host CPU, RAM, upload filesystem and service status',
    200,
    schema.adminSystem,
    [403],
    privateResponse,
  )
  system() {
    return this.operations.system();
  }

  @Get('users')
  @StaffOnly('users.read')
  @DocumentEndpoint(
    'List and filter app accounts without chat records',
    200,
    schema.adminUsers,
    [400, 403],
    privateResponse,
  )
  listUsers(@Query() query: UserListDto) {
    return this.users.list(query);
  }

  @Get('users/filters')
  @StaffOnly('users.read')
  @DocumentEndpoint(
    'List plan names and identifiers for the account filter',
    200,
    schema.adminPlanFilters,
    [403],
    privateResponse,
  )
  userFilters() {
    return this.db.subscriptionPlan.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    });
  }

  @Get('users/:id')
  @StaffOnly('users.read')
  @DocumentEndpoint(
    'Get account details and aggregate quota usage',
    200,
    schema.adminUser,
    [400, 403, 404],
    privateResponse,
  )
  user(@Param('id', ParseIntPipe) id: number) {
    return this.users.detail(id);
  }

  @Post('users')
  @StaffOnly('users.write')
  @DocumentEndpoint(
    'Create an application account',
    201,
    schema.adminId,
    [400, 403, 409],
    privateResponse,
  )
  createUser(@Body() dto: CreateUserDto, @Staff() actor: StaffIdentity) {
    return this.users.create(dto, actor.id);
  }

  @Patch('users/:id')
  @HttpCode(204)
  @StaffOnly('users.write')
  @DocumentEndpoint(
    'Edit, disable or reactivate an application account',
    204,
    undefined,
    [400, 403, 404, 409],
    privateResponse,
  )
  editUser(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: EditUserDto,
    @Staff() actor: StaffIdentity,
  ) {
    return this.users.edit(id, dto, actor.id);
  }

  @Delete('users/:id')
  @HttpCode(204)
  @StaffOnly('users.write')
  @DocumentEndpoint(
    'Anonymize an app account and preserve shared conversation history',
    204,
    undefined,
    [400, 403],
    privateResponse,
  )
  deleteUser(
    @Param('id', ParseIntPipe) id: number,
    @Staff() actor: StaffIdentity,
  ) {
    return this.deletion.execute(id, actor.id);
  }

  @Put('users/:id/storage')
  @HttpCode(204)
  @StaffOnly('users.write')
  @DocumentEndpoint(
    'Set or clear the individual storage override',
    204,
    undefined,
    [400, 403, 404],
    privateResponse,
  )
  setStorage(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: StorageOverrideDto,
    @Staff() actor: StaffIdentity,
  ) {
    return this.users.storage(id, dto.storageBytes, actor.id);
  }

  @Get('plans')
  @StaffOnly('subscriptions.read')
  @DocumentEndpoint(
    'List subscription plans and free defaults',
    200,
    schema.adminPlans,
    [403],
    privateResponse,
  )
  plans() {
    return this.subscriptions.plans();
  }

  @Post('plans')
  @StaffOnly('subscriptions.write')
  @DocumentEndpoint(
    'Create a subscription plan',
    201,
    schema.adminId,
    [400, 403, 409],
    privateResponse,
  )
  addPlan(@Body() dto: PlanDto, @Staff() actor: StaffIdentity) {
    return this.subscriptions.savePlan(dto, actor.id);
  }

  @Put('plans/:id')
  @StaffOnly('subscriptions.write')
  @DocumentEndpoint(
    'Update subscription plan duration and limits',
    200,
    schema.adminId,
    [400, 403, 404, 409],
    privateResponse,
  )
  editPlan(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PlanDto,
    @Staff() actor: StaffIdentity,
  ) {
    return this.subscriptions.savePlan(dto, actor.id, id);
  }

  @Put('free-limits')
  @HttpCode(204)
  @StaffOnly('subscriptions.write')
  @DocumentEndpoint(
    'Set storage and direct contact limits for Free',
    204,
    undefined,
    [400, 403],
    privateResponse,
  )
  free(@Body() dto: LimitsDto, @Staff() actor: StaffIdentity) {
    return this.subscriptions.saveFree(dto, actor.id);
  }

  @Get('users/:id/subscriptions')
  @StaffOnly('subscriptions.read')
  @DocumentEndpoint(
    'List subscription history for an app account',
    200,
    schema.adminHistory,
    [400, 403, 404],
    privateResponse,
  )
  history(@Param('id', ParseIntPipe) id: number) {
    return this.subscriptions.history(id);
  }

  @Post('users/:id/subscriptions')
  @HttpCode(200)
  @StaffOnly('subscriptions.write')
  @DocumentEndpoint(
    'Assign, renew, change or cancel an app subscription',
    200,
    schema.adminId,
    [400, 403, 404, 409],
    privateResponse,
  )
  change(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SubscriptionChangeDto,
    @Staff() actor: StaffIdentity,
  ) {
    return this.subscriptions.change(id, dto, actor.id);
  }

  @Get('logs')
  @StaffOnly('logs.read')
  @DocumentEndpoint(
    'Search redacted operational events',
    200,
    schema.adminLogs,
    [400, 403],
    privateResponse,
  )
  logs(@Query() query: LogListDto) {
    return this.operations.logs(query);
  }

  @Get('audit')
  @StaffOnly('super')
  @DocumentEndpoint(
    'Search administrator audit entries',
    200,
    schema.adminAudit,
    [400, 403],
    privateResponse,
  )
  audit(@Query() query: PageDto) {
    return this.operations.auditEntries(query);
  }

  @Get('tickets')
  @StaffOnly('tickets.read')
  @DocumentEndpoint(
    'List submitted support tickets',
    200,
    schema.adminTickets,
    [400, 403],
    privateResponse,
  )
  tickets(@Query() query: TicketListDto) {
    return this.operations.tickets(query);
  }

  @Patch('tickets/:id')
  @HttpCode(204)
  @StaffOnly('tickets.write')
  @DocumentEndpoint(
    'Resolve or reopen a support ticket',
    204,
    undefined,
    [400, 403, 404],
    privateResponse,
  )
  updateTicket(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: TicketStatusDto,
    @Staff() actor: StaffIdentity,
  ) {
    return this.operations.updateTicket(id, dto.resolved, actor.id);
  }
}

@ApiTags('Support')
@Controller('api/v1/support')
export class SupportTicketController {
  constructor(private readonly operations: AdminOperations) {}

  @Post('tickets')
  @UseGuards(JwtGuard)
  @DocumentBearerAuth()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @DocumentEndpoint(
    'Submit a support ticket from an application account',
    201,
    schema.adminId,
    [400],
    privateResponse,
  )
  createTicket(@Body() dto: TicketDto, @GetUser() user: { id: number }) {
    return this.operations.createTicket(user.id, dto);
  }
}
