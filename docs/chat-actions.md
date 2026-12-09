# Chat and message actions

Implemented in the active React frontend and NestJS backend on 2026-11-05.

## Rules and interface

- Delete for me hides the selected messages or the conversation and its existing history for the requesting account across devices. The other participants retain their messages, files and membership. A new message brings a privately deleted conversation back with only newly visible history.
- Either participant can permanently delete a direct conversation or any of its messages for both people, regardless of author. In a group, the owner can delete the group or other members’ messages for everyone. Other members can delete their own messages for everyone and hide any regular message or the whole group chat for themselves. Saved Messages supports permanent deletion of individual messages for its sole owner.
- Deleting a conversation for everyone removes messages, read receipts, memberships, call history, uploaded media records and the physical media files, including group avatars and draft uploads. No deleted-message marker or deletion activity message is created. Active calls are released and connected clients leave the deleted conversation.
- Each participant has their own persistent `muted` setting. Muting suppresses both in-app message cards and FCM pushes; messages and unread counts still arrive. It does not mute incoming calls.
- Reply works with text and media in the same conversation. The bubble shows the original sender and a preview, and clicking it opens the original message. Deleting the original clears the reply relation without retaining a text snapshot or a tombstone.
- Only the sender can edit a message. Editing updates `editedAt`; the bubble displays `edited` beside its time. Media captions can be edited, including cleared; text-only messages cannot be empty. The original unsent draft is restored after saving or cancelling an edit.
- Select supports up to 100 messages. The toolbar provides Forward, Delete and Cancel. A group member can delete a mixed selection for themselves. An unauthorized delete-for-everyone request fails atomically.
- Forwarding accepts text, images, video and voice, in original message order, to any existing conversation/group the user belongs to. Forwarded messages are new messages attributed to the forwarding user and have a Forwarded label. Media files are copied independently; deleting the source does not break the copy.
- Desktop: right-click a conversation for mute/delete, or a message for reply/edit/copy/forward/delete/select. The ellipsis buttons provide a keyboard-accessible alternative.
- Mobile: swipe a conversation left for mute/delete; hold a message for one second for its menu. Scrolling or releasing early cancels the hold.

## API and realtime

All endpoints require JWT authentication and validate conversation membership on the server. Mutations lock chat rows; source and destination locks for forwarding are acquired in ID order.

| Method | Path under `/api/v1` | Body |
| --- | --- | --- |
| DELETE | `realtime/chats/:id` | `{ scope: "me" \| "everyone" }` |
| PATCH | `realtime/chats/:id/mute` | `{ muted: boolean }` |
| PATCH | `realtime/chats/:id/messages` | `{ messageId, content }` |
| DELETE | `realtime/chats/:id/messages` | `{ scope: "me" \| "everyone", messageIds: number[] }` (1–100 IDs) |
| POST | `realtime/chats/:id/forward` | `{ messageIds, targetChatId }` |
| POST | `realtime/chats/:id/messages/sync` | `{ messageIds: number[] }` (up to 1000) |

Both HTTP send and `message:send` accept optional `replyToId`. History and message-window responses include the reply target, `editedAt` and `forwarded`. Inbox responses include the current member's `muted` and `myRole`.

`scope` is required. Hidden messages are excluded from history, synchronization, search, calendar, pins, shared-content results, and unread summaries for the requester. Hidden messages cannot be opened by ID for reply, forward or direct attachment download. Reply previews and Saved Messages source links to hidden messages are cleared in that account’s responses.

`message:deleted` and `chat:updated` go to the requester’s devices for personal message deletion and to all participants for permanent deletion. Conversation deletion uses `chat:hidden` for the requester or `chat:removed` for all participants. Both clear affected client caches and drafts. Permanent deletion also stops active call media. History refetch synchronizes loaded IDs to reconcile edits and deletions missed while disconnected, including older loaded pages.

## Migration and verification

Run `npx prisma migrate deploy` and `npx prisma generate` in `backend/` before starting the updated server. Migration `20261105090000_message_actions` adds `ChatParticipant.muted`, `Message.editedAt`, `Message.forwarded` and a nullable indexed self-reference with `ON DELETE SET NULL`. Migration `20261130120000_chat_deletion_scope` adds the participant visibility flag, the per-account message visibility table, and the trigger that returns conversations to the list when a new message arrives.

Commands:

```bash
cd frontend
npm run build
npm run lint
npm test
cd ../backend
npm run build
npm test -- --runInBand
npx jest --config test/jest-message-actions.json --runInBand
```

