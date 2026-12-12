# Socket.IO event reference

Connect a Socket.IO v4 client to the `/chat` namespace on the backend origin.
The transport path is `/socket.io/`. Browser origins must appear in `BROWSER_ORIGINS`.
Pass the current access JWT in `auth.token`. It must refer to an active session
and account. An invalid namespace handshake produces `connect_error` with
`Unauthorized`. At access-token expiry, reconnect with a fresh access JWT and
rejoin the active chat room. An active client can renew authorization without reconnecting when it receives `session:expiring`. Logout disconnects sockets for that session and emits `session:revoked`. Account
deletion disconnects all its sessions. A connection sending more than 120
events in a 10-second window is disconnected.

```ts
import { io } from 'socket.io-client';

const socket = io('http://localhost:3333/chat', { auth: { token: accessToken } });

socket.on('error', ({ message }) => console.error(message));
socket.on('session:expiring', async () => {
  // Obtain a new access JWT through the cookie-backed HTTP refresh endpoint.
  const token = await refreshAccessToken();
  await socket.timeout(5000).emitWithAck('session:renew', { token });
});
socket.on('message:new', (message) => console.log(message));

socket.on('connect', async () => {
  const result = await socket.timeout(5000).emitWithAck('chat:join', { chatId: 42 });
  if ('message' in result) console.error(result.message);
});
```

## Client → server

Use a callback or `emitWithAck` to read an acknowledgement. Most rejected events
acknowledge with `{ message: string }` and also emit `error`. Rows marked “none”
or “may be skipped” can leave a callback waiting, so set a client-side timeout.
Chat IDs and message IDs are positive integers. Call and attachment IDs are UUIDs.

| Event | Payload | Successful acknowledgement and behavior |
| --- | --- | --- |
| `session:renew` | `{ token }` | `{ ok: true }` for a valid access JWT for the same active account and session. A later expiry replaces the current deadline. Returns `{ ok: false }` for invalid tokens, other sessions or expired connections. |
| `chat:list` | None | `ChatListEntry[]`. Includes the authenticated account’s channels, private Saved Messages room and personal pending group mentions, unread group replies and unread reactions in direct or group chats. Channel entries include `channelVisibility`, `description`, `inviteCode` (non-null for active public invites), and `myRole`. Also emits `chat:list` to the requesting socket. |
| `chat:join` | `{ chatId }` | `{ chatId }`. Requires membership. Emits `chat:joined` and replays active typing entries to the requester. A blocked direct conversation has no typing entries to replay. |
| `chat:leave` | `{ chatId }` | `{ ok: true }`. Leaves the socket room and clears that socket's typing state. |
| `chat:presence` | `{ chatId }` | Viewer-specific `PresenceSnapshot`. Requires membership. Also emits the snapshot to the requester. Deleted accounts are omitted. If either account has blocked the other, the viewer receives the masked projection for that peer. |
| `typing:list` | None | `TypingEntry[]` for the user's chats. Also emits `typing:list` to the requester. A blocked direct conversation contributes no entries. |
| `typing:start` | `{ chatId }` | `{ ok: true }` when applied. Requires membership, a joined room and a writable conversation. A block in either direction in a direct conversation returns `{ ok: false }` without broadcasting typing. Acknowledgement may be skipped if the socket has left or a newer update supersedes it. The server derives the display name. |
| `typing:stop` | `{ chatId }` | Requires membership and a joined room. An acknowledgement can be skipped if the socket left or a newer update superseded it. |
| `message:send` | `{ chatId, content, attachmentId?, attachmentIds?, replyToId?, replyToPhotoId?, animationId? }` | `Message`. Requires membership and a writable conversation. A direct block returns `{ message }` and emits `error` to the sender. The message is `This user has blocked you.` if the peer blocked the sender, or `You blocked this user. Unblock them to send messages.` for a block initiated by the sender alone. Group sends succeed for eligible recipients. Send text, a draft attachment or a chat animation. `content` is a string of at most 10,000 characters. Use only one attachment field. Multiple attachments must be images, up to 10. Documents uploaded via REST use the single attachment field. To reply to one photo, supply its attachment UUID as `replyToPhotoId` along with `replyToId`. The reply target must be visible to the sender in the same chat. The photo must belong to that message. Standalone group handles are resolved to current active members. See chat animations and group mentions below. |
| `message:read` | `{ chatId, messageIds }` | `Receipt[]`. Requires membership. Up to 1,000 message IDs. Messages hidden for the reader are skipped. |
| `message:read-through` | `{ chatId, throughMessageId }` | `{ unreadCount: number }`. Requires membership. The cursor identifies a visible message in the chat. Hidden messages are excluded from the updated receipts and unread count. |
| `notification:presence` | `{ active: boolean, chatId: number \| null }` | `{ ok: true }`, or `{ ok: false }` on failure. An invalid `active` is ignored without acknowledgement. The web client reports a visible dashboard as active, including an unfocused visible window. A chat counts as open only when the socket has joined its room. |
| `call:list` | None | `Call[]`. Up to 100 records, newest first, for calls in chats the user still belongs to. |
| `call:config` | None | `{ iceServers: [{ urls, username?, credential? }] }`. `urls` is a string or array of strings. TURN credentials, when configured, are short-lived. |
| `call:pending` | None | Incoming ringing `Call` or `null`. |
| `call:start` | `{ chatId, mode: 'audio' \| 'video' }` | `Call`. Direct chats between two active accounts only. |
| `call:accept` | `{ id }` | `Call` in `CONNECTING` state. The receiving device accepts the ringing call. |
| `call:end` | `{ id, failed?: boolean }` | Updated `Call`, or `{ id }` if no live call exists. |
| `call:connected` | `{ id }` | `{ id }`. The call becomes active once both participating devices report connected. |
| `call:signal` | `{ id, signal }` | `{ id }`. Relays signaling to the other device in a connecting or active call. |

