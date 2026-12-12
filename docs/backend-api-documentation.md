# Maintaining backend API documentation

Run the backend with its normal environment and open `/v1/documentations` on
the backend origin. Sign-in sets an HttpOnly refresh cookie and returns an
access token and session ID. OTP request, OTP verification, refresh, and logout require
`X-Batgram-Session: 1`. The latter two read the cookie and accept an optional
`X-Session-Id` to bind the request to a known session. Swagger UI uses the
generated OpenAPI document, also
available at `/v1/documentations/openapi.json` and
`/v1/documentations/openapi.yaml`. Sign in and paste the access token into
**Authorize** to call protected endpoints. To use the cookie-backed operations
in Swagger UI, open Swagger on an origin included in `BROWSER_ORIGINS`.
The Socket.IO event reference is
linked from Swagger and served at `/v1/documentations/socket-io.md`.

Treat a change to the public contract as incomplete until the corresponding
documentation has been updated in the same change. This applies to new
controllers and gateway events, as well as service changes that affect an
existing request, response, error, authorization rule, or emitted event.

## HTTP endpoints

1. Use `@ApiTags` on the controller and `@DocumentEndpoint` on each route.
   Describe its purpose, actual HTTP success status, response schema and
   expected errors. For JWT-protected controllers or methods, add
   `@DocumentBearerAuth` alongside the actual guard.
2. Keep input fields and validation rules in the route's DTO. The Nest
   Swagger plugin reads DTO properties during the build. Use `@ApiProperty`,
   `@ApiBody`, `@ApiParam` or `@ApiQuery` when the types or constraints need
   explicit metadata. Use `@DocumentUpload` for a single multipart `file` field.
3. Reuse or update response models in
   [schemas.ts](../backend/src/documentation/schemas.ts). Match the exact
   response envelope, nullability, and array structure returned by the service.
   Document empty and binary responses explicitly. Keep HTTP status separate
   from any `statusCode` field in the body. Use sample data and placeholder
   tokens in examples.
4. Run `npm run build` from `backend/`. Start the backend and inspect the
   generated OpenAPI JSON or Swagger UI. Check required parameters, auth,
   success and error statuses, and the example response against the handler.

The HTTP server sets `Cache-Control: private, no-store` on all `/api/v1/`
responses. Pass `{ noStore: true }` to `@DocumentEndpoint` to declare it on an
individual response in OpenAPI. Use `setsCookie: true` to document a session
cookie being set, rotated, or cleared. [Session and security reference](security.md)

## Socket.IO events

1. Update [socket-io.md](../backend/src/documentation/socket-io.md) whenever
   a `@SubscribeMessage` handler, broadcast, handshake, room rule or
   acknowledgement changes.
2. For each client event, document its name, payload, validation and membership
   rules, acknowledgement and errors. For each server event, document its
   payload, trigger and audience. Check services that publish indirectly, such
   as presence, typing, notifications and calls.
3. Reference shared OpenAPI models where the serialized shape is identical.
   Include a Socket.IO client example for new multi-step flows and verify the
   behavior with a client or the relevant integration suite.

## Profile photos

The authenticated file routes add photos with `POST /api/v1/files/avatar`,
list them with `GET /api/v1/files/profile-photos/:userId`, and delete a
specific owned photo with `DELETE /api/v1/files/avatar/:photoId`. The legacy
DELETE route targets the current photo. Removing the current photo promotes
the newest remaining photo. Both mutations return a Profile object directly.
The list returns Attachment objects and uses the existing authenticated file
content endpoint. [Media API contract and retention](media-uploads.md)

## HTTP API availability

`GET /api/v1/health` is public and returns HTTP 200 with `{ "status": "ok" }`
and `Cache-Control: private, no-store`. The frontend checks this route without
credentials on public and private pages. The response confirms that the HTTP
process can answer. Database and Socket.IO availability are checked separately.
The endpoint uses the global HTTP rate limit (429).

## Phone sign-in

