# Phase 0 · Gateway feasibility

**Reviewed 2026-12-15.** The pinned GOWS image passed offline startup, authentication and schema inspection in a clean builder. A spare device subsequently passed initial connection and read-only snapshot checks.

## Environment

The Windows x64 project directory was empty, including hidden files, with no Git repository. Local Git was initialized on `main` for this documentation baseline.

| Check | Observed |
| --- | --- |
| Host | Windows build 22631, PowerShell 7.6.11 |
| Host toolchain | Node.js 22.12.0 via nvm4w, npm 10.9.0, Git 2.45.2.windows.1 |
| Container tools | Docker CLI 29.1.2, Compose v2.40.3-desktop.1 |
| Docker engine | Docker Desktop Linux server 29.1.2 on linux/amd64 after recovery. |

The sandbox resolved Node 24.22.3 and could not resolve npm. Check the active shell before choosing a workspace runtime. These values describe the inspection machine only.

**Phase 1 follow-up, 2026-12-15.** A disk-full failure left damaged layers in Docker’s local storage. After recovery, the default Compose service `sift-api` built and passed its health check on loopback port 3110. The gateway stayed out of the default stack. The original cached WAHA filesystem contained a truncated `libicudata.so.72.1` and stopped with exit 143. The GOWS executable itself matched its official layer. A fresh isolated extraction of the same image succeeded.

## Selected image