`signal` is `{ type: 'offer', sdp: string }` from the caller,
`{ type: 'answer', sdp: string }` from the callee, or
`{ type: 'ice', candidate: object }` from either. The serialized signal is limited
to 65,536 characters.

## Server → client

| Event | Payload | Audience |
| --- | --- | --- |
| `error` | `{ message: string }` | Requesting socket |
| `chat:list` | `ChatListEntry[]` | Requesting socket. Each entry has the caller’s nullable `pinnedAt` timestamp. Personally deleted conversations and messages are excluded from the list, previews and counts. |
| `chat:joined` | `{ room: 'chat:<id>', chatId }` | Requesting socket |
| `chat:updated` | `{ chatId, messageId? }` | Affected users' devices, including remaining members after account deletion. After a new text/media message is saved, `messageId` identifies it and the event excludes members who had blocked the sender. Without `messageId`, refresh the chat summary and revalidate room data. Includes channel creation, metadata changes, membership changes and role changes. |
| `session:expiring` | None | Sent to the current socket up to 60 seconds before its access JWT expires. Refresh over HTTP, then send `session:renew` on this connection. |
| `session:revoked` | None | Sent to sockets whose sessions were revoked after the transaction commits. Logout and per-device revocation affect one session. Changing a password from Settings revokes other sessions and keeps the caller's session active. Administrative suspension or a change to the account email/phone revokes all sessions and disconnects all its devices. The client clears its local session. |
| `account:deleted` | None | All connected devices of the deleted account after deletion commits. Clear the session. The server then disconnects these sockets. |
| `chat:inbox-updated` | `{ chatId }` | The affected account’s devices after a change to read receipts, mentions, unread reactions, or personal chat pins. Refresh `chat:list`. |
| `chat:hidden` | `{ chatId }` | Requesting account’s devices after personal conversation deletion. Clear the local conversation and refresh the chat list. Membership remains active. |
| `chat:removed` | `{ chatId }` | Removed users' devices. The server also evicts their sockets from the chat room. |
| `chat:presence` | `PresenceSnapshot` | Full snapshots go to the requester. Connection changes reach joined sockets only when both the subject and recipient share presence, excluding blocked pairs. Profile updates send a fresh projection to eligible peers, including a private projection to clear previously visible status. Creating or removing a block refreshes each account's view of the other across their shared chats on all connected devices. |
| `chat:presence:refresh` | No payload | Updating the `showLastSeen` preference prompts every connected device of that account to request new `chat:presence` snapshots for the conversations it is viewing. |
| `typing:list` | `TypingEntry[]` | Requesting socket |
| `typing:start` | `TypingEntry` | Chat participants and joined sockets, or the joining socket during replay. Direct typing requires the absence of blocks in both directions. |
| `typing:stop` | `TypingEntry` | Chat participants and joined sockets. Creating a block clears active direct typists across all devices and emits one stop per active user and conversation. |
| `message:new` | `Message` | Joined sockets that can see the message. New group messages are omitted for members who had blocked the sender. A reply preview is omitted when its target is hidden for the recipient. Document attachments use `kind: DOCUMENT` and carry the original filename in `title`. Group avatar uploads emit `GROUP_PHOTO_CHANGED` with the historical image in `attachments`. Removing a set avatar emits `GROUP_PHOTO_REMOVED` with empty attachments. |
| `message:read` | `Receipt` | Joined chat room for direct and group conversations. For channels, only the requesting socket receives its own confirmations. |
| `message:pins` | `{ chatId }` | Chat participants' devices. Refresh the pinned messages. |
| `message:reactions` | `ReactionState` | Devices of participants who can see the message after a reaction changes on a regular message or a group photo change. A rejected reaction in a blocked direct conversation emits no update. |
| `message:updated` | `Message` | Sent after a message edit or automatic attachment deletion to devices of participants who can see the message. Hidden reply targets are omitted per account. Expired attachment metadata includes `expiredAt`. |
| `message:deleted` | `{ chatId, messageIds: number[] }` | Requesting account’s devices for personal deletion, or all participants’ devices for permanent deletion. |
| `notification:new` | `ChatNotification` | One socket reporting a visible dashboard for a recipient who can see the message and is unmuted or mentioned, when no active socket for that account has joined and reported the target chat as open. Hidden messages are also excluded from FCM. The server rechecks routing before each FCM batch. |
| `call:updated` | `Call` | Caller and callee devices |
| `call:accepted` | `Call` | Caller and accepting callee sockets |
| `call:signal` | `{ id, signal }` | Other participating call socket |

