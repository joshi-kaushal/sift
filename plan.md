# Sift implementation plan

**Current checkpoint** — Review [Sift 1.0.1](docs/releases/v1.0.1.md) on `release/v1.0.1`. Keep linked-device checks separate from automated tests.

## Conversation improvements · 1.0.1

- [x] Render formatted text without interpreting HTML. Preserve mentions, search and raw send text.
- [x] Jump to a quoted original across history pages and return to the reply.
- [x] Load chat and contact results while searching or scrolling. Keep contact queries local.
- [x] Confirm up to five forward destinations, including groups. Show individual uncertain outcomes and never retry automatically.
- [x] Pick emoji locally, including skin tones, in replies and reactions.
- [x] Group consecutive photos without combining their actions or read status. Navigate grouped photos in the viewer with arrows, keyboard keys, dots and touch swipe while fetching on demand.
- [x] Virtualize measured conversation rows while preserving position, search and receipts.
- [x] Respect reduced motion and verify keyboard behavior, responsive layouts and read boundaries in Chromium.
- [ ] Confirm the 1.0.1 phone layout, keyboard, photo grid and forward review with fictional data. Verify linked behavior separately on an approved secondary account.
- [ ] Review the verified branch before merging, tagging or publishing.

## Stable release · 1.0.0

- [x] Check automatic six-digit sign-in, opt-in 90-day trusted browsers, expiry, restart and revocation with fictional credentials.
- [x] Verify draft and scroll preservation, expired access, recording cleanup and missed updates after switching apps in a simulated linked inbox.
- [x] Verify desktop autofocus, mobile tap-to-send focus, line breaks and composition input in Chromium. Owner confirmed the Android Chrome on-screen keyboard check on the fictional fixture.
- [x] Prepare versioned workspace manifests, changelog and release notes. Keep the release candidate tag unchanged.
- [x] Verify the full offline and browser suites, production builds, lint, type checking and formatting on the exact release commit.
- [x] Confirm the merged stable release, tag and both published source archives at `b80847f`.

## 0 · Close the remaining feasibility checks