[GitHub releases](https://github.com/devlikeapro/waha/releases) listed [2026.11.1](https://github.com/devlikeapro/waha/releases/tag/2026.11.1) as latest, released 2 December 2026. The release source resolved to `985aa2de9cadd2eb9320418b669da98ed69fba30`. [Docker Hub metadata](https://hub.docker.com/v2/repositories/devlikeapro/waha/tags/gows-2026.11.1) confirmed the following tag and top-level digest. Use this reference for the first Compose gateway profile and verify the target platform before deployment.

```text
devlikeapro/waha:gows-2026.11.1@sha256:21fe3a3be3f500764ab7705609ad045e147845726423e896a90f7ba4ca179b76
```

The [WAHA repository](https://github.com/devlikeapro/waha) declares Apache-2.0. [Core includes former Plus functionality](https://waha.devlike.pro/docs/how-to/waha-plus/) since 2026.6.1, including multimedia and storage. No paid tier is indicated for this scope. Review notices and bundled dependencies before redistributing images. Sift has its own [AGPL v3 license](../LICENSE).

## Engine comparison

The [engine matrix](https://waha.devlike.pro/docs/how-to/engines/) and rolling guides describe expected capabilities. Exact release source is stronger evidence for implementation details. Neither establishes successful delivery.

| Capability | GOWS · first choice | NOWEB · fallback |
| --- | --- | --- |
| Runtime | Browserless, based on [whatsmeow](https://github.com/tulir/whatsmeow). | Browserless, based on [Baileys](https://baileys.wiki/). |
| Initial history | [GOWS](https://waha.devlike.pro/docs/engines/gows/) defaults to requesting available history. Depth controls are experimental. | [NOWEB](https://waha.devlike.pro/docs/engines/noweb/) requires `config.noweb.store.enabled=true` for stored chats, contacts and history. Choose `config.noweb.store.fullSync` before pairing. Changing it later risks history loss. |
| Overview and paging | Per-chat history and overview documented. Summary lacks portable count, pin, mute and archive fields. | Both documented with store enabled. Verify metadata independently. |
| Sends and updates | Text, replies, receipts, edits, deletes, reactions, group messages and participant updates documented. | Similar advertised coverage. Payloads can differ. |
| Forward and archive | Source implements forwarding despite an ambiguous matrix entry. Archive controls unconfirmed. | Forwarding and archive actions listed. Verify remote changes by refetching. |
| Media | Image, video, file, voice and conversion routes listed. | Same categories listed. Validate formats and actual playback independently. |

Inspect the release's [overview mapping](https://github.com/devlikeapro/waha/blob/2026.11.1/src/core/engines/gows/session.gows.core.ts#L2759-L2852) and [forwarding method](https://github.com/devlikeapro/waha/blob/2026.11.1/src/core/engines/gows/session.gows.core.ts#L1429-L1465). A message pin is distinct from a pinned chat. Unknown counts stay absent. Unknown mute state suppresses notifications. Keep unverified actions unavailable.

## Configuration to validate

Proposed inputs before first pairing, grouped here for review. This is a partial configuration and omits credentials.

```dotenv
WHATSAPP_DEFAULT_ENGINE=GOWS
WAHA_PRINT_QR=False
WAHA_GOWS_DEVICE_REQUIRE_FULL_SYNC=false
WAHA_GOWS_DEVICE_HISTORY_SYNC_FULL_SYNC_DAYS_LIMIT=30
WAHA_GOWS_DEVICE_HISTORY_SYNC_RECENT_SYNC_DAYS_LIMIT=30
WAHA_GOWS_DEVICE_HISTORY_SYNC_INITIAL_SYNC_MAX_MESSAGES_PER_CHAT=100
WAHA_EVENTS_DOWNLOAD_MEDIA=false
WAHA_API_DOWNLOAD_MEDIA=false
```

- Mount private persistent storage at `/app/.sessions` per [storage guidance](https://waha.devlike.pro/docs/how-to/storages/). Verify which history survives recreation. Historical requests do not impose deletion deadlines.
- [Configuration](https://waha.devlike.pro/docs/how-to/config/) defaults to media downloads for both events and API results. Disable both. Fetch an authorized attachment with `downloadMedia=true` only when requested. A null media URL may indicate deferred download. Local media defaults to a 180-second lifetime. Verify expiry and re-fetch separately.
- [Chats](https://waha.devlike.pro/docs/how-to/chats/) documents `GET /api/{session}/chats/overview` and `GET /api/{session}/chats/{chatId}/messages`. Use limit, offset and timestamp filters where supported. Advance offsets by the requested page size even on a short page. Check overlapping boundaries during concurrent arrivals.
- [Events](https://waha.devlike.pro/docs/how-to/events/) documents `message.any` for incoming and own messages. Correlate phone and API sends with history and acknowledgements. Include edits, revocations, reactions, group changes and session status. The selected release can carry group Status in ordinary messages via `isGroupStatus`.
- [Sending](https://waha.devlike.pro/docs/how-to/send-messages/) documents `POST /api/sendSeen` with message IDs and participant context for groups. Prefer this over a broad thread update. For voice target Ogg/Opus, check browser output and test conversion where needed. Verify image encoding and video compatibility before enabling uploads.

## Installed contract · 2026-12-15

The pinned image started with networking disabled in a fresh BuildKit instance. The server reported `2026.11.1`, `GOWS`, `CORE`. Unauthenticated session listing returned 401. Authenticated listing returned 200 with zero sessions. Basic-authenticated `/-json` returned 200 with 176 paths. No temporary credentials appeared in captured startup logs. No QR or session creation was requested.

These mappings come from the installed OpenAPI schema. Only the server version, session list and schema were requested. The other routes require live validation.

| Sift operation | WAHA method and path | Adapter implications |
| --- | --- | --- |
| Inspect or manage device | `GET /api/sessions/{session}`, `POST /api/sessions`, `POST /api/sessions/{session}/start` or `/logout`, `GET /api/{session}/auth/qr` | Separate creation from starting an existing session. Avoid deprecated global start and logout routes. |
| List or resolve chats | `GET /api/{session}/chats/overview` with `ids`, `limit`, `offset` | The single-chat path advertises only DELETE. Resolve a chat through filtered overview. ChatSummary has no portable unread count. |
| Contacts and participants | `GET /api/contacts/all` with session query, `GET /api/{session}/contacts/{id}`, `GET /api/{session}/groups/{id}/participants` | Validate opaque IDs and participant shapes before exposing them. |
| History and media | `GET /api/{session}/chats/{chatId}/messages` and `GET /api/{session}/chats/{chatId}/messages/{messageId}` | Page with timestamp filters and offsets. Fetch individual media on demand with `downloadMedia`. The schema does not establish a generic file download route. |
| Text and reads | `POST /api/sendText`, `POST /api/sendSeen` | Supply session and chatId. Text supports optional id and reply_to. Explicitly send seen messageIds even though the schema allows omission. |
| Message actions | `PUT /api/reaction`, `POST /api/forwardMessage`, `PUT` or `DELETE /api/{session}/chats/{chatId}/messages/{messageId}` | Translate Sift's reaction POST and edit PATCH to PUT. Include chat context. Forwarding route presence alone does not prove engine support. |
| Uploads | `POST /api/sendImage`, `/api/sendFile`, `/api/sendVoice`, `/api/sendVideo` | Send session, chatId and file. Voice and video also require convert. |
| Events | `WAHAWebhookMessageAny` with WAMessage payload | Validate the envelope and filter isGroupStatus. Check phone echoes and acknowledgement timing using an approved test account. |

## Unpaired checks

**2026-12-22 · Railway rehearsal.** The cached upstream image again stopped with exit 143. Its GOWS process exited with a bus error. The local ICU library was 12,582,912 bytes versus 31,262,256 in the [clean local extraction](DECISIONS.md#d12--isolate-the-spare-account-link). The GOWS executable matched the archived layer. On an internal Docker network the clean extraction reported GOWS, denied unsigned access, returned an empty signed session list and hid the schema endpoint. The app adapter received a WebSocket pong using the simulated Railway service name. No real session was mounted or created. See [reproduction steps](RAILWAY.md).

**2026-12-17 · Edit, revoke and forward.** The installed GOWS 2026.11.1 controller uses PUT and DELETE on the individual message path and POST on `forwardMessage`. An in-memory client intercepted personal and group operations in the installed engine. The edit builder used the original token, destination and disabled link previews. Delete used RevokeMessage and supplied the group sender. The native forward builder preserved the reserved ID and destination and passed the original token with the forward flag. Its source lookup and the single-message GET both use the token. Sift therefore compares the complete returned ID before dispatch. The edit and revoke responses contain serialized outgoing IDs that can differ from the original. No live WhatsApp write was made. Phone-side effects and timing restrictions remain unverified.

**2026-12-17 · Chat organization.** The installed GOWS 2026.11.1 `toWAChat` projects ID, name and timestamp. The overview adds the picture and latest message. No chat pin, archive or mute state survives this projection. The archive and unarchive handlers delegate to inherited methods that throw `NotImplementedByEngineError`. The pin routes concern messages. The installed overview controller accepts a read-only POST with pagination and an ID filter. An intercepted fictional GetChats request carried both test IDs and the requested limit. No live WhatsApp state was requested or changed in this probe. Exact lookup behavior for merged addresses remains a phone check.

**2026-12-17 · Group details, events and actions.** The installed GOWS 2026.11.1 group handler returns the decoded group object for `GET /api/{session}/groups/{id}`. The implementation uses `IsAnnounce` for admin-only posting. Its participant converter reads addresses and role flags. The update converter exposes a group ID. The private socket supports `group.v2.join`, `group.v2.leave`, `group.v2.update` and `group.v2.participants`.

A fictional client intercepted the pinned text and reaction builders. The quoted group text preserved its group, reserved token and one selected mention with link previews off. A reaction preserved the target token, group and sender. Its acknowledgement included the outgoing group and participant. Offline tests exercised alternate IDs, permission changes, mentions, reaction removals, restricted media and file acknowledgement matching. These checks used no real group. Actual roster fields, phone notifications, event timing and media round trips still need the [combined phone check](../plan.md#group-phone-checks).

**2026-12-17 · Group text.** The installed text request accepts a reserved ID, destination, text and optional reply target. A fictional client intercepted three GOWS requests for a group. Plain text and quotes of both an incoming and outgoing group message preserved the destination and token. Quoted requests carried the original stanza token. The response builder returned a serialized outgoing ID including the group and sender, with raw data and no required timestamp. No mentions or URL previews were requested. Restricted posting and phone-side rendering remain unverified.

**2026-12-22 · Named audio downloads.** The installed GOWS media manager uses `mime-types` for the cache extension and local storage uses the message token and that extension. The installed package maps `audio/mpeg` to `.mpga` and `audio/ogg` to `.oga`. It resolves a WAV filename to `audio/wave`. A synthetic MP3 reproduced the rejected download before the fix. Afterward the adapter returned verified bytes for MP3, Ogg and WAV fixtures, and Chrome advanced playback of a synthetic MP3 in a simulated linked inbox. The owner confirmed playback of existing and new Android voice notes. After the fix, the owner also confirmed the original named attachment reopened in Sift. The file format was not recorded.

**2026-12-17 · Voice notes.** The installed voice request schema accepts a binary file, optional reply target and required conversion flag. Generated WebM/Opus, Ogg/Opus and MP4/AAC tones passed the pinned GOWS audio builder with a stub client. All produced Ogg/Opus, duration, reserved ID and quote target. Waveform data varied by sample. The installed media manager resolves the voice MIME to `.oga`. Chrome recordings made with an oscillator passed the Sift adapter for WebM and MP4. No real microphone, phone delivery or playback on a linked device was tested.

1. Confirm Docker server availability. Resolve the pinned manifest for the host architecture. Start only the isolated, authenticated gateway with a disposable empty volume, no public port and no WhatsApp session.
2. From the private network inspect the running version and [Swagger document at `/-json`](https://waha.devlike.pro/docs/how-to/swagger/). Record image digest, engine and schema differences. Check authentication on private data routes. Keep Swagger private.
3. Map the [candidate Sift routes](ARCHITECTURE.md#sift-contracts) to actual methods, paths, body shapes, errors, identifiers and event schemas. Check [session lifecycle](https://waha.devlike.pro/docs/how-to/sessions/), QR, contacts, groups, history, reads, actions and media. Exercise schema validators with synthetic inputs.
4. Check logs for secret exposure. Stop before creating a linked session or requesting a QR. Document any gaps and resolve them before relying on the relevant behavior.

## Secondary-account checks

**2026-12-17 · Personal quote eligibility and counts.** The linked adapter previously flagged recent sent texts as quotable and excluded sent attachments. A metadata-only recheck after rebuilding confirmed both now have quote permission. The owner’s text-only symptom was not independently reproduced. No messages or media were sent or downloaded. The installed GOWS serializer includes the sender in group message IDs. Group badge behavior was tested with fictional events. Live group totals and native quote delivery still need confirmation.

**2026-12-17 · Personal attachments.** The installed controller and request models accept binary data, MIME type, filename, caption and optional reply target on image, video and file sends. The installed GOWS media builder reads a supplied ID even though the media request schemas omit it. A stubbed client verified that synthetic JPEG, MP4 and text file bytes, captions and IDs reached the builder output. The response can contain just the serialized ID and raw data. Verify ID preservation across the actual HTTP and WhatsApp path separately. Never retry a missing acknowledgement.

Generated JPEG, PNG, MP4, MOV, WebM, WAV, MP3, M4A, FLAC, OGG and Opus samples passed the adapter format checks. Chrome and simulated gateway tests used fictional attachments. No actual attachment was sent to WhatsApp or retrieved from a contact in these checks.

**2026-12-16 · First outgoing receipts.** The owner confirmed sending from New chat and that Message info on the spare phone still showed Delivered for the first text. Merged history, unmerged history and the single-message route agreed. The next text had a separate Read acknowledgement. There is no evidence that the first read event reached Sift. Separately, the installed GOWS receipt builder produced one outgoing event per ID for a fictional two-message read. A simulated socket test showed the previous exact-ID match missed an explicit read under the other verified address. The updated adapter applies the event to that message alone.

**2026-12-16 · Saved contacts.** The installed controller and DTO for `GET /api/contacts/all` accept a session, limit, offset, sort field and order. GOWS maps `id`, `name` and `pushname` separately. A bounded read-only check on the spare account verified ID ordering and offset paging, a saved personal name with a phone address, an existing chat match and a successful empty merged history for a different saved contact. The deployed Sift contacts route returned 401 when signed out. The first send in the automated suite was simulated.

**2026-12-16 · Reaction persistence.** A bounded spare-account history sample exposed no reaction fields. The existing session list returned a connected default device with a valid personal `me.id`. The adapter uses that identifier privately to scope D21. A fictional test reproduced loss when recreating the live adapter and when refreshing a merged message under the thread address. Both checks now pass. A separate process in the rebuilt container read a fictional encrypted cache from an isolated test path. Signed-out localhost access returned 401. Live phone verification of restored reactions remains open.

**2026-12-16 · Quoted replies.** The installed `MessageTextRequest` schema includes the optional `reply_to` field. Using a fictional session and a stubbed in-memory client, the pinned GOWS request builder extracted the original token from a serialized ID. The installed quote parser returned the expected ID, body and media flag for a synthetic extended text. A bounded metadata-only check found no quoted messages in the linked sample. The owner confirmed quoting in Sift. Confirm both directions against the phone separately.

**2026-12-16 · Inline photos and reaction confirmation.** The owner confirmed that reactions worked after the mixed identifier fix. With media downloads disabled, a personal history response included a small JPEG in `_data.Message.imageMessage.JPEGThumbnail`. The running adapter returned a validated preview for an eligible photo and no attachment previews in the overview. The device remained connected after restarting both services. The read-only check excluded original photo requests and returned only boolean results. Preview rendering and the broken-image fallback were checked in Chrome using fictional data.

**2026-12-16 · Mixed reaction identifiers.** The owner reported reactions appearing on older sent messages but missing on newer sends and received messages. A live, read-only check reproduced the failure on a sent message. The reaction actor’s linked ID differed from both the message peer and the merged thread address. The target token matched and the previous adapter left the bubble undecorated. The pinned controller exposes `GET /api/{session}/lids/{lid}` and `GET /api/{session}/lids/pn/{phoneNumber}`. Both returned the same validated pair on the spare account. An isolated in-memory replay using that pair and fictional events attached reactions to both sent and received history after the change. This check did not send a reaction to WhatsApp. Fresh events in the updated browser and reaction delivery from Sift still need a live check.

**2026-12-16 · Gateway recovery.** After both local containers stopped, starting the existing gateway with its original storage returned the default spare session to WORKING without a new scan. This verifies a container restart. Restoring a backup or replacing the gateway remains untested.

**2026-12-16 · Read-only status checks.** Neither the raw chat list, the overview nor its embedded chat records exposed a usable unread count in the sample. Personal outgoing history included DEVICE and READ acknowledgement pairs consistent with the [WAHA event reference](https://waha.devlike.pro/docs/how-to/events/). Sampled incoming text IDs matched their raw senders even where the merged chat ID differed. The [pinned GOWS implementation](https://github.com/devlikeapro/waha/blob/985aa2de9cadd2eb9320418b669da98ed69fba30/src/core/engines/gows/session.gows.core.ts#L1627-L1652) constructs targeted read requests from incoming message keys. The installed schema uses `messageIds` for [sendSeen](https://waha.devlike.pro/docs/how-to/send-messages/). No real receipt was sent during development. Verify phone-side effects separately.

**2026-12-18 · Group read targets.** The isolated pinned image exposed `messageIds`, `participant` and `type` for `POST /api/sendSeen`. With fictional serialized keys from two senders and one outgoing text, the installed GOWS handler issued two distinct sender-specific calls to a stub MarkRead client and skipped the outgoing text. No network or account was attached. Phone unread state and participant visibility still need a live check.

**2026-12-16 · Reaction follow-up.** The owner confirmed real photo viewing and reproduced missing reactions by changing a reaction from another phone. A temporary check compared identifiers in memory and reported only match flags. For incoming reactions, the event actor matched the chat and the target token matched a sent message. The target direction and peer were from the reacting phone’s perspective. The previous exact ID check discarded it. The pinned GOWS event builder uses the reaction key directly. The adapter now converts this case before matching the personal history item.

The installed controller and request schema use [PUT /api/reaction](https://waha.devlike.pro/docs/how-to/send-messages/#add-a-reaction) with session, messageId and reaction. The engine derives the recipient and sender from the exact serialized message ID, then returns an ID. An empty string requests removal. Automated send and removal checks use a simulated gateway. Verify live UI and phone round trips separately. The owner reported no visible read receipts with the account preference off. Leave the cause open for a later investigation.

**2026-12-16 · Photos and reactions.** The installed single-message route accepts `downloadMedia`. The pinned GOWS implementation resolves the message token without checking the chat. Its local file store uses the session and token in the path under `/api/files`. Verified the default local file origin and 180-second expiry configuration. A spare-account history sample included eligible image metadata and a matching single-message ID with downloads off. The updated adapter offered a photo. A signed-out Chrome request to the running app returned 401 with `no-store`. No private image bytes were requested during this check. The owner later confirmed a real photo opened. Check expiry and cleanup separately.

GOWS skips reaction rows in history. The installed event DTO and [WAHA reaction reference](https://waha.devlike.pro/docs/how-to/events/#messagereaction) describe the target message ID and reaction text. The updated event connection received a pong. Addition, replacement and removal are simulated checks. Verify a real event, merged identifiers and reconnect gaps separately. The owner has read receipts disabled on the spare account, so phone-side receipt propagation remains unverified.

**2026-12-16 · Owner verification.** The owner sent a real personal message through Sift and received a reply without refreshing. A photo attachment was unavailable and a reaction to an outgoing message was absent in that build. This supersedes the earlier send-verification gap for the basic exchange only.

**2026-12-16 · History and metadata.** A small sample included one-message and multi-message gateway histories. No sampled multi-message result collapsed to one message in Sift. This does not establish WhatsApp's full history depth for any particular thread. The summary contained names, a supported profile image host and incoming display-name metadata. No group appeared in the first page sampled. Group evidence remains synthetic.

**2026-12-16 · GOWS 2026.11.1.** The installed schema advertises `GET /api/{session}/new-message-id` and an optional pre-generated ID on `POST /api/sendText`. The live generator returned a usable unused token. An outgoing history sample included serialized message identifiers whose peer differed from the merged chat's canonical ID. The [event socket](https://waha.devlike.pro/docs/how-to/events/) upgraded with header authentication but immediately closed with code 1008. With private query authentication the deployed adapter received a pong and remained open through a 23-second check. Signed-out access to the update stream and text route returned 401. No real send was performed. Actual event timing, message ID round-trip and phone-side delivery remain unverified.

**2026-12-15 · GOWS 2026.11.1, local filesystem copy of the pinned release.** The owner observed a successful scan. The adapter confirmed the connection before and after replacing the Sift app container. The gateway stayed running. The overview returned personal rows with names sometimes absent. The history endpoint accepted descending timestamp order, an inclusive timestamp filter and offset with media downloads disabled. A sample yielded ordered history and a second page with an advancing cursor and no repeated IDs. Only test outcomes and field types were inspected. No real send, read update, media download or gateway restart was tested. Matching the phone and proving stability during concurrent changes remain open.

Only with explicit approval and a secondary test account. Record version, case, expected result, observed result and pass or failure. Keep payloads and real identifiers out of evidence.

- Pair privately, compare available history against known recent messages, then restart and recreate the gateway with the same volume. Verify recovery without rescanning.
- Exchange personal and group messages from phone and browser. Observe event IDs, acknowledgement order, phone echoes, edits, reactions and deletion. Verify Status exclusion in snapshots and events.
- Check same-second paging, focused reads with concurrent arrivals, unread accuracy, mute, archive and pin semantics. Repeat after a network gap. Confirm no automatic resend.
- Round-trip captioned images, video, documents and voice. Check conversion, playback, delayed downloads, expired content and temporary-file cleanup.
- Exercise disconnection, recovery, phone-side revocation and explicit unlink. Confirm browser logout leaves the linked device intact. Stop on account restrictions.

## Group history and sticker checks

On 2026-12-18 two fictional messages passed through the installed GOWS serializer. For both directions, `from` was the group and `to` was the participant. The serialized ID matched the direction, group, token and sender. The media processor recognized `stickerMessage` as WebP. The download still uses the existing single-message endpoint. File download and switching conversations were tested with fictional data.

## Phone-number pairing

**Owner verification · 2026-12-18.** The owner reported successful phone-number pairing on the spare account. Recovery after a gateway restart remains unverified.

The preview returned to scan after a gateway restart and later reported FAILED. Its cause is unknown. The installed OpenAPI documents `POST /api/sessions/{session}/restart`. The installed manager assigns, stops and starts the existing session under a lock. No logout or deletion is requested. Sift offers manual retry only for a failed session. Recovery was tested with a fake gateway.

**2026-12-18 · Installed code inspection only.** [WhatsApp describes an eight-character pairing flow](https://faq.whatsapp.com/1324084875126592). In the installed GOWS image, the auth controller exposes POST request-code. The implementation in dist/core/engines/gows/session.gows.core.js requires SCAN_QR_CODE and passes the supplied number to its pairing client. It also passes the returned code to an info-level logger. The local Compose configuration sets gateway and HTTP logging to error and disables container log collection. No pairing code was requested or observed.

**Simulated gateway check.** The pinned OpenAPI specifies `POST /api/{session}/auth/request-code`, an international phoneNumber string, an optional method and a 201 response without a documented body schema. Omit method for web pairing. The installed GOWS method returned a code object when exercised with a synthetic session and a fake gRPC client. Its Pino logger wrote zero entries to an in-memory counter at the configured error level and one entry at info level. This check did not exercise HTTP request logging, the separate Go process or real pairing.

**Preview verification.** The running gateway has error-only WAHA and HTTP logging with Docker log collection disabled. Synthetic API and browser tests cover timing, app switching, validation, rate limits and explicit requests. The cause of the observed return to scan after a gateway restart is unknown. A health check alone cannot establish an active link. No real code was requested by the agent.
