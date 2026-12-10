import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  ForbiddenException,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiProduces, ApiQuery, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { Throttle } from '@nestjs/throttler';
import { DocumentBearerAuth, DocumentEndpoint } from '../../documentation/http';
import { array, integer, object, text, uuid } from '../../documentation/schemas';
import { PrismaService } from '../../libs/db/prisma/prisma.service';
import { GetUser } from '../../libs/decorators';
import { JwtGuard } from '../../libs/guard';
import { OtpService } from '../auth/application/otp.service';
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
  TicketMessageDto,
  StaffTicketMessageDto,
  TicketStatusDto,
  UserListDto,
} from './admin.dto';
import { AdminOperations } from './admin-operations.service';
import { AdminStaffService } from './admin-staff.service';
import { AdminSubscriptions } from './admin-subscriptions.service';
import { AdminUsers } from './admin-users.service';
import * as schema from './admin.schemas';
import { SupportTicketsService } from './support-tickets.service';

const privateResponse = { noStore: true };
const timestamp = { type: 'string', format: 'date-time' } as const;
const ticketUpload = FileInterceptor('file', {
  storage: memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 3, fieldSize: 16 * 1024, parts: 5 },
});
function ticketImage(content: Buffer) {
  return new StreamableFile(content, { type: 'image/webp', disposition: 'inline' });
}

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
    private readonly support: SupportTicketsService,
    private readonly otp: OtpService,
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

  @Get('otp')
  @ApiQuery({ name: 'page', required: false, schema: { type: 'integer', minimum: 1, maximum: 100000 } })
  @StaffOnly('otp.read')
  @DocumentEndpoint('List pending phone sign-in codes', 200, object({
    data: array(object({
      id: uuid, phoneNumber: text, createdAt: timestamp, lastRequestedAt: timestamp, expiresAt: timestamp,
    })),
    total: integer,
  }), [400, 403], privateResponse)
  otpQueue(@Query('page', new ParseIntPipe({ optional: true })) page?: number) {
    if (page !== undefined && (page < 1 || page > 100_000)) throw new BadRequestException('Invalid page.');
    return this.otp.queue(page);
  }

  @Post('otp/:id/reveal')
  @HttpCode(200)
  @StaffOnly('otp.read')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @DocumentEndpoint('Reveal and audit a pending phone sign-in code', 200,
    object({ code: text, expiresAt: timestamp }), [400, 403, 404, 503], privateResponse)
  revealOtp(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string, @Staff() actor: StaffIdentity) {
    return this.otp.reveal(id, actor.id, actor.isSuperAdmin);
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
    if (dto.phoneNumber != null && !actor.isSuperAdmin) throw new ForbiddenException();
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
    if (dto.phoneNumber !== undefined && !actor.isSuperAdmin) throw new ForbiddenException();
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
  tickets(@Query() query: TicketListDto, @Staff() actor: StaffIdentity) {
    return this.support.list(query, { staffId: actor.id });
  }

  @Get('tickets/:id')
  @StaffOnly('tickets.read')
  @DocumentEndpoint('Read a support ticket and its conversation', 200, schema.ticketDetail, [403, 404], privateResponse)
  ticket(@Param('id', ParseIntPipe) id: number, @Staff() actor: StaffIdentity) {
    return this.support.detail(id, { staffId: actor.id });
  }

  @Post('tickets/:id/messages')
  @StaffOnly('tickets.write')
  @DocumentEndpoint('Reply to an open or in-review support ticket as staff', 201, schema.adminId, [400, 403, 404, 409], privateResponse)
  replyToTicket(@Param('id', ParseIntPipe) id: number, @Body() dto: StaffTicketMessageDto, @Staff() actor: StaffIdentity) {
    return this.support.addMessage(id, { staffId: actor.id }, dto.description);
  }

  @Get('tickets/:id/messages/:messageId/image')
  @StaffOnly('tickets.read')
  @ApiProduces('image/webp')
  @DocumentEndpoint('Read a private ticket image as staff', 200, { type: 'string', format: 'binary' }, [403, 404], privateResponse)
  async ticketImage(@Param('id', ParseIntPipe) id: number, @Param('messageId', ParseIntPipe) messageId: number, @Staff() actor: StaffIdentity) {
    return ticketImage(await this.support.image(id, messageId, { staffId: actor.id }));
  }

  @Patch('tickets/:id')
  @HttpCode(204)
  @StaffOnly('tickets.write')
  @DocumentEndpoint(
    'Set a support ticket to open, in review or closed',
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
    return this.support.updateStatus(id, dto.status ?? (dto.resolved ? 'closed' : 'open'), actor.id);
  }
}

@ApiTags('Support')
@UseGuards(JwtGuard)
@DocumentBearerAuth()
@Controller('api/v1/support')
export class SupportTicketController {
  constructor(private readonly support: SupportTicketsService) {}

  @Get('tickets')
  @DocumentEndpoint('List support tickets owned by the signed-in user', 200, schema.adminTickets, [400], privateResponse)
  tickets(@Query() query: TicketListDto, @GetUser() user: { id: number }) {
    return this.support.list(query, { userId: user.id });
  }

  @Get('tickets/:id')
  @DocumentEndpoint('Read an owned support ticket and its conversation', 200, schema.ticketDetail, [404], privateResponse)
  ticket(@Param('id', ParseIntPipe) id: number, @GetUser() user: { id: number }) {
    return this.support.detail(id, { userId: user.id });
  }

  @Post('tickets')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseInterceptors(ticketUpload)
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({ schema: { oneOf: [
    object({ topic: schema.supportTopic, description: text, file: schema.ticketImageField }, ['file']),
    object({ subject: text, description: text }),
  ] } })
  @DocumentEndpoint(
    'Submit a support ticket with a topic, description and optional image',
    201,
    schema.adminId,
    [400, 413],
    privateResponse,
  )
  createTicket(@Body() dto: TicketDto, @UploadedFile() file: Express.Multer.File | undefined, @GetUser() user: { id: number }) {
    return this.support.create(user.id, dto, file);
  }

  @Post('tickets/:id/messages')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseInterceptors(ticketUpload)
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiBody({ schema: {
    ...object({ description: text, file: schema.ticketImageField }, ['description', 'file']),
    anyOf: [{ required: ['description'] }, { required: ['file'] }],
  } })
  @DocumentEndpoint('Add text, an image, or both to an owned open or in-review ticket', 201, schema.adminId, [400, 404, 409, 413], privateResponse)
  reply(@Param('id', ParseIntPipe) id: number, @Body() dto: TicketMessageDto, @UploadedFile() file: Express.Multer.File | undefined, @GetUser() user: { id: number }) {
    return this.support.addMessage(id, { userId: user.id }, dto.description, file);
  }

  @Get('tickets/:id/messages/:messageId/image')
  @ApiProduces('image/webp')
  @DocumentEndpoint('Read an image attached to an owned support ticket', 200, { type: 'string', format: 'binary' }, [404], privateResponse)
  async image(@Param('id', ParseIntPipe) id: number, @Param('messageId', ParseIntPipe) messageId: number, @GetUser() user: { id: number }) {
    return ticketImage(await this.support.image(id, messageId, { userId: user.id }));
  }
}