The integration suite uses real PostgreSQL, authenticated HTTP and Socket.IO with isolated test users and temporary media. It covers membership, owner transfer, both-party deletion, filesystem cleanup, active-call cleanup, notification muting, reply validation, edit authorization, atomic deletion and independent media forwarding. Frontend tests cover right-click, long hold/cancel, swipe, ownership menus, reply/edit/draft restoration, multi-selection and forwarding.

Deletion applies to live application storage. Externally downloaded/forwarded copies, previously delivered OS notifications and independent database/storage backups are outside that operation. If unlinking a physical file temporarily fails after commit, the error is logged and the existing orphan-media sweeper retries cleanup; its DB record and application access are already removed. Real-device gesture testing remains separate from the automated component tests.

## Forward author and information panels — 2026-11-05

Migration `20261105130000_forward_origin` adds nullable `Message.forwardedFromId`, referencing the original author's user account with `ON DELETE SET NULL`. New forwards preserve that author through subsequent forwards. Deleting the source conversation does not erase attribution in independent forwarded copies. History, windows, sync and live messages include `forwardedFrom` for display. Previously forwarded messages with no stored origin remain labelled Forwarded; the original author cannot be reliably recovered from their text.

The forwarded author name opens the same user information dialog as the direct-chat header and group member list. It uses the existing authenticated user-profile endpoint, displays actual avatar, name, email, phone and address when available, and reuses Message, Mute and Call actions. Presence comes from authorized conversation presence and respects existing last-seen privacy.

Both direct-chat and group info panels show real photos, videos, voice messages and messages containing HTTP(S) links across the entire conversation history. `GET realtime/polling/:id/shared` requires membership and returns counts; optional `kind=IMAGE|VIDEO|AUDIO|LINK` returns 20 messages and `nextCursor`, passed as `beforeId` for subsequent pages. Draft uploads and group avatars are excluded. Counts for links refer to messages containing links. Existing group ownership, member addition/removal, owner transfer, photo/name editing and leave behavior are preserved; members can open one another's existing profiles. Unsupported username, GIF, generic file, contact sharing and common-group features are omitted.

## Mobile swipe feedback

Touch-dragging a message from right to left follows the finger and reveals a Reply indicator. Releasing at 64 px or beyond opens the existing reply composer and preserves its draft; shorter/reversed/cancelled gestures return without replying. Conversation rows also follow the finger while swiping left to reveal Mute/Delete or right to close them. Both surfaces settle with a 200 ms transition and honor reduced-motion preferences. Direction locking preserves vertical scrolling, media controls keep their native interactions, and dragging suppresses the following click and long-press menu. Reply previews in the composer and message bubbles clamp message text to two lines with ellipsis; the sender heading stays on one line.

Verification: frontend build, lint and 129 automated tests passed, including drag progress, release thresholds, reversal/cancellation, pointer-capture transfer and preserving/sending the reply draft. Physical-device gesture testing is still separate from component tests.

The floating chevron above the composer appears when the viewport is more than 24 px from the loaded end, or when a historical window has newer messages outside it. It scrolls to the latest conversation end and hides on arrival; historical windows first reload the latest history. Scrolling respects reduced-motion preferences. Component tests cover visibility at the bottom, scrolling up, jumping down and returning from an unloaded search window.

## Unread replies and reactions

Setting, changing or removing a reaction in a direct chat returns HTTP 403 while either account blocks the other. Existing reactions remain readable. Group reactions follow group permissions. All current channel members can react to visible posts and photo changes.

The conversation list (HTTP and Socket.IO) returns account-specific
`attention.replies` and `attention.reactions` when corresponding activity is
pending. Counts are per message and the jump target is the oldest pending
message by timestamp and ID. In groups, reply targets are incoming replies to
the account’s own messages. They clear with normal message receipts. In direct
and group chats, reaction targets are the account’s own messages. Removing a reaction removes it from
the pending count if it was the last unseen reaction on the message. An
unchanged emoji does not create a new notification.

`PUT /api/v1/realtime/chats/:id/messages/:messageId/reactions/read` accepts
`{ reactionVersion }` from the reaction target. Only the author, while still
a participant in the direct or group chat, can acknowledge the target. If the version has changed, the
request succeeds without clearing newer activity and the client refreshes the
inbox. Existing reactions start as read after migration.

In a three-account group, post a message with the first account. Reply and
react with the second account. Verify the first account sees the two private
badges in the list and in the room, and the third account sees only ordinary
unread messages. Follow both badges and verify the reply and original message
are the respective destinations, including an older message outside the loaded
history. Reload the first account and confirm acknowledged activity stays read.

In a direct chat, reply and react to the other account’s older message. Verify
the reply contributes to the regular unread count. Follow the heart in the list
or chat to the original message and confirm the reaction indicator clears.
This extension uses the existing unread reactions migration.