The phone authentication routes use `X-Batgram-Session: 1` and the browser-origin guard.
All responses are private and non-cacheable.

- `POST /api/v1/auth/request-otp` accepts `{ mobileNumber, intent? }`.
  The default intent is `login`. A number already associated with a password
  returns `data: { step: "password" }`. A new number or a phone-only account
  returns `data: { step: "otp", challengeId, expiresAt }`. With `intent: "reset"`
  the server returns the OTP step, including an unverifiable challenge for an
  unknown number. API numbers use the 11-digit `09…` format. A pending
  challenge for that number returns HTTP 200 with its original challenge ID
  and expiry. It keeps the original code and remaining attempts. A new code
  is issued only after expiry. IP rate limits still return 429.
- `POST /api/v1/auth/verify-otp` accepts `{ mobileNumber, challengeId, code }`.
  A valid six-digit code is consumed once and returns `data: { grantId, expiresAt }`
  with a five-minute, HttpOnly password grant cookie scoped to the completion
  route. This operation leaves the account, password and sessions untouched.
  Five incorrect guesses are allowed per challenge. Invalid, locked,
  expired, consumed or stale challenges return 401.
- `POST /api/v1/auth/phone/password/login` accepts `{ mobileNumber, password }`.
  Matching credentials for an active account return
  `data: { accessToken, sessionId }` and a refresh cookie. Invalid credentials
  or a disabled account return 401.
- `POST /api/v1/auth/phone/password/complete` accepts
  `{ grantId, password, confirmPassword }` and requires the matching password
  grant cookie. Passwords must match and be 8–128 characters. In a single
  transaction it consumes the grant, creates the new phone account or
  replaces the existing password, revokes old sessions on the existing
  account and creates a fresh session. It clears the grant cookie and returns
  the same session response as password login. Expired, replayed or stale
  grants return 401. Existing phone-only accounts keep their account and chats.

All four routes require the browser session header and allowed origin.
Success is HTTP 200 with `{ statusCode, message, data }`. Validation errors are
400, untrusted requests 403 and rate limits 429. OTP operations also return 503
when the OTP key is unavailable. [SMS format for autofill](otp-sms.md).

Staff can read `GET /api/v1/admin/otp?page=1` with `otp.read`. The response
is `{ data, total }` in pages of 25, newest request first. Each row has
`id`, `phoneNumber`, `createdAt`, `lastRequestedAt` and `expiresAt`. Iranian mobile numbers are displayed in `09…` format.
`POST /api/v1/admin/otp/:id/reveal` with the same permission returns
`{ code, expiresAt }` and records an `otp.revealed` audit entry with the
staff ID and challenge ID. Only a Super Admin may reveal a code for an app
account with the `ADMIN` role. Invalid IDs return 400, unavailable codes
return 404, and missing staff permission returns 403.

Admin user creation and edits continue to require `users.write`.
Setting a phone on creation or including `phoneNumber` in a PATCH
additionally requires Super Admin. The field uses the same canonicalization
as OTP, with 409 for a duplicate and 400 for invalid input. Changing or
removing a phone or changing account availability invalidates any
previously issued OTP for that account.

The legacy `POST /api/v1/auth/signin` and `POST /api/v1/auth/signup`
return 410 with valid session request headers. Staff sign-in uses its separate route.

## Profile completion and usernames

`GET /api/v1/auth/user-info` includes the nullable `username` and boolean
`profileComplete`. Completion requires a valid username and nonblank first
and last names. The React dashboard checks this after session validation.

`PUT /api/v1/auth/profile/details` requires the app bearer token. Send
`{ firstname, lastname, username, birthDate?, bio? }`. Names are trimmed,
required and limited to 80 characters. Usernames are normalized to lowercase
and must consist of 3–32 ASCII letters, digits or underscores. The existing
database unique index rejects duplicates atomically with 409. Birth date is
an optional calendar date in `YYYY-MM-DD` and cannot be in the future. Bio
is optional and accepts up to 500 characters. Omitting either optional
field keeps it and sending null clears it. The response is HTTP 200 with
`{ statusCode, message, data }` and the same user shape as user-info.
The birth date is returned in the owner's profile only. Bio is displayed in
the user profile card. Name edits through `PUT /api/v1/auth/update-profile`
validate any supplied name with the same length and nonblank rules.