## Payload models

`ChatListEntry`, `Message`, `Receipt` and `ReactionState` are shared with the
HTTP API. See `/v1/documentations/openapi.json` under `components.schemas`.
Members and message authors can carry a non-null `deletedAt` with null username
and profile. Preserve the historical messages and use the deleted identity.
Deleting an account ends its live calls.

Each optional `ChatListEntry.attention` category contains a `count` and the
oldest target `messageId`. In groups, replies point to unread incoming replies
to the authenticated account’s messages. In direct and group chats, reactions
point to the account’s own messages with at least one unseen reaction from
someone else and include `reactionVersion`. To visit a target outside the loaded history, fetch
it with the message window endpoint. Normal read receipts clear replies. To
acknowledge reactions, send the supplied version to
`PUT /api/v1/realtime/chats/:id/messages/:messageId/reactions/read` with the
same account’s bearer token.

### Channels

Only current channel members can join the Socket.IO room with `chat:join`,
receive channel posts, or send read receipts. A public web invite creates
membership through HTTP before the client joins the socket room. Private
channels require membership added by an owner or admin. Removal sends
`chat:removed` to the removed account’s devices and evicts its sockets.

Channel read acknowledgements update the caller’s private unread state.
Named readers are unavailable, and neither room events nor message payloads
expose other accounts’ read receipts. The aggregate view count is separate.

`message:send` and `typing:start` additionally require the `OWNER` or
`ADMIN` role. A subscriber receives the existing error acknowledgement
`{ message: 'Only channel owners and admins can publish.' }` and a matching
`error` event. Subscribers continue to receive `message:new` and to read
normally. Adding or removing a subscriber changes the roster without
emitting a membership activity post. Channel photo changes retain the photo
activity kinds and use “channel photo” in the activity text.

All current channel members can add, change, or remove a reaction through
HTTP. The resulting `message:reactions` event uses the usual payload.
`chat:list` includes the total `subscriberCount` for channel entries.
The `participants` array is empty for a regular subscriber.
`chat:presence` returns an empty `users` array for a regular subscriber
and omits presence updates to those viewers. Channel owners and admins
continue to receive the roster and eligible presence updates.

Channel posts start with `channelViewCount: 0` and use their own message ID
as the view key. A forwarded copy uses `channelPostId` and reads the shared
total from `channelPost.channelViewCount`. Subsequent forwards retain the
same key, including copies sent to Saved Messages. A recipient can count
by viewing a copy in a conversation they belong to. They require no access
to the source conversation. The sender and subscribers follow the same
one-view-per-account rule. The web client polls in active conversations
and conversation previews via HTTP. This replaces the former `message:view`
and `message:views` events. Bulk read-through, downloads and loading history
do not register views.