- [x] Inspect the empty project and host tools, initialize local Git and record product decisions.
- [x] Compare engines, verify the release and image digest, review licensing, storage, history, events and media. See [Phase 0](docs/PHASE-0.md).
- [x] Verify offline startup, version, authorization, empty session list and installed schema. Record [route differences](docs/PHASE-0.md#installed-contract--2026-12-15).
- [x] Test WAHA session state, creation, QR responses and logout with synthetic gateway responses.
- [x] Add synthetic tests for personal chat and history snapshots.
- [x] Test refresh signals, synthetic incoming updates, offline transitions and ambiguous sends. Check real event ordering and gaps separately.
- [ ] Resolve any mismatch before implementing the affected live adapter method. Mock work can proceed independently.

## 1 · Mock foundation

Deliver each slice as a reviewable change. Keep normal development and tests independent of Docker and WhatsApp.

### 1A · Workspace and contracts

- [x] Create the [workspace layout](docs/ARCHITECTURE.md). Pick a supported Node version compatible with the chosen toolchain. Record the choice, commit the npm lockfile and set up strict TypeScript, linting and formatting.
- [x] Set the root and Sift workspace manifests' `license` field to `AGPL-3.0-only` to match the [project license](LICENSE).
- [x] Define the minimal runtime-validated chat, message, connection and paging contracts needed for the first screen. Add the adapter interface and deterministic fictional fixtures.
- [x] Include a busy group, a personal conversation with no count, equal timestamps, non-phone identifiers, an attachment and a missing-history boundary. Keep fixture controls out of live mode.

**Done when** a clean install, build, type check, lint and contract tests pass. Malformed input fails explicitly. No gateway secret is required.

### 1B · First vertical slice

- [x] Serve health, chat list and paged messages from Express through the mock adapter. Simulate an in-memory text send. Run development servers on loopback with a same-origin API path.
- [x] Build the responsive React inbox. Exercise filters, search, thread navigation, per-chat drafts, composer, unknown counts and a clear mock indicator. Use the [design requirements](docs/ROADMAP.md#design-throughout).
- [x] Implement loading, empty, unavailable-history, offline and request-error states. Gate every visible action on working behavior.

**Done when** a user can find a fictional person, read and send text, switch chats and return on desktop and mobile. Reload opens Personal and clears drafts. No connection to WhatsApp occurs.

### 1C · Reproducibility

- [x] Add a multi-stage Dockerfile, private gateway network, mock health check, loopback binding, opt-in pinned gateway and ignore rules for sensitive data.
- [x] Add a secret-free environment example and document install, development, build and verification commands.
- [x] Exercise the mock on desktop and mobile browser layouts. Verify a missing response never triggers a second POST and a known operation ID reconciles against history.
- [x] Build and start the default stack. Verify mock health, loopback access and absence of the gateway. Inspect the pinned release in an isolated builder.
- [x] Confirm composer accessibility with a real Android Chrome keyboard using the fictional phone fixture (hosted/linked-account phone checks remain separate).

**Done when** the default stack starts with fictional data, the gateway remains stopped, health checks pass and the README reproduces those results.

## Verification by layer

On 2026-12-15 the mock passed type checking, lint, formatting, build, nine Vitest checks and seven Playwright tests in Chrome. These include the two photo viewer and error cases added after the initial clean install. The Node and Docker previews returned mock health. See [Docker verification](docs/PHASE-0.md#environment) for the storage issue and isolated gateway results.

| Layer | Check |
| --- | --- |
| Vitest | Normalize opaque IDs, reject invalid payloads, order equal timestamps deterministically, deduplicate overlapping pages and preserve distinct identical texts. |
| React Testing Library | Filter and search, accessible composer, focus and visibility rules, draft switching, unknown counts and error recovery. |
| Supertest | Mock API validation, pagination and errors. Add session, access, upload and webhook checks as endpoints appear. |
| Playwright | Desktop split view, mobile back navigation, keyboard access, latest-message visibility, scroll anchoring and offline behavior. Check the on-screen keyboard on a real device separately. |
| Simulated gateway | Before live integration, inject the [event races](docs/ARCHITECTURE.md#failure-scenarios), duplicate webhooks, expired sessions and reconnect gaps. No real credentials. |
| Linked account | Only after explicit approval, execute the [secondary-account checks](docs/PHASE-0.md#secondary-account-checks) separately. Report actual observations apart from simulated results. |

## 2 · Gateway integration

### 2A · Spare-account pairing

- [x] Record approval for a local spare-account test. Isolate the gateway, owner credential and device volume from mock development.
- [x] Implement owner setup, rate-limited login, sign-out, device status, explicit pairing, QR display and confirmed unlink.
- [x] Verify type checking, lint, formatting, build, 14 Vitest checks and seven mock Playwright tests. Exercise the setup, QR, connected and signed-out screens in Chrome with a simulated device.
- [x] Start both Docker services. Verify the setup page at 390 and 1366 pixels, writable owner storage, unauthorized status denial and an empty gateway session list.
- [x] Owner paired the spare account privately and reported a connected screen. The gateway independently confirmed the working session.
- [x] Restart the original gateway container and confirm the linked spare session returned to WORKING without rescanning.
- [ ] Check phone-side device listing, sign-out and revocation separately.

### 2B · Personal inbox

- [x] Validate personal chat summaries and history, add opt-in read-only browsing and manual refresh. Exclude groups, Status, broadcasts and Channels.
- [x] Pass 17 Vitest checks and nine Playwright tests including synthetic desktop and mobile browsing. Verify the deployed adapter against an approved spare account and signed-out denial in Chrome. See [linked observations](docs/PHASE-0.md#secondary-account-checks).
- [x] Owner confirmed recent personal previews match the phone. Desktop and mobile tests distinguish the single list preview from multiple messages in an open chat and verify loading an older page.
- [ ] Confirm history depth inside an opened thread on the spare account. The owner reported seeing only one message. Check missing names, mixed identifiers, same-second boundaries, edits and deletions while paging.

### 2C · Live updates and personal replies

- [x] Use gateway events as refresh signals. Check newest snapshots after connection, after a gap and periodically. Keep messaging disabled in the UI until the owner enables replies in an open thread.
- [x] Test simulated incoming messages, offline drafts, timeouts, deliberate duplicate texts, ID reconciliation and successful responses in desktop and mobile Chrome.
- [x] Pass 22 Vitest checks and 11 browser tests. Verify the linked device, unused ID generation, authenticated event heartbeat and signed-out denial separately.
- [x] Owner confirmed a real send from Sift and an incoming reply without refreshing on the spare account.
- [ ] Verify phone-side duplicate counts, phone-originated messages, reconnect gaps, ordering and timing. Keep read requests off by default.

### 2D · Filters, contacts and history

- [x] Add opt-in All and Groups views. Keep group threads read-only. Filter Status and broadcasts. Show sender names, contact names and restricted profile thumbnails where available.
- [x] Compare raw and normalized history depth in a bounded sample. Indicate when only one message is available after paging.
- [ ] Verify a real group conversation against the phone. Review history depth for any specific chat where the linked device differs from the phone.
- [x] Address the missing personal photos and reactions reported by the owner in 2F.

### 2E · Personal message activity

- [x] Check the installed schema and live read-only metadata. Show acknowledgement ticks on personal messages, omit unknown status and keep the new-arrivals count separate from WhatsApp unread counts.
- [x] Implement opt-in receipts for visible incoming texts at the newest message. Reject stale views and never issue a broad chat read.
- [x] Pass the build, type check, lint, 29 unit and component tests, and 15 Chrome tests. Simulate focus loss, search, older messages, concurrent arrivals and duplicate IDs. Verify delivery mapping, stream heartbeat and signed-out denial on the running app without sending a real receipt.
- [ ] Verify both read switches on the spare phone with a consenting test contact. Compare receipt timing and phone unread state in two browsers, with concurrent arrivals and across reconnect. See [secondary-account checks](docs/PHASE-0.md#secondary-account-checks).

### 2F · View personal photos and incoming reactions

- [x] Check the installed media route and reaction event types. Verify that a real history item qualifies for the viewer without downloading it. Verify the event heartbeat and signed-out denial. See [linked observations](docs/PHASE-0.md#secondary-account-checks).
- [x] Add on-demand photo viewing, captions, manual retry and browser cleanup. Render incoming reaction changes on matched outgoing messages. Clarify that the eye icon controls only Sift. The owner keeps WhatsApp receipts disabled.
- [x] Pass 33 unit, API and component checks and 17 Chrome tests including 390 and 1366 px layouts. Exercise cross-session denial, invalid files, interrupted login access, reaction replacement and removal with fictional data.
- [x] Owner confirmed a real photo opens. Track inline previews and further read receipt investigation for later.
- [ ] Check temporary file expiry and cleanup. Photo uploads remain separate work.

### 2G · Reactions on individual messages

- [x] Reproduce the missing incoming reaction with a spare-account check. Normalize the peer and direction from the reacting phone’s perspective. Cover both participants and merged history.
- [x] Add a picker gated by Enable replies for personal history messages. Check add, change, removal, duplicate protection, uncertain outcomes and preservation of composer drafts. Pass 41 unit, component and API tests and 17 browser tests at desktop and phone widths.
- [x] Owner confirmed the reaction fix after the mixed identifier work in 2H.
- [ ] Check replacement, removal and reconnect gaps separately. Older reactions are unavailable when missed by the event stream.

### 2H · New and received messages

- [x] Reproduce an incoming reaction whose linked ID differs from both history identifiers. Verify the gateway’s individual mapping routes in both directions. Keep the original message ID for writes.
- [x] Allow opening the picker before enabling replies and reacting immediately after a send succeeds. Keep the enable step before sending.
- [x] Pass 44 unit, component and API tests and 17 Chrome tests. Verify simulated reaction matching on both sent and received history in the running app with the spare account’s actual ID mapping.
- [x] Owner reported working reactions after the update. The developer sent no live reactions.

### 2I · Inline photo previews

- [x] Display an eligible photo’s embedded JPEG in its personal thread. Keep the original on demand and retain the fallback for missing or broken previews.
- [x] Pass 46 unit, component and API tests and 17 Chrome tests. Cover portrait and landscape thumbnails, loading an original on tap, excluding groups and view-once photos, filtering the list, releasing blob URLs and preserving reactions.
- [ ] Confirm preview quality on the owner’s device. Verify temporary file expiry separately. The read receipt follow-up remains deferred.

### 2J · Quoted replies and message row controls

- [x] Show personal reaction and reply controls on row hover, keyboard focus or a touchscreen tap. Prepare a quote from a received or sent text. Preserve the quote on chat switches and explicit resend, and preserve the draft when cancelling the quote.
- [x] Check the installed gateway’s quote parsing and request construction with a fictional client. Require a previously returned personal text in the same chat and session before dispatch.
- [x] Pass 48 offline unit, API and component tests and 19 Chrome tests including blank row space, keyboard navigation, touch, failed delivery and resend. Build, type, lint and formatting checks passed.
- [ ] Confirm native quoted replies on the spare phone in both directions and after refreshing. Check expired or deleted originals separately.

### 2K · Keep observed personal reactions after refresh and restart

- [x] Reproduce the lost in-memory state and the address change on refreshed history. Remember verified targets and store up to 30 days of observed reactions and removals per D21.
- [x] Pass 51 unit, component and API checks and 19 Chrome tests. Check both participants, stream closure, older events after removal, expiry, unlink, account separation and a corrupt snapshot. Verify browser reloads at 390 and 1366 px. Build, type, lint and formatting checks passed.
- [x] Rebuild the linked app and restore a fictional reaction in a second process using a separate test file in the owner volume. Verify the spare session identity and signed-out denial without sending a real reaction.
- [ ] Compare new reactions and removals on the spare phone after a refresh and a server restart. Changes missed while the event stream is closed cannot be restored from history.

### 2L · New chat and contact search

- [x] Verify the installed contacts route and paging. Open a searchable picker on demand, reuse exact or verified addresses, and allow a first text after a successful empty history response.
- [x] Pass 54 offline unit, component and API tests and 21 Chrome tests. Cover directory filtering, cross-session denial, paging, retry, name and formatted number search, reopening a thread and a single simulated first send at 390 and 1366 px. Build, lint, format and type checks passed.
- [x] Rebuild the linked preview. Verify signed-out denial, a personal chat match and empty history for another saved contact on the linked spare account with read-only requests.
- [x] Owner confirmed sending to a new chat. The first text’s Delivered status matched the sending phone and the gateway. The second showed Read. Incoming read requests stayed off.
- [x] Separately reproduce a missed explicit read event under a different address in a fictional stream. Match only verified aliases for the same outgoing token. Check that a later read cannot mark the previous text read.
- [ ] Confirm one copy on the phone and one chat after refresh. Check a future real receipt with differing addresses separately.

### 2M · Personal attachments

- [x] Verify the installed image, video and document builders with a fictional client. Validate generated image, movie and audio samples. See [Phase 0](docs/PHASE-0.md).
- [x] Support choosing, pasting or dropping one file, preview, optional caption, explicit send, upload progress, per-operation reconciliation and unknown delivery without retries. Add private on-demand downloads and compatible audio and video playback.
- [x] Pass 59 unit, component and API tests plus 23 Chrome tests at desktop and phone widths. Verify malformed files, unsupported formats, access boundaries, hash mismatch, view-once exclusion, cancellation, draft preservation, audio preview and a lost send response. Build, type, lint and format checks passed.
- [x] Rebuild the local linked container. Confirm both services healthy, spare account connected, unauthorized upload and download denied, and one simulated file send in the packaged adapter.
- [x] Owner confirmed the attachment flow. Recognize wrapped sent documents with or without captions and reuse the on-demand loader. Access after expiry remains a low-priority [post-MVP item](docs/ROADMAP.md#later-scope).
- [x] Reproduce a named MP3 retrieval failure separately from voice notes. Check the [gateway mappings](docs/PHASE-0.md) and test playback with a generated clip.
- [ ] Confirm one real photo, MP4, audio file and document with a consenting test contact. Check captions, filenames, phone playback, history echo after refresh, duplicate counts and temporary file expiry. Try the native phone file picker separately.

### 2N · Personal voice notes

- [x] Check the installed converter and GOWS audio builder with synthetic tones and a stub client. See [Phase 0](docs/PHASE-0.md#unpaired-checks).
- [x] Record on request, stop, preview, discard or explicitly send. Reuse personal quote, authorization, upload and uncertain delivery rules. Open eligible synced voice notes on demand.
- [x] Pass 63 offline tests and 25 Chrome tests at 390 and 1366 px. Cover permission denial, preview playback, offline send gating, discarding on tab hide, microphone release, single dispatch and incoming media validation. Build, type, lint and formatting checks passed.
- [x] Rebuild the local preview. Confirm both services healthy, spare account connected, recorder and tab-switch warning present and signed-out upload denied. No live voice note was sent.
- [ ] Check native WhatsApp rendering, duration, waveform, quote and playback on the spare phone. Receive a reply voice note, play it in Sift and check again after refresh. Verify mobile permissions and interruptions separately.

### 2O · Direct personal replies and unread chat badges

- [x] Remove **Enable replies** for personal chats and reactions. Allow quoting verified messages in either direction, including personal attachments. Keep the per-chat read control unchanged.
- [x] Count distinct personal and group chats with arrivals observed by Sift. Show positive totals independently of the active filter and search. Group views update local counts only.
- [x] Pass 64 offline checks and 27 Chrome tests at phone and desktop widths. Cover self-quotes, media, touch, session and chat isolation, nonzero badges and group receipt rejection. Type, lint, formatting and build checks passed.
- [ ] Verify real quote delivery for an outgoing text and attachment and compare badges while receiving personal and group messages.

### 3A · Group text and quoted replies

- [x] Check the pinned text builder with fictional groups and an in-memory client. Verify the exact group, token and both quoted directions. Keep group media, reactions and WhatsApp receipts disabled.
- [x] Allow text and emoji only in groups listed and opened by the same login. Show the destination above the composer. Reconcile a lost response within the group without another send.
- [x] Pass 66 offline tests and 27 Chrome tests including phone and desktop widths. Build, type, lint and formatting checks passed. The local linked preview and gateway are healthy. The packaged adapter passed a simulated send. Signed-out access was denied.

### 3B · Group details, mentions, media and reactions

- [x] Show group details, searchable participants and available roles. Refresh on supported group changes and periodically. Recheck posting rights and selected mentions before sending.
- [x] Support quoted text with mentions, media, documents, voice notes and per-member reactions in existing groups. Keep group read updates local. Preserve the personal read preference.
- [x] Pass 72 offline tests and 27 Chrome tests, including the group flow at 390 and 1366 pixels. Type, lint, formatting, app build and container build passed.
- [x] Recreate only the local preview. Both services reported healthy and the spare account remained connected. Signed-out group access returned 401. The packaged adapter passed a simulated mention send.

### 3C · Organize chats in Sift

- [x] Verify installed gateway limitations. Save account-bound preferences for listed personal and group conversations. Keep WhatsApp settings unchanged.
- [x] Pin across pages, archive and restore by scope, and exclude muted and archived arrivals from tab counts. Leave unseen arrivals intact. Check encrypted restart, sign-out, unlink, session isolation and unavailable pins.
- [x] Pass 78 offline tests and 29 Chrome tests including organization at 390 and 1366 pixels. Build, type checks, lint and formatting passed.
- [x] Rebuild and restart only Sift. Both local services are healthy. Confirm the spare account stayed connected, the packaged adapter isolated a fictional archive and signed-out preference changes returned 401. No real chat was changed.
- [x] Move the menu below the date and reveal it on row hover or keyboard focus. Verify right-click, a half-second hold, scroll cancellation and ordinary taps with fictional chats in Chrome, including touch emulation.
- [ ] On the spare account, pin an older chat, mute a busy one and archive a group. Check another browser after refresh. Verify new arrivals stay quiet, unarchive and unmute, then compare Sift with unchanged WhatsApp settings.

### 3D · Edit, delete and forward

- [x] Check the installed edit, revoke and forward builders with a fictional client. Require the correct chat, author, message ID and expected content. Recheck the destination and group posting rights. Share the operation replay guard.
- [x] Confirm edits, deletion for everyone and forwarding separately. Keep composer drafts intact. Handle supported edit and revoke events and block stale actions.
- [x] The owner confirmed the editing issue only affected texts older than 15 minutes. Explain the cutoff, keep an expired draft available to copy and check the original timestamp again on the server.
- [x] Pass 85 offline checks and 34 Chrome tests including expiry during editing and reopening the message menu at 390 and 1366 pixels. Type, lint, formatting, app build and container build passed.
- [x] Rebuild the linked preview and confirm the served assets matched the tested build. Both services reported healthy, the spare account remained connected, the packaged adapter passed a simulated edit and signed-out access returned 401. No real message was edited, deleted or forwarded.
- [ ] Use a disposable text with a consenting recipient on the spare account. Edit in each direction and compare both devices. Forward a text and an eligible attachment, verify one copy, then test deletion for everyone on the disposable text. Compare after refresh.

### 5A · Settings and known issues

- [x] Share appearance controls across the mock and linked inboxes. Apply the browser’s theme before sign-in. Fall back to System for an invalid or inaccessible preference.
- [x] Explain read controls and known issues without changing WhatsApp settings. Keep the eye control in personal chats. Check disconnected reactions, tab counts, gray ticks and older history in the help text.
- [x] Check theme switching, persistence, system changes, blocked storage, keyboard return and navigation with fictional data. Inspect the layout at 320 pixels and run Chrome checks at 390 and 1366 pixels.
- [x] Pass 85 offline tests, 37 Chrome tests, type checks, lint, formatting and both builds. Restart only Sift. Both services reported healthy, the served assets matched the tested files and signed-out inbox access returned 401. No live conversation was opened.

### 5B · Installable app

- [x] Serve a standalone manifest, standard and maskable icons and an Apple touch icon. Offer native installation on an explicit click, browser instructions as a fallback and no install control in standalone mode.
- [x] Verify icon decoding, mock offline launch, retry and no Cache Storage entries. Check the isolated regular Chrome profile for manifest and installability errors. Simulate prompt dismissal, installation events and standalone mode.
- [x] Pass 85 offline checks and 42 Chrome tests, type checks, lint and formatting. Confirm the packaged preview serves the tested assets, Chrome reports no installability errors, the worker is active, both services are healthy and the signed-out inbox returns 401.
- [x] Inspect the pinned phone-number pairing schema and simulate the installed method with a fake client. Verify suppression at the Node logger without contacting WhatsApp.
- [ ] Install in a regular desktop browser and launch from the operating system. Verify login, Personal, window sizing and relaunch. Do not change the existing WhatsApp link.
- [ ] With approved HTTPS access, test installation, safe areas, keyboard, app switching and return from offline on iOS and Android. Verify the same spare-account link works with a new Sift sign-in.

### 5C · Pair without a second screen

- [x] Offer **Retry connection** for a failed gateway session. Test that only the owner’s action restarts it and no logout occurs.
- [x] Offer phone pairing and QR separately. Verify the pinned API, validation, throttling, code clearing and app switching with simulated data. Pass 86 offline tests, 44 Chrome tests, type checks, lint, formatting and both builds.
- [x] The owner confirmed that pairing by phone number worked on the spare account.
- [ ] Check recovery after a gateway restart and compare linked status on the phone and in Sift.

### 5D · Sent group history and stickers

- [x] Reproduce missing outgoing history using the installed gateway’s field layout. Verify the group, direction and serialized key. Check that a sent row survives reopening without duplication.
- [x] Fetch eligible WebP stickers as they become visible. Check both layouts, offscreen behavior, media integrity and rejection of unsupported or oversized data. Pass 88 offline tests, 44 Chrome tests, type checks, lint, formatting and both builds.
- [x] Verify the local preview serves the tested assets. The spare account remained connected across the app restart.
- [x] The owner confirmed group stickers display after a reload. Sift correctly recognized the sampled stickers and validated both sample downloads.
- [x] The owner confirmed that older sent messages are visible again in the group and stickers display in personal chats.

### 5E · Detect outdated windows

- [x] Compare the running client with the current public app build on existing owner and session requests. Offer a manual reload on the sign-in and device screens. Verify matching and changed builds at 390 and 1366 pixels, including the signed-out transition after an update.
- [x] Pass 88 offline tests, 46 Chrome tests, type checks, lint, formatting and both builds. Confirm the packaged app serves matching build identifiers in isolation.

### 5F · Account-wide read preferences

- [x] Replace the temporary personal control and local-only group policy with separate default-on switches. Check storage, stale browsers, exact group senders and focus rules. Pass 89 offline and 46 Chrome tests. Exercise the installed gateway with fictional IDs and a stub client.
- [ ] On the spare account, compare phone unread state and sender-visible receipts separately with each switch on and off. Use consenting participants. Check that partially visible messages and arrivals during a read stay untouched.

### 5G · Private HTTPS readiness

- [x] Support one configured private origin. Test local-only setup, independent logins, mixed origins, invalid addresses, proxy headers and sign-out with fictional data.
- [x] Confirm [Railway](docs/DECISIONS.md#d39--railway-hosts-both-services) as the always-on host for Sift and the gateway. Keep the development PC out of the production path. See [Phase 6](#6--production-readiness-and-deployment) for remaining checks. Deployment requires separate approval.
- [ ] Verify mobile installation and access with the development PC off. Confirm that the gateway remains private and that restarting the app preserves the linked account.

### 5H · Optional Web Push

- [x] Add independent personal and group switches, default-off previews and explicit browser permission. Use Sift mute and archive choices. Stop delivery after browser sign-out, expiry, unlink or Sift restart.
- [x] Check duplicate and stale events, outgoing messages, mute and archive, expired sessions, independent controls and permission refusal with fictional data. Exercise the service worker with a simulated push at the browser level.
- [ ] Verify delivery on a real opted-in browser after closing the app, including preview redaction, notification clicks, quiet chats, permission changes and sign-out. Repeat on installed mobile clients once hosted.

### 5I · Simplify the linked screens

- [x] Remove temporary account labels and the sidebar footer. Show “Select a chat” across filters and keep the install action alongside sign-out and unlink. Retain the read disclosure and show connectivity warnings only when needed.

### 5J · Keyboard shortcuts

- [x] Add keyboard navigation and a guide in Settings. Keep focus changes in the list passive until the owner opens a chat.
- [x] Check search, draft preservation, dialog focus, Escape priority and narrow-screen navigation with fictional data in Chrome at 390 and 1366 pixels.

### 5K · Performance and interaction polish

- [x] Measure the fictional inbox in local Chrome at 1366 × 820. In three warm runs the median time to the first bubble changed from 94 to 86 ms, switching from 10 to 6 ms per chat and scrolling stayed at 7 ms per frame. These small samples do not predict gateway or phone performance.
- [x] Use anchored popovers for organizing chats, reactions and message actions. Retain confirmations. Check arrows, Escape, outside clicks, right-click, touch holds and narrow screens.
- [x] Search synced messages across the inbox and separately in Archived. Jump to older messages, highlight matches, preserve context and drafts and keep search passive. Check simulated partial failure and authorization.
- [ ] Check real gateway latency on a large synced inbox and verify popover placement with the phone keyboard open.

### 5L · Known issues

- [x] Label status and view once replies, protect view once originals, and explain sync limitations in Known issues. Check message controls on desktop, touch and touch-capable devices with a mouse.
- [x] Open linked chats at the first observed new message. Clear the local backlog at the focused end of the thread and keep WhatsApp receipts limited to fully visible eligible texts.
- [x] Track incoming messages while the linked server runs with all tabs closed and push off. Verify reconnect and cleanup with fictional events.
- [ ] Sign in, close every Sift window with notifications off and leave Docker running. Receive a fresh batch longer than one screen. Reopen Sift, check the chat and tab counts and divider, reach the newest message, then reopen the chat.
- [x] Accept the gateway’s MP3 and Ogg suffixes and WAV content type while retaining file integrity, identity and origin checks. Verify synthetic audio and keep the owner’s confirmed voice-note playback separate.
- [x] The owner successfully reopened the previously failing audio attachment after the fix.
- [ ] Verify read behavior on both phones. Separate recoverable issues from missing gateway data for reactions and unread counts.

### 5M · Appearance

- [x] Add ten curated palettes including Classic and Obsidian, with Light, Dark, System and an independent True black switch. Disable the switch in light mode and restore its saved value in dark mode. Preview changes immediately and support reset.
- [x] Show Settings in the desktop sidebar and full screen on mobile. Check focus return, back navigation, draft preservation, saved preferences and blocked storage with fictional data. Compare preview and chat bubbles in both modes and measure text contrast.
- [ ] Check appearance on a physical phone during deployment testing. Defer custom accent colors.

### 6 · Production readiness and deployment

- [x] Run the [isolated app recovery rehearsal](docs/SECURITY.md#isolated-app-recovery-rehearsal) with fictional credentials. Verify local-only setup, simulated private sign-in, restart, invalidation of old sessions and restoration of the owner file and push keys.
- [x] Test [public sign-in](docs/SECURITY.md#railway-public-sign-in) with synthetic credentials, exact-host checks, passphrase and authenticator code, including reuse after restart. Verify both private gateway addresses with simulated HTTP and WebSocket transports.
- [x] Check generated-domain selection, startup refusal on missing settings or storage, permissions for the node user and isolated gateway REST and WebSocket access with no linked account. See the [Railway rehearsal](docs/RAILWAY.md).
- [x] Deploy both services with separate [Railway volumes](https://docs.railway.com/volumes/reference) and a private gateway. Verify the app's unprivileged write probe, HTTPS redirect, health check, two-factor sign-in requirement, unsigned session denial and cross-origin rejection.
- [x] Observe successful hosted owner sign-in and authenticated session status over private REST with the gateway pinned to port 3000.
- [ ] Verify hosted code replay protection, throttling, recovery and private WebSocket connectivity.
- [ ] Test persistence across restarts, backup, restore and rollback with disposable data.
- [ ] Test mobile installation, notifications and recovery with the development PC off.

### 7 · Public website

- [x] Build the separate [static homepage](README.md#public-homepage) with an interactive fictional inbox, features, setup, hosting, privacy, read defaults and known limitations. Check the production build on mobile and desktop without access to the app API.
- [x] Compare official WhatsApp, ZapZap, ZapFast, Rambox and Sift with links to the projects. Replace the guided tour with the app inbox at `/demo/`. Check tab-only conversations, scripted replies, quotes, reactions, search, local voice recording, playback and reset on mobile and desktop layouts.
- [x] Add an independently installable demo, browser-local files and chat and message menus. Update the homepage, README and handbook.
- [x] Use the three-bubble logo across the app, site, demo, install icons and README. Use “Make messaging boring again!” on the homepage and welcome surfaces.
- [x] Local release rehearsal on 2026-12-24 passed 103 offline and 50 browser tests, type, lint, formatting, both production builds, isolated owner recovery and private unlinked gateway access. Chrome reported no demo installability errors at 320, 390 and 1280 px. Local file checks covered the 25 MiB cap and retaining a forwarded file after deleting its original. These checks used fictional data and a simulated microphone.
- [x] Add a step-by-step Railway guide, review comparison links and prepare a separate static build for Cloudflare Pages Direct Upload.
- [x] Confirm the homepage, demo and deployment guide respond on the public site domain and remove the temporary demo setup note.
- [x] Verify the public repository, releases and Issues links. Add project and author links, troubleshooting contacts, static page metadata and three social previews.
- [x] Verify the published site and social images. Recheck HTTPS after clock synchronization.
- [x] Set Railway app watch paths and add a path-filtered Pages workflow for main.
- [x] Remove the Phase 1 API mock (`compose.yaml`, `mockAdapter`, `/api/chats`) and consolidate fictional testing into `/demo/` with formatting, quote jumps, grouped photo slider, virtualized history, **Known issues**, and fictional **New chat** directory.
- [x] Add root `render.yaml` Blueprint, quiet-log gateway wrapper (`infrastructure/docker/Dockerfile.gateway`), strict `SIFT_GATEWAY_NETWORK=render` validation, `/deploy/` **Deploy on Render** CTA, **Copy for agents**, and `/deploy/agents.md`.
- [ ] Publish a Railway template and wire its real `https://railway.com/template/...` URL into `/deploy/`.
- [ ] Verify Render Blueprint deployment on a live Render account with a secondary WhatsApp account.
- [ ] Verify the production Worker deployment and published site after the release push.
- [ ] Test recording and installation on a physical phone over HTTPS.
- [ ] Review public Git author metadata and confirm private security reporting is enabled. Check the first stable release notes before publication.

### Read receipt launch checklist

- [x] Explain both defaults, who can see a read and how to opt out in the [GitHub README](README.md#project-status), onboarding, Settings and Unreleased notes.
- [x] Include the disclosure and [read rules](README.md#new-messages-ticks-and-read-receipts) near website setup and in the [release notes](docs/releases/v1.0.0.md). Repeat it when defaults change.
- [ ] Review the published README, website and first-run flow on phone and desktop. A new user should know before opening any chat that both switches start on across browsers, who may see a receipt, how to turn either off and why Sift badges can differ from WhatsApp.

### Group phone checks

The owner will run these together later with the spare account and a consenting test group. No real group was contacted during implementation.

- [ ] Start in Personal. Receive multiple messages in one group and verify its tab counts one chat. Check that Personal shows no group previews.
- [ ] Open the group via Groups and All. Check the name, sender labels, older history, live updates and local badge clearing. Verify no group read receipt is requested when the group switch is off.
- [ ] Send one multiline text with emoji. Confirm the correct destination and one copy after refresh. Reply to another member, then quote your own message. Compare authors and excerpts on the phone.
- [ ] Edit a sent group text and check its phone-side update. Verify the forwarding confirmation names the intended test group. Check revocation of a disposable sent message and confirm other members' messages have no delete control.
- [ ] Switch chats with a draft and quote. Confirm they stay with the original group. Go offline before sending and verify the send control is disabled. Check WhatsApp before repeating any uncertain send.
- [ ] Check how a restricted group handles posting permissions. Do not infer that all members read a message from a single tick.
- [ ] Tap the header. Compare the picture, description, participants and admin labels. Search by name and available number. Have an admin change the description or posting rule and verify the update without reloading.
- [ ] Type @ and choose a participant. Check the recipient sees a real mention. Reply with a mention, remove one while editing and confirm that an incoming mention displays the right name.
- [ ] React to a sent and a received message. Have two members react to one bubble. Change or remove one reaction. Refresh and verify the others remain. Keep Sift open during these steps because disconnected reactions can be missed.
- [ ] Exchange a captioned photo, short MP4, PDF and audio file. Open eligible originals and check playback. Record, review and exchange a voice note, including a quoted reply.
