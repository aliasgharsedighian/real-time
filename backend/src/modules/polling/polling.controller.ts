import { ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import { DocumentBearerAuth, DocumentEndpoint } from '../../documentation/http';
import {
  array,
  boolean,
  envelope,
  integer,
  nullData,
  object,
  ref,
} from '../../documentation/schemas';
import { SharedContentDto } from './shared-content.dto';
import { MessageActionsService } from './message-actions.service';
import { UserBlocksService } from './user-blocks.service';
import {
  ChannelViewSyncDto,
  SyncMessagesDto,
  SetReactionDto,
  ReadReactionsDto,
  MessageReadersParamsDto,
  DeleteChatDto,
  DeleteMessagesDto,
  ForwardMessagesDto,
  EditMessageDto,
  MuteChatDto,
  PinChatDto,
} from './message-actions.dto';
import {
  Body,
  Patch,
  Put,
  Delete,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { routesV1 } from 'src/config/app.routes';
import { GroupsService } from './groups.service';
import { GetMessagesService } from './polling.service';
import { JwtGuard } from 'src/libs/guard';
import { GetUser } from 'src/libs/decorators';
import { User } from '@prisma/client';
import { MessageSearchService } from './message-search.service';
import {
  MessageDaysDto,
  MessageWindowDto,
  SearchMessagesDto,
} from './message-search.dto';
import { SidebarSearchService } from './sidebar-search.service';
import { Throttle } from '@nestjs/throttler';
import {
  CreateChatRequestDto,
  ChannelInviteParamsDto,
  ChannelSettingsDto,
  UpdateGroupRequestDto,
  AddGroupMembersRequestDto,
  GroupMemberParamsDto,
  GetChatByIdParamsDto,
  PaginatedQueryRequestDto,
  SendMessageRequestDto,
} from './polling.request.dto';

@ApiTags('Chats and messages')
@DocumentBearerAuth()
@Controller(routesV1.version)
@UseGuards(JwtGuard)
export class PollingController {
  constructor(
    private messageService: GetMessagesService,
    private groups: GroupsService,
    private search: MessageSearchService,
    private actions: MessageActionsService,
    private blocks: UserBlocksService,
    private sidebarSearch: SidebarSearchService,
  ) {}

  @Get('realtime/search')
  @Throttle({ default: { limit: 90, ttl: 60_000 } })
  @ApiQuery({
    name: 'q',
    schema: { type: 'string', minLength: 3, maxLength: 100, example: 'karish nemishe kard' },
    description: 'At least three consecutive letters or digits are required.',
  })
  @ApiQuery({
    name: 'beforeId',
    required: false,
    schema: { ...integer, minimum: 1, maximum: 2147483647 },
    description: 'Use nextCursor to load older messages.',
  })
  @DocumentEndpoint(
    'Search your conversations, other people and visible messages across your chats',
    200,
    envelope(ref('SidebarSearch'), 200),
    [400, 503],
    { noStore: true },
  )
  searchSidebar(@GetUser() user: User, @Query() query: SearchMessagesDto) {
    return this.sidebarSearch.search(user.id, query);
  }

  @Get('realtime/blocked-users')
  @DocumentEndpoint('List users blocked by the current account', 200, envelope(array(ref('BlockedUser'))), [], { noStore: true })
  blockedUsers(@GetUser() user: User) {
    return this.blocks.list(user.id);
  }

  @Put('realtime/blocked-users/:id')
  @ApiParam({ name: 'id', schema: { ...integer, minimum: 1, maximum: 2147483647 } })
  @DocumentEndpoint('Block a user. Stops direct messages and reaction changes, clears direct typing, and hides presence for both accounts', 200, envelope(nullData), [400, 404])
  blockUser(@Param() params: GetChatByIdParamsDto, @GetUser() user: User) {
    return this.blocks.set(user.id, params.id, true);
  }

  @Delete('realtime/blocked-users/:id')
  @ApiParam({ name: 'id', schema: { ...integer, minimum: 1, maximum: 2147483647 } })
  @DocumentEndpoint('Remove a user block. Direct interactions resume and presence follows profile preferences once neither account blocks the other', 200, envelope(nullData), [400])
  unblockUser(@Param() params: GetChatByIdParamsDto, @GetUser() user: User) {
    return this.blocks.set(user.id, params.id, false);
  }

  @Post('realtime/chats/:id/channel-views')
  @HttpCode(200)
  @DocumentEndpoint(
    'Refresh channel post view counts and optionally record new observations. Requires membership in the conversation containing the supplied messages',
    200,
    envelope(array(object({ postId: integer, viewCount: integer }))),
    [400, 403],
    { noStore: true },
  )
  syncChannelViews(@Param() params: GetChatByIdParamsDto, @GetUser() user: User, @Body() body: ChannelViewSyncDto) {
    return this.messageService.syncChannelViews(params.id, user.id, body);
  }

  @Get('realtime/chats/:id/pins')
  @DocumentEndpoint(
    'List visible pinned messages',
    200,
    envelope(array(ref('PinnedMessage'))),
    [400, 404],
    { noStore: true },
  )
  pinnedMessages(@Param() params: GetChatByIdParamsDto, @GetUser() user: User) {
    return this.actions.pinnedMessages(params.id, user.id);
  }

  @Put('realtime/chats/:id/messages/:messageId/pin')
  @DocumentEndpoint('Pin a message in a writable conversation', 200, envelope(nullData), [400, 403, 404])
  pinMessage(@Param() params: MessageReadersParamsDto, @GetUser() user: User) {
    return this.actions.setPin(params.id, user.id, params.messageId, true);
  }

  @Delete('realtime/chats/:id/messages/:messageId/pin')
  @DocumentEndpoint('Unpin a message in a writable conversation', 200, envelope(nullData), [400, 403, 404])
  unpinMessage(
    @Param() params: MessageReadersParamsDto,
    @GetUser() user: User,
  ) {
    return this.actions.setPin(params.id, user.id, params.messageId, false);
  }

  @Put('realtime/chats/:id/messages/:messageId/reaction')
  @DocumentEndpoint(
    'Set or remove a reaction on a visible message or photo change. All current channel members can react. A direct block in either direction returns HTTP 403 with the same direction-specific message as direct sends',
    200,
    envelope(ref('ReactionState')),
    [400, 403, 404],
  )
  setReaction(
    @Param() params: MessageReadersParamsDto,
    @GetUser() user: User,
    @Body() body: SetReactionDto,
  ) {
    return this.actions.setReaction(
      params.id,
      user.id,
      params.messageId,
      body.emoji,
    );
  }

  @Put('realtime/chats/:id/messages/:messageId/reactions/read')
  @DocumentEndpoint(
    'Acknowledge reactions from others on your direct or group message at the supplied reaction version',
    200,
    envelope(nullData),
    [400, 404],
  )
  readReactions(
    @Param() params: MessageReadersParamsDto,
    @GetUser() user: User,
    @Body() body: ReadReactionsDto,
  ) {
    return this.actions.readReactions(
      params.id,
      user.id,
      params.messageId,
      body.reactionVersion,
    );
  }

  @Put('realtime/chats/:id/messages/:messageId/mentions/read')
  @DocumentEndpoint(
    'Dismiss the caller’s mention indicator for a visible group message',
    200,
    envelope(nullData),
    [400, 404],
  )
  readMentions(@Param() params: MessageReadersParamsDto, @GetUser() user: User) {
    return this.actions.readMentions(params.id, user.id, params.messageId);
  }

  @Get('realtime/chats/:id/messages/:messageId/readers')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @DocumentEndpoint(
    'List readers of your message in a direct or group conversation. Channel posts return 404',
    200,
    envelope(array(ref('Reader'))),
    [400, 404],
    { noStore: true },
  )
  messageReaders(
    @Param() params: MessageReadersParamsDto,
    @GetUser() user: User,
  ) {
    return this.actions.readers(params.id, user.id, params.messageId);
  }

  @Post('realtime/chats/:id/messages/sync')
  @DocumentEndpoint(
    'Synchronize visible messages by ID (personal response)',
    201,
    envelope(array(ref('Message'))),
    [400, 404],
    { noStore: true },
  )
  syncMessages(
    @Param() params: GetChatByIdParamsDto,
    @GetUser() user: User,
    @Body() body: SyncMessagesDto,
  ) {
    return this.actions.sync(params.id, user.id, body.messageIds);
  }
  @Delete('realtime/chats/:id')
  @DocumentEndpoint(
    'Hide a conversation for yourself or permanently delete it for all participants (group or channel owner only)',
    200,
    envelope(nullData),
    [400, 403, 404],
  )
  deleteChat(
    @Param() params: GetChatByIdParamsDto,
    @GetUser() user: User,
    @Body() body: DeleteChatDto,
  ) {
    return this.actions.deleteChat(params.id, user.id, body.scope);
  }
  @Patch('realtime/chats/:id/mute')
  @DocumentEndpoint(
    'Mute or unmute notifications',
    200,
    envelope(object({ muted: boolean })),
    [400, 404],
  )
  muteChat(
    @Param() params: GetChatByIdParamsDto,
    @GetUser() user: User,
    @Body() body: MuteChatDto,
  ) {
    return this.actions.mute(params.id, user.id, body.muted);
  }
  @Patch('realtime/chats/:id/pin')
  @ApiParam({ name: 'id', schema: { ...integer, minimum: 1, maximum: 2147483647 } })
  @DocumentEndpoint(
    'Pin or unpin a visible conversation in your own chat list',
    200,
    envelope(nullData),
    [400, 404],
    { noStore: true },
  )
  pinChat(
    @Param() params: GetChatByIdParamsDto,
    @GetUser() user: User,
    @Body() body: PinChatDto,
  ) {
    return this.actions.setChatPin(params.id, user.id, body.pinned);
  }
  @Patch('realtime/chats/:id/messages')
  @DocumentEndpoint(
    'Edit your text or attachment message in a writable conversation and update its group mentions',
    200,
    envelope(ref('Message')),
    [400, 403, 404],
  )
  editMessage(
    @Param() params: GetChatByIdParamsDto,
    @GetUser() user: User,
    @Body() body: EditMessageDto,
  ) {
    return this.actions.edit(params.id, user.id, body.messageId, body.content);
  }
  @Delete('realtime/chats/:id/messages')
  @DocumentEndpoint(
    'Hide messages for yourself or permanently delete them for everyone. Only publishers can delete for everyone in a channel. Non-owners of groups and channels can only globally delete their own messages',
    200,
    envelope(nullData),
    [400, 403, 404],
  )
  deleteMessages(
    @Param() params: GetChatByIdParamsDto,
    @GetUser() user: User,
    @Body() body: DeleteMessagesDto,
  ) {
    return this.actions.deleteMessages(params.id, user.id, body.messageIds, body.scope);
  }
  @Post('realtime/chats/:id/forward')
  @DocumentEndpoint(
    'Forward messages or a photo to a writable chat, including Saved Messages. A forwarded channel post shares its source view count. Channel destinations require a publisher role. A direct block returns HTTP 403 with a message describing its direction. Group forwards exclude blocking members. Copied attachments count toward quota',
    201,
    envelope(array(ref('Message'))),
    [400, 403, 404, 413],
  )
  forwardMessages(
    @Param() params: GetChatByIdParamsDto,
    @GetUser() user: User,
    @Body() body: ForwardMessagesDto,
  ) {
    return this.actions.forward(
      params.id,
      user.id,
      body.messageIds,
      body.targetChatId,
      body.photoId,
    );
  }

  @Get('realtime/polling/:id/shared')
  @DocumentEndpoint(
    'List visible shared content and link counts',
    200,
    envelope(ref('SharedContent')),
    [400, 403],
    { noStore: true },
  )
  sharedContent(
    @Param() params: GetChatByIdParamsDto,
    @GetUser() user: User,
    @Query() query: SharedContentDto,
  ) {
    return this.search.shared(params.id, user.id, query);
  }
  @Get('realtime/polling/:id/days')
  @DocumentEndpoint(
    'List dates with visible messages in a time zone',
    200,
    envelope(ref('MessageDays'), 200),
    [400, 403],
    { noStore: true },
  )
  messageDays(
    @Param() params: GetChatByIdParamsDto,
    @GetUser() user: User,
    @Query() query: MessageDaysDto,
  ) {
    return this.search.days(params.id, user.id, query);
  }

  @Get('realtime/polling/:id/search')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @DocumentEndpoint(
    'Search visible message text, song titles and artists',
    200,
    envelope(ref('MessageSearch'), 200),
    [400, 403],
    { noStore: true },
  )
  searchMessages(
    @Param() params: GetChatByIdParamsDto,
    @GetUser() user: User,
    @Query() query: SearchMessagesDto,
  ) {
    return this.search.search(params.id, user.id, query);
  }

  @Get('realtime/polling/:id/window')
  @DocumentEndpoint(
    'Get a window of visible messages before, after, or around one message ID',
    200,
    envelope(ref('MessageWindow'), 200),
    [400, 403, 404],
    { noStore: true },
  )
  messageWindow(
    @Param() params: GetChatByIdParamsDto,
    @GetUser() user: User,
    @Query() query: MessageWindowDto,
  ) {
    return this.search.window(params.id, user.id, query);
  }

  @Get(routesV1.polling.message)
  @DocumentEndpoint(
    'List visible conversations with personal chat pins and unread activity. Channel subscribers get a subscriber count without the member roster',
    200,
    envelope(array(ref('ChatListEntry')), 200),
    [],
    { noStore: true },
  )
  async getMessage(@GetUser() user: User) {
    const result = await this.messageService.getMessage(user.id);
    return result;
  }

  @Get(routesV1.polling.getChatContentById)
  @DocumentEndpoint(
    'Get visible chat history (default page 1, limit 500). Channel subscribers get the subscriber count and only their own membership',
    200,
    envelope(ref('ChatHistory'), 200),
    [400, 403],
    { noStore: true },
  )
  async getMessageById(
    @Param() params: GetChatByIdParamsDto,
    @GetUser() user: User,
    @Query() queryParams: PaginatedQueryRequestDto,
  ) {
    const result = await this.messageService.getChatContentsById(
      user.id,
      params.id,
      queryParams,
    );
    return result;
  }

  @Get(routesV1.polling.getChatIdUnreadMessage)
  @DocumentEndpoint(
    'List visible unread messages',
    200,
    envelope(array(ref('UnreadMessage')), 200),
    [400, 403],
    { noStore: true },
  )
  async GetUnreadChatMessage(
    @Param() params: GetChatByIdParamsDto,
    @GetUser() user: User,
  ) {
    const result = await this.messageService.GetUnreadChatMessage(
      params.id,
      user.id,
    );
    return result;
  }

  @Post(routesV1.polling.message)
  @DocumentEndpoint(
    'Send text, drafts or replies. Channels require an owner or admin. A direct block returns HTTP 403 with a message describing its direction. Group delivery excludes members who blocked the sender. Current group members can be mentioned by handle',
    201,
    envelope(ref('Message'), 201),
    [400, 403],
  )
  async sendMessage(
    @Body() body: SendMessageRequestDto,
    @GetUser() user: User,
  ) {
    const result = await this.messageService.sendMessage(user.id, body);
    return result;
  }

  @Post(routesV1.polling.createChat)
  @DocumentEndpoint(
    'Create a direct chat or named group with enabled accounts. New direct chats require contact capacity for both participants. An initial group message can mention members. An initial direct message prevented by a block returns HTTP 403 with a message describing its direction',
    201,
    envelope(ref('ChatWithMembers'), 201),
    [400, 403],
  )
  async createChat(@GetUser() user: User, @Body() body: CreateChatRequestDto) {
    const result = await this.groups.create(user.id, body);
    return result;
  }

  @Post('realtime/channels')
  @DocumentEndpoint('Create a channel as its owner', 201, envelope(ref('ChatWithMembers')), [400])
  createChannel(@GetUser() user: User, @Body() body: ChannelSettingsDto) {
    return this.groups.createChannel(user.id, body);
  }

  @Patch('realtime/channels/:id')
  @DocumentEndpoint('Update channel name, description and visibility as owner', 200, envelope(ref('ChatWithMembers')), [400, 403, 404])
  updateChannel(@Param() params: GetChatByIdParamsDto, @GetUser() user: User, @Body() body: ChannelSettingsDto) {
    return this.groups.updateChannel(params.id, user.id, body);
  }

  @Get('realtime/channel-invites/:code')
  @ApiParam({ name: 'code', schema: { type: 'string', format: 'uuid' } })
  @DocumentEndpoint('Preview a public channel invitation', 200, envelope(ref('ChannelInvite')), [400, 404], { noStore: true })
  previewChannel(@Param() params: ChannelInviteParamsDto) {
    return this.groups.previewInvite(params.code);
  }

  @Post('realtime/channel-invites/:code')
  @HttpCode(200)
  @ApiParam({ name: 'code', schema: { type: 'string', format: 'uuid' } })
  @DocumentEndpoint('Join a public channel using an invitation link', 200, envelope(object({ id: integer })), [400, 404])
  joinChannel(@Param() params: ChannelInviteParamsDto, @GetUser() user: User) {
    return this.groups.joinChannel(params.code, user.id);
  }

  @Put('realtime/channels/:id/admins/:userId')
  @DocumentEndpoint('Promote an existing subscriber to admin as owner', 200, envelope(nullData), [400, 403, 404])
  promoteChannelAdmin(@Param() params: GroupMemberParamsDto, @GetUser() user: User) {
    return this.groups.setChannelAdmin(params.id, user.id, params.userId, true);
  }

  @Delete('realtime/channels/:id/admins/:userId')
  @DocumentEndpoint('Revoke an admin role as channel owner', 200, envelope(nullData), [400, 403, 404])
  demoteChannelAdmin(@Param() params: GroupMemberParamsDto, @GetUser() user: User) {
    return this.groups.setChannelAdmin(params.id, user.id, params.userId, false);
  }

  @Patch('realtime/groups/:id')
  @DocumentEndpoint(
    'Rename a group or channel as owner',
    200,
    envelope(ref('ChatWithMembers')),
    [400, 403, 404],
  )
  renameGroup(
    @GetUser() user: User,
    @Param() params: GetChatByIdParamsDto,
    @Body() body: UpdateGroupRequestDto,
  ) {
    return this.groups.rename(params.id, user.id, body.name);
  }

  @Post('realtime/groups/:id/members')
  @DocumentEndpoint(
    'Add enabled accounts as group owner or channel owner or admin',
    201,
    envelope(ref('ChatWithMembers')),
    [400, 403, 404],
  )
  addMembers(
    @GetUser() user: User,
    @Param() params: GetChatByIdParamsDto,
    @Body() body: AddGroupMembersRequestDto,
  ) {
    return this.groups.add(params.id, user.id, body.participant);
  }

  @Delete('realtime/groups/:id/members/:userId')
  @DocumentEndpoint(
    'Remove a member as owner or channel admin, or leave. Admins may remove subscribers. Channel owners must transfer ownership before leaving',
    200,
    envelope(nullData),
    [400, 403, 404],
  )
  removeMember(@GetUser() user: User, @Param() params: GroupMemberParamsDto) {
    return this.groups.remove(params.id, user.id, params.userId);
  }

  @Post('realtime/groups/:id/owner/:userId')
  @DocumentEndpoint(
    'Transfer group or channel ownership to a member. The previous channel owner becomes an admin',
    201,
    envelope(ref('ChatWithMembers')),
    [400, 403, 404],
  )
  transferOwner(@GetUser() user: User, @Param() params: GroupMemberParamsDto) {
    return this.groups.transfer(params.id, user.id, params.userId);
  }
}