### Chat animations

Use `animationId` with `content: ""` and omit attachment fields. Built-in IDs
are `mac-sticker-1` through `mac-sticker-5` and `sample-gif`. For a custom
animation, pass the UUID returned by the upload, saved-library or published
catalog API. Any signed-in app account can send a published animation.
After unpublishing, sending the UUID directly requires an existing saved
entry or ownership. Existing messages can still be forwarded under their
normal access rules.
Reply fields and normal membership, block and write rules apply. An unknown
or unavailable ID, a caption or an attachment with an animation is rejected
with a `{ message }` acknowledgement and an `error` event for the sender.

```js
const message = await socket.emitWithAck('message:send', {
  chatId: 42,
  content: '',
  animationId: 'mac-sticker-1',
});
```

The acknowledgement, `message:new`, full history and reply previews include
nullable `animationId` and `customAnimationId`. The built-in ID and custom UUID
are stored in their respective fields. The generated `content` is `Sticker`
or `GIF` for text previews. Whole-message forwards, including Saved Messages,
preserve the ID. The retired `sample-sticker` can still appear in old history
with the `Sticker` label.

### Group mentions

A new group message resolves standalone `@username` tokens case-insensitively
against current active members other than the sender. Sender, member, reader
and reaction identities expose `username`.
The member's nullable `user.username` is exposed in the chat roster. The
server stores each recognized token with its target user ID and includes
`mentions: [{ token, userId }]` in full message payloads. Plain text, historic
messages and forwards can carry an empty array. A repeated token is stored
once. Editing preserves retained targets and their pending state, removes
deleted tokens and resolves new ones.

For each eligible mentioned recipient, the usual in-app or push routing
applies even when the group is muted. Editing a message can notify recipients
newly mentioned by the edit. The existing active-chat suppression and
personal visibility rules apply. Mention notifications use the usual
`ChatNotification` payload and identify the mention in `body`.

`attention.mentions` is scoped to the signed-in recipient and counts
distinct visible group messages. It points to the oldest pending mention.
To dismiss that target after navigation, use
`PUT /api/v1/realtime/chats/:id/messages/:messageId/mentions/read`.
Ordinary message receipts are independent.

```ts
const message = await socket.emitWithAck('message:send', {
  chatId: 42,
  content: 'Can you review this, @alice?',
});
console.log(message.mentions); // [{ token: '@alice', userId: 17 }]
```

```ts
type TypingEntry = { chatId: number; userId: number; username: string };
type PresenceSnapshot = {
  chatId: number;
  users: {
    userId: number;
    online: boolean | null;
    lastSeenAt: string | null;
    lastSeen: 'long_ago' | null;
  }[];
};
type Call = {
  id: string;
  chatId: number;
  callerId: number;
  calleeId: number;
  mode: 'audio' | 'video';
  status: 'RINGING' | 'CONNECTING' | 'ACTIVE' | 'MISSED' |
    'CANCELLED' | 'REJECTED' | 'ENDED' | 'FAILED';
  createdAt: string;
  answeredAt: string | null;
  connectedAt: string | null;
  endedAt: string | null;
};
type ChatNotification = {
  type: 'chat.message';
  messageId: string;
  chatId: string;
  recipientId: string;
  senderId: string;
  title: string;
  body: string;
  senderName: string;
  mediaKind: string;
  createdAt: string;
};
```

Dates are serialized as ISO 8601 strings. When `showLastSeen` is false for
either the subject or the viewer, the corresponding snapshot entry has
`online: null`, `lastSeenAt: null` and `lastSeen: null`. Typing events continue
independently. A block takes precedence:
both peers receive `online: false`, `lastSeenAt: null` and
`lastSeen: 'long_ago'`.

### Saved Messages

The chat list and history identify a saved chat by its non-null `savedOwnerId`.
Only that account belongs to the room and receives its message events and inbox
updates. Sending to it uses the existing `message:send` payload and emits
`message:new` to the owner’s joined sockets, without push or in-app notifications.
Message payloads include nullable `savedFromId` and `savedFrom`
(`{ id, chatId }`), set for forwards into Saved Messages. Source deletion
clears the reference in later HTTP reads. The usual room membership check
applies when retrieving the original message window.