`POST /api/v1/realtime/search-user` requires an app bearer token and accepts
`{ search }`. An unprefixed query can match a first name, last name, full
name, or a case-insensitive literal username fragment. Names require at least
three letters or digits and at most 161 characters after trimming. Name
matching uses the same normalization and trigram word similarity as sidebar
search. Username fragments allow 3–32 ASCII letters, digits or underscores,
and underscores match literally. Prefix the fragment with `@` for
username-only search. Exact username matches rank first, followed by literal
username fragments and then name matches.

The HTTP 200 response contains up to 30 active users other than the caller
in `data`, exposing `id`, `username` and a minimal profile. Invalid input
returns 400, an invalid session returns 401, rate-limited requests return
429 and a database statement timeout returns 503. Chat, call,
reaction, read receipt and block identities use `username` in place of
`email`. New group mentions use `@username` case-insensitively. Stored
mentions continue to reference their original user IDs. [Socket.IO contracts](../backend/src/documentation/socket-io.md)

## Change password from settings

`PATCH /api/v1/auth/password` requires the app bearer token and accepts
`{ currentPassword, password, confirmPassword }`. All three fields must be
8–128 characters, the new values must match and the new password must differ
from the current one. It returns 204 with an empty body. The caller's session
stays active. Other sessions are revoked, their sockets receive
`session:revoked` and pending phone password grants for this account become invalid.
An incorrect current password or mismatched confirmation returns 400.
Missing or expired sessions return 401. Accounts without a password or
concurrent credential changes return 409. Excessive requests return 429.

## Sidebar search

`GET /api/v1/realtime/search?q=karish%20nemishe%20kard` requires a
valid app bearer token. The trimmed `q` must be 3–100 characters and
contain at least three consecutive Unicode letters or digits. Pass the
returned `nextCursor` as `beforeId` to fetch older messages.

The response is `{ statusCode: 200, message, data: { chats, people, messages,
nextCursor } }`. The first page includes up to 20 title or username matches
from the caller's visible conversations, including groups and Saved Messages.
Up to five other active people are ranked by username or profile name. The
directory excludes the caller, accounts with an existing visible direct chat
and blocks in either direction. Directory matches expose display names,
usernames and avatar IDs.

Message hits contain the chat title, avatar, message ID, timestamp and up to
280 characters of text. Pages contain up to 20 hits in descending message-ID
order. Only text messages from current, visible memberships are eligible and
per-message visibility applies. On later pages `chats` and `people` are empty.
`nextCursor` is null at the end. Searches ignore case and equate spaces,
underscores, hyphens, Persian half-spaces and Arabic forms of Persian yeh and
kaf. PostgreSQL trigram word similarity also allows approximate matches.
Invalid input returns 400, an invalid session returns 401, rate-limited
requests return 429 and a database statement timeout returns 503.

## Channels

See the [channel contract](channels.md) for channel creation and settings,
public invite preview and join, publisher roles, member administration and
the authorization rules for existing message and file routes.

## Group mentions

