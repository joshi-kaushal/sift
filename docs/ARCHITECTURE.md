# Proposed architecture

The default build uses an in-memory adapter. The separate linked preview uses authenticated REST, a browser response stream and a private gateway WebSocket. The [decision log](DECISIONS.md) records the reasoning and the [Phase 0 report](PHASE-0.md) identifies evidence gaps. The production topology and signed webhooks below remain proposals.

## Browser access

A public `POST /api/link/login` with both factors may request `trust: true`. New logins rotate the cookie. Only trusted sessions are restored after a restart. The server keeps the absolute expiry and token hash in a [private snapshot](SECURITY.md#trusted-browsers) and recreates empty permissions on startup. Authenticated `GET /api/link/browsers` lists opaque management IDs, expiry and which browser is current. `POST /api/link/browsers/revoke` removes one other trusted browser by management ID, closes its streams and removes its grants. Use sign-out for this browser.

## Implemented chat snapshots

The owner opens the inbox explicitly on first use. Returning trusted browsers can reopen Personal directly. The app fetches `GET /api/link/personal?offset=0` and posts the selected ID and optional cursor to `/api/link/history` to keep identifiers out of URLs. Both require an active owner session and connected device. The adapter uses GET for paged reads and a read-only filtered POST for specific saved chats. It requests merged identifiers, disables history media downloads and returns an allowlist of fields. No second archive is created.

The overview accepts `scope=Personal` by default. Only `All` and `Groups` include group summaries. All scopes request group refresh signals for the tab badges. The response includes aggregate counts of distinct personal and group chats with fresh arrivals across the bounded activity map, independent of paging and search. The server checks group IDs against previously listed chats for that browser before returning history. The text route accepts listed and opened personal or group chats. Attachment sends require the same access. Missing message previews have no activity timestamp. Profile thumbnails use [session-specific URLs](SECURITY.md#data-handling) kept on the server.

Each page covers up to 30 raw records. The history cursor combines an inclusive timestamp with the number of raw records already consumed at that second. Merge by message ID and preserve the scroll position. This assumes stable gateway ordering within the second. Concurrent changes can still shift offsets. Manual refresh resets paging. Do not treat this snapshot as an event stream.

## Searching messages

Sidebar typing filters names locally. Explicit message search fetches the paged All overview, limited to the inbox or archive selected by the owner. The browser posts the term and up to three listed chat IDs with optional history cursors to `/api/link/search`. Use the same verified merged history path without registering media, opening the chat, granting action targets or sending reads. Validate the browser session again before returning match excerpts, message IDs, timestamps and cursors. A failed history page leaves an explicit gap.

Each search step scans up to 30 pages, stopping early after a batch brings the step to 50 or more hits. Prioritize recent chats, keep older cursors for subsequent batches and deduplicate by chat and message ID. A changed query discards pending work. Selecting a hit opens the normal thread in passive search mode, loading earlier pages up to the observed depth. A changed or missing target can become unavailable.

## Chat organization

The signed-in browser posts an exact listed chat ID, one setting and the desired boolean to `/api/link/organize`. This requires no history request. Recheck the device and browser before saving. Only count distinct unmuted, unarchived chats toward tab totals. Changing preferences never clears arrivals. Other browsers pick up changes on their next overview refresh. A changed revision invalidates older merged pages.

Supplement page zero with up to ten missing pins in the active scope using the gateway's read-only `POST /api/default/chats/overview` with a filtered ID list. Reject extra rows. Preserve the raw paging cursor even when hiding archived records. A failed pin lookup leaves recent chats usable. With `archived=true`, page through batches of 30 saved IDs for the selected scope and fetch only those summaries. Never copy messages or names to the preference store.

## Starting a personal chat

Opening **New chat** requests `GET /api/link/contacts?offset=0`. Read up to 200 raw GOWS contacts per page in ID order. Advance by raw rows even when filtering leaves no matches. Load up to ten pages per user request. Search in the open picker and merge pages by personal address. Only phone-based addresses supply a phone number.

`POST /api/link/contact` accepts one contact ID previously returned to this login. Prefer the exact listed chat, then a verified linked ID and phone pairing. On a missing mapping keep the selected address. Register the result as listed and open the regular merged history. An empty first page still opens the conversation. A failed request grants no new send access. Selecting a person creates no remote chat and adds no placeholder to the inbox. The first confirmed send updates or inserts its chat row by ID.

## Implemented updates and replies

While Personal is open, the browser fetches `GET /api/link/changes?groups=true` with the same owner cookie and request header as other private routes. Each stream opens a server-side [WAHA WebSocket](https://waha.devlike.pro/docs/how-to/events/) subscribed to message, edit and revocation events on the default session. Validate the envelope, record supported changes in bounded memory and discard raw payloads. The browser receives only ready, refresh, group and heartbeat lines. It coalesces signals for 300 ms, retries a lost stream after five seconds, and rechecks the first overview and active history pages after reconnect and every 30 seconds. Older loaded data can lag. A gap larger than a page may require loading earlier messages again.

`POST /api/link/text` accepts a personal or group chat ID, text, UUID and optional `replyTo` message ID. The session must have listed and opened that chat. The server reserves an ID with `GET /api/default/new-message-id`, rechecks authorization and calls [sendText](https://waha.devlike.pro/docs/how-to/send-messages/) once with URL previews off. The in-memory operation map holds only IDs and expiry times. Reject reuse of an operation ID during its eight-hour window. Correlate outgoing history by the actual returned message ID or the preallocated token in a recognized serialized ID within the same chat. Do not use text or time as identity. Unknown IDs leave the operation unresolved. API restart clears the map. Unlink clears it and revokes browser sessions.

The server checks the optional target against eligible messages already returned to the same session and conversation. It passes that exact ID as `reply_to`. The browser keeps a short excerpt alongside the draft, transfers it to the pending send and preserves the original target on manual resend. For synced messages, the adapter extracts up to 240 characters of quoted text. For media, show an attachment label or an excerpt of the matching row. Display a name only when the gateway’s quote token and media flag identify a unique original on that history page. Otherwise use “Quoted message”. Never expand the quoted media.

After opening a listed group, POST its ID to `/api/link/group`. Validate the exact group and expose its name, description, posting rule and participant directory. Match the current account by phone or linked ID. Use a verified gateway mapping if necessary. Listen for group joins, departures, updates and participant events. A coalesced `group` signal, reconnect, manual refresh or 30-second fallback refreshes the active directory.

Recheck membership and posting rules before dispatch. A group text may include up to 20 unique, selected other members with corresponding visible @number tokens. Keep the selection with the in-memory chat draft and pending text. Resolve supported incoming mention metadata against the directory. Group media uses the existing on-demand loaders and upload limits.

A group history key includes direction, group, token and participant. GOWS puts the group in `from` and the participant in `to` even on outgoing messages. Resolve this consistently for previews, history and live events. Confirm the serialized outgoing group key before displaying a sent group row. Require a group send acknowledgement to match the outgoing direction, exact destination and reserved token, with a valid participant. Reconcile a lost response using the same group and outgoing token. For a group quote, also require any supplied participant to match the original before attributing the excerpt. A missing match leaves the author unknown.

## New arrivals and acknowledgements

After an authenticated session check confirms the linked account, keep one additional private gateway socket for `message.any` and `message.revoked`. It records validated incoming IDs and removes revoked ones. The activity map deduplicates events across the tracker, open inboxes and optional push. Browser closure leaves the tracker running. Retry a dropped connection after five seconds. Account changes and unlink stop it, cancel retries and clear prior activity. History cannot reconstruct missed events.

For an outgoing `message.ack` with an explicit read or played status, also check the gateway’s mapping for the event address. Apply that status only to the same outgoing token under the confirmed alternate address. Concurrent events for one peer share a pending lookup. Ignore late results after expiry or unlink. A read on a later text never promotes earlier texts. The incoming read preference does not affect this path.

The adapter also subscribes to `message.ack` and retains status by exact message ID. A late acknowledgement cannot downgrade a confirmed delivery or read. Unknown or inconsistent gateway codes provide no new evidence. Use the same status mapping for outgoing personal previews, history and send responses. An incoming message event with a validated sender and serialized ID contributes once to `newInSift`. The ID in a merged history row can associate a phone identifier with a linked ID. Keep WhatsApp's `unread` field absent when unavailable.

The connected session response carries both account-wide read switches. A signed-in browser can update one via `POST /api/link/reads`. Persist before returning the new pair. Other windows pick up changes on the next session check. The server enforces the latest saved choice even when another browser still shows an older value.

Before loading the newest history page, capture the chat’s local arrival count and the current in-memory arrival sequence. The browser can load up to ten pages total to find the first new message. Repeated cursors, errors and history gaps can leave a partial count. Keep the newest snapshot when prepending history.

After 600 ms of stable focus at the end of the newest message, the browser sends `POST /api/link/viewed` with the chat ID, newest ID, fully visible incoming IDs, an optional arrival sequence and a receipts flag. Require an opened chat, recheck login and device, and fetch fresh history. Reject stale or unknown targets. Clear local arrivals in that chat through the captured sequence. An empty target list requires a sequence and receipts off. When both the request and the saved switch allow it, submit eligible text IDs once in a nonempty `messageIds` array to `sendSeen`. Verify the group, direction and participant in group message keys. Exclude attachments, played receipts and chat-wide updates.

## Message actions

`POST /api/link/action` accepts a selected action, chat and message IDs, expected display text and a fresh operation UUID. Edits include replacement text. Each forward request includes one other listed destination. The browser confirms up to five at once and sends one request per chat with a separate operation ID. Verify the source grant and session, check the destination history without granting access, recheck group posting permissions and fetch the exact source with media disabled. Recheck ownership, kind, text, serialized ID and authorization. Forwarding requires the actual stored version to agree with the visible version. Dispatch once using the installed [gateway contract](PHASE-0.md#unpaired-checks).

Validate outgoing acknowledgements against the destination. Forwarding also requires the reserved token. Never use an edit or revoke acknowledgement as a replacement message ID. Use the original ID to update the bubble. A successful action signals a refresh to open browsers. A lost response leaves the result uncertain.

Use the event's direction, peer and group participant together with the original token to apply supported phone changes to refreshed history and previews. Deletion takes precedence over late edits. Incomplete and ambiguous events only trigger a refresh. Older loaded pages may need reopening. There is no durable edit log.

## Photos and reactions

History requests keep `downloadMedia=false`. For listed personal and group chats, the adapter registers a photo loader for each eligible row. If the message already contains a small JPEG thumbnail, history includes the validated preview and its dimensions. The browser reserves space before decoding it. A missing or broken thumbnail leaves the **View photo** button available. The overview never includes the attachment preview.

Only a tap posts the chat and message IDs to `/api/link/photo`. The server checks session access, requests that one message with media enabled and verifies the private file against the original [metadata](SECURITY.md#data-handling). The browser opens the image in a modal and cancels its request on close.

The private socket subscribes to `message.reaction`. For groups, validate the group on both event and target. Track other participants independently by actor ID. For the owner's own messages, allow a reversed direction only with the same group, token and a verified owner address. Reject group write acknowledgements from a different group or direction.

For personal chats, require the event ID to agree with the chat and actor direction. For an incoming event whose target references the other side of that chat, invert the target direction from the reacting phone’s perspective. Always use the event chat for routing. Match the token and direction within the serialized or merged history peer only. Track each actor independently. Preserve empty reactions as removal records and ignore older timestamps. Distinct events in the same second use arrival order. No new message or read request is created by a reaction.

An event can arrive under a linked ID even when both the thread and message use a phone address. After storing the direct match, query the private gateway for the event peer’s other identifier. Require a valid pair that includes the requested peer before associating the same change with that address. Ignore a late result if the change has been replaced, expired or cleared. A failed lookup leaves direct matches available. Never match on a token alone.

`POST /api/link/reaction` requires a previously returned history item or a confirmed send from this session and a new operation UUID. Send the exact serialized message ID with an allowed emoji or an empty string to [WAHA’s reaction endpoint](https://waha.devlike.pro/docs/how-to/send-messages/#add-a-reaction) using PUT. Record the owner’s reaction after a successful response containing an ID. Prevent overlapping writes to the same message and reuse of the same operation ID. A missing response leaves the outcome uncertain.

The linked adapter binds the reaction cache to the validated account from the existing connected session check. It records confirmed writes under the original message address and the verified chat address when they differ. Incoming aliases still require the gateway mapping. A private snapshot is replaced atomically on change. History joins the latest unexpired observation for each actor without replaying any gateway action. The snapshot is independent of operation IDs, delivery state, read activity and browser sessions.

## Attachments

`POST /api/link/attachment` receives a multipart file and JSON metadata. Validate the recipient, optional quote and session exactly as for text. Use the shared operation registry and reserve an ID before dispatch. Forward only validated bytes as inline base64 to the fixed image, video, file or voice endpoint. The API waits up to 90 seconds for that gateway call. A media response may carry only the serialized outgoing ID. Use that ID and the reserved token to reconcile the bubble in the same chat. Never issue a second send to recover a missing response.

Only recordings use `voice: true` with an empty caption and a fixed filename. Check the WebM, Ogg or MP4 container and audio markers before calling `sendVoice` with `convert: true`. WAHA converts to Ogg/Opus. Identify synced voice notes by the audio message's push-to-talk flag and accept the gateway's `.oga` suffix for verified Ogg voice messages.

`POST /api/link/file` uses the same bounded per-login history grants as the photo route. The browser receives a filename, MIME type and size before opening a supported item. On explicit open, recheck gateway metadata and integrity, then release the browser blob URL when the viewer closes. Downloads remain sensitive on the owner's device.

## Runtime and ownership

```text
Owner's browsers ── HTTPS REST + WSS ──► sift-api ── private HTTP ──► sift-gateway
   sift-web                                 ▲                         WAHA / GOWS
                                            └── signed webhooks ───────────┘   ↕
                                                                          WhatsApp
                                                                              ↕
                                                                       Primary phone
```

| Workspace | Responsibility |
| --- | --- |
| `apps/web` · sift-web | React, TypeScript, Vite, Tailwind CSS, shadcn/ui, Lucide and PWA shell. Own focus, navigation, in-memory drafts and optimistic rendering. |
| `apps/api` · sift-api | Node.js, TypeScript and Express. Authenticate browsers, serve REST, authorize WebSockets, validate webhooks and coordinate reconciliation. |
| `packages/whatsapp-adapter` | Server-only boundary for the WAHA implementation. Validate gateway payloads, translate errors and normalize IDs, capability differences, events and media. |
| `packages/shared` | Browser-safe types and runtime schemas shared by web and API. No raw WAHA types, secrets or server configuration. |
| `infrastructure/docker` and `compose.link.yaml` / `render.yaml` | Container builds (including the quiet-log gateway wrapper), private networking, health checks and persistent mounts. WAHA runs as sift-gateway. |

Use npm workspaces and a modular API. WAHA owns linked credentials and its message store. Add SQLite only for demonstrated application-specific needs such as revocable session records. Use local files or Docker volumes for transient media. Keep PostgreSQL, Redis, Kafka, RabbitMQ, Kubernetes and additional services out of the MVP.

## Sift contracts

These are candidate browser-facing routes. Map each through the adapter after checking the installed WAHA schema. Validate requests, responses and events at runtime.

| Area | Proposed API |
| --- | --- |
| Health and owner access | `GET /api/health` returns minimal status. Separate Sift sign-in, session listing and revocation from device management. |
| Linked device | `GET /api/session`, `POST /api/session/start`, `GET /api/session/qr`, `POST /api/session/logout` (unlink). |
| People | `GET /api/contacts`, `GET /api/contacts/:id`, `GET /api/chats/:id/participants`. |
| Threads | `GET /api/chats`, `GET /api/chats/:id`, `GET /api/chats/:id/messages`, `POST /api/chats/:id/read` with the seen IDs. |
| Send | `POST /api/messages/{text,image,video,voice,file}` with a client operation ID and destination. |
| Actions | `POST /api/messages/:id/reaction`, `PATCH /api/messages/:id`, `DELETE /api/messages/:id`. Preserve chat context when resolving message IDs. |
| Media | `GET /api/media/:id` streams an authorized attachment via the API. |

Model Chat, Contact, Message, MessageStatus, MessageType, Attachment, GroupParticipant, Session, ConnectionStatus and IncomingEvent as needed. Distinguish absent metadata from zero, false or empty. Keep IDs opaque across all layers. Treat the linked session, Sift login and browser socket as separate states.

## Synchronization

1. Fetch snapshots over REST. Subscribe to authenticated normalized events over WebSocket. Buffer arrivals during snapshot loading, merge by identity and recheck the newest page to cover gaps.
2. Verify the raw webhook signature before parsing. Validate the envelope and session. Filter Status, including group Status, and other excluded content from live events, history and overview previews before calculating ordering, counts or notifications.
3. Normalize `session.status`, `connection.changed`, `chat.created`, `chat.updated`, `contact.updated` and `message.{received,sent,updated,deleted,reaction,status}`. These are Sift concepts. Multiple gateway events may describe one change.
4. Deduplicate transport deliveries and merge messages by account, chat and stable message identity. Keep a deterministic tie-breaker for equal timestamps. Merge edits and reactions by target, protect deletions from stale snapshots and refetch when event order is ambiguous.
5. After reconnect refresh session, summaries and active history. Reconcile missed changes before declaring the view current. Never infer success from a reconnected socket.

## Failure scenarios

| Inject | Expected result |
| --- | --- |
| A phone echo arrives before the REST response | Reconcile the pending send using reliable identifiers. Show one confirmed message. Text and time alone cannot establish identity. |
| REST times out after the gateway accepted a send | Show “Delivery unknown”, refresh history and wait for correlated evidence. Never replay on reconnect. Explicit resend warns and creates a new operation. |
| Two identical texts are sent deliberately | Preserve both distinct IDs. A late delivered event cannot downgrade a read status. |
| A newer message arrives between visibility check and read request | Target only seen incoming IDs captured while focused at the latest message. Suppress the write if safe targeting is unavailable. |
| Page offsets shift while scrolling up | Merge overlapping results, preserve the visible anchor and check the boundary again. Treat missing history separately from request failure. |
| An edit or delete precedes its target | Resolve by target ID or refetch. A stale page cannot resurrect deleted content. |
| A group Status is the latest item in an overview | Use the last eligible message when available. Omit unknown preview or activity rather than revealing the post or moving the chat to the top. |

## Phone pairing

The owner-only same-origin `POST /api/link/phone-code` accepts international digits and a required spare-account acknowledgement. Check for scan state inside the device change lock before calling `POST /api/default/auth/request-code` with phoneNumber alone. Never request SMS, voice or an automatic retry. Limit attempts in memory across logins to one per minute and three in 15 minutes. Recheck authorization before returning eight validated characters with no-store. The session poll detects successful linking.

## Optional Web Push

The authenticated `GET /api/link/notifications` returns settings, the public application key and a delivery error flag. A validated POST replaces or removes the current login’s registration. Up to 16 subscriptions share one additional server-side gateway connection. This connection uses the existing event parser and stops after the final subscription expires or is revoked. Browser refresh streams continue to carry hints only.

Coalesce incoming events for 650 ms and compare exact, recent message IDs with the latest merged chat overview. Skip old events, unverified identities, muted or archived Sift chats, revoked items and sessions with an open inbox stream. A missed event, slow overview or burst can leave an alert out. Keep no notification history. Request a 60-second provider TTL and avoid automatic retries. The worker requests silent display and focuses Sift or opens its root on click.

## Client updates

The linked server hashes the public entry HTML containing Vite’s asset names. The page and the owner and session responses carry the same build identifier. A mismatch shows a manual reload notice on the sign-in and device screens. This check uses no account data, adds no requests and never reloads the window automatically.

## Linked browser origins

The local profile allows localhost and optionally one [private HTTPS origin](SECURITY.md#private-https-origin). Only loopback can initialize a local owner. The [public profile](SECURITY.md#railway-public-sign-in) accepts exactly one HTTPS host and has no interactive owner setup. Require a passphrase and time-based code, serialize verification and persist the accepted counter before setting a host-only `__Host-sift` cookie. Match the request Host exactly and require the corresponding Origin on mutations. Ignore forwarded host headers. Require same-origin fetch metadata when supplied. Index server sessions by a hash of the origin and random cookie token.

## Conversation rendering and navigation

The gateway adapter derives opaque equality hints from the chat, source token, media kind and any verified group participant. The hints support navigation only. They never grant an action or authorize a fetch by ID. A user-selected quote looks for one eligible match in this chat, continuing through at most ten additional history pages and stopping on repeated cursors. Status and view-once replies remain labels. A reply created locally can use its known source ID.

Render fixed React elements for recognized formatting. Preserve the original text for sending, editing, copying and checking action preconditions. Group consecutive eligible photos visually while retaining an independent bubble per message. Window long histories in measured blocks and map mounted bubbles to logical indexes. A search result or quote target can mount its block before scrolling. Keep action and media authorization on the server.