Sending through `POST /api/v1/realtime/polling` or `message:send` resolves
standalone group member handles in text and captions. This also applies to
an initial group `firstMessage` in `POST /api/v1/realtime/polling/create-chat`. Message history, unread
messages, sync, message windows and edit responses include
`mentions: [{ token, userId }]` on full messages. The chat roster exposes the
member's nullable `user.username`. Edits preserve retained mentions, remove
deleted mentions and resolve new handles. See the [Socket.IO reference](../backend/src/documentation/socket-io.md#group-mentions)
for resolution and notification rules.

The HTTP chat list and Socket.IO `chat:list` provide the recipient's optional
`attention.mentions: { count, messageId }`. A normal message read leaves the
mention pending. Send the authenticated
`PUT /api/v1/realtime/chats/:id/messages/:messageId/mentions/read` with no body
to dismiss the caller's mentions for that message. It is safe to retry and
returns HTTP 200 with `{ message, data: null }`. A message outside a visible
group or a caller outside the group returns 404. On a change, the caller's
devices receive `chat:inbox-updated`.

## Personal chat pins

Send authenticated `PATCH /api/v1/realtime/chats/:id/pin` with
`{ "pinned": true }` to pin a visible conversation, or `{ "pinned": false }`
to unpin it. Members, including channel subscribers, can change their own pins.
The endpoint returns HTTP 200 with `{ message, data: null }`. Repeating a
request is safe and preserves the original timestamp of an existing pin.
Invalid input returns 400, an invalid session returns 401, and an unavailable
conversation or one hidden by the caller returns 404.

`GET /api/v1/realtime/polling` and Socket.IO `chat:list` expose the current
account’s `pinnedAt` as an ISO 8601 timestamp or null. The app displays pinned
conversations at the top, most recently pinned first. A changed pin triggers
`chat:inbox-updated` on that account’s connected devices. Hiding a conversation
for yourself clears your pin. Deleting the conversation or leaving it removes
the pins associated with the deleted memberships.

## User blocks

The authenticated `GET /api/v1/realtime/blocked-users` lists the caller's
blocked users. `PUT` and `DELETE` on `/api/v1/realtime/blocked-users/{id}`
set and remove the caller's block and are safe to retry. The other account's
list stays private. A block masks both accounts' presence from each other
across shared conversations. New direct sends return HTTP 403 with
`This user has blocked you.` for the blocked sender, or
`You blocked this user. Unblock them to send messages.` for the sole blocker.
These responses also apply to forwards and the initial message in chat creation.
Group text and attachment
messages, including forwards and initial messages, are hidden from existing
members who had blocked the sender at send time. Per-message visibility also
applies to chat previews, unread counts, history, sync, search, shared media,
pins, reply previews and media downloads. Unblocking preserves earlier
visibility decisions. Group membership and administrative activity events
continue independently of message blocks.

## Chat animations

All routes below are under `/api/v1/realtime/animations` and require the app
bearer token. Descriptors are `{ id, kind }`, where `kind` is `STICKER` or `GIF`.

- `GET /` returns the caller's saved descriptors, newest first. Clients merge
  these with their built-in and published catalogs.
- `GET /catalog` returns up to 200 published descriptors, newest first,
  excluding entries that the caller hid from their picker.
- `DELETE /catalog/:id` hides an admin-published animation from the
  caller's picker across sessions and removes any saved entry for it from
  that account. It is safe to repeat and returns HTTP 204. Invalid UUIDs,
  including built-in IDs, return 400. A UUID that does not identify an
  admin-uploaded animation returns 404. Other accounts keep their existing
  catalogs and chat participants retain access through visible messages.
- `POST /upload/:kind` accepts a single multipart `file` and returns a descriptor
  with HTTP 201. For stickers, use a vector-only TGS, a VP8/VP9 WebM or a WebP.
  Stickers support up to six seconds. TGS must fit 512×512 and 256 KiB compressed.
  For GIFs, use GIF, MP4 or WebM up to 15 seconds. The input file limit is 8 MiB.
  The server converts GIFs and video to silent MP4 or transparent WebP as
  appropriate. It keeps validated TGS as vector data. The uploader can send a
  new upload immediately. HTTP 400 covers invalid media and 413 covers file
  or upload storage limits. The custom upload budget is 64 MiB per uploader.
- `PUT /messages/:messageId` saves a custom animation from a visible message
  and returns its descriptor with HTTP 200. A successful save also restores
  the animation to the caller's picker if previously hidden. It is safe to
  repeat and returns 404 for an unavailable source, or 413 when the library
  holds 200 animations.
- `DELETE /:id` removes the caller's saved entry and returns HTTP 204, including
  when the entry is already absent. Other libraries and chat messages retain
  their references.
- `GET /:id/content` returns private binary data in `application/x-tgsticker`,
  `image/webp` or `video/mp4` to any signed-in account for published assets.
  Non-published assets are available to their uploader, an account that saved
  them, or a member who can see a message containing them. Other requests return 404.

Non-published uploads with no saved entries or messages are eligible for
cleanup 24 hours after upload. Full message and reply responses include nullable `animationId` and
`customAnimationId`. Whole-message forwards preserve either identifier.
`PATCH /api/v1/realtime/chats/:id/messages` returns 403 for edits to animation
messages. Send using [`message:send`](../backend/src/documentation/socket-io.md#chat-animations).

Staff routes under `/api/v1/admin/animations` require a staff bearer token and
`animations.manage` or Super Admin access. Missing or invalid sessions return
401 and missing permission returns 403.

- `GET /` returns published records `{ id, kind, catalogName, createdAt }`,
  newest first. The admin-only display name comes from the upload filename.
- `GET /:id/preview` returns a static `image/png` for GIFs and raster stickers,
  or validated `application/x-tgsticker` data so the panel can display a fixed
  vector frame. It returns 400 for an invalid UUID, 404 for an unpublished or
  missing entry, 429 for excessive requests and 503 if frame extraction fails.
- `POST /upload/:kind` takes lowercase `sticker` or `gif` and one multipart
  `file` with the same format, size and processing limits as personal uploads.
  It publishes on success and returns the staff record with HTTP 201.
  Invalid inputs return 400, an oversized file or a full 200-item catalog
  returns 413, rate-limited requests return 429, and unavailable processing
  returns 503.
- `DELETE /:id` unpublishes a UUID, returning HTTP 204 even when it is already
  absent from the catalog. Existing messages and saved entries keep their
  references and normal access rules. Publishing and unpublishing are audited.

## Attachment retention

The media cleanup job runs at startup and hourly. Accounts without a
currently active subscription lose uploaded media and avatars once the
uploads reach 30 days of age. The same rule applies to existing uploads.
A storage quota override does not count as a subscription. Unsent drafts
still have the existing 24-hour cleanup.

History, reply previews, Socket.IO messages and full message responses
retain the attachment metadata with nullable ISO 8601 `expiredAt`.
`GET /api/v1/files/:id/content` returns 410 for an expired attachment the
caller is authorized to see. Access to hidden attachments still returns
404. Storage usage and quota checks omit expired files, as do shared media
counts and category results. Forwarding an entire message keeps deleted
attachment placeholders without copying bytes. Forwarding a specific
deleted photo returns 404, and a new reply targeting that photo returns 400.
See the [Socket.IO reference](../backend/src/documentation/socket-io.md).

## Support tickets

The app's JWT routes use `/api/v1/support/tickets`. List requests return
`{ data, total }` in pages of 25 by default. Submitting a ticket returns
`{ id }` and accepts a required `topic` and `description`. Topics are
`SITE_ISSUE`, `BUG`, `SUGGESTION`, `FEEDBACK` and `USER_REPORT`. Existing
JSON clients may still submit the legacy `subject` field. Fetch a ticket at
`/:id` and add a follow-up at `/:id/messages`. Follow-ups require text, an
image, or both. Use multipart `file` for one optional JPEG, PNG or WebP
up to 5 MiB. The server validates and converts it to WebP. Retrieve its
binary content at `/:id/messages/:messageId/image`. The app can only list,
read, or add messages to the signed-in account's tickets. Access to another
account's detail, messages, or images returns 404.

Staff use the corresponding paths under `/api/v1/admin/tickets` with the
staff bearer token. List, detail and image reads require `tickets.read`.
Staff replies and `PATCH /:id` require `tickets.write`. Status values are
`open`, `review`, and `closed`. A closed ticket returns 409 on a reply.
Reopening restores the ability to reply. Staff can still use the legacy
`{ resolved: boolean }` PATCH payload. Subject is fixed after creation.
The thread uses HTTP only, with a 60-second refresh while visible.
