# Decision log

Accepted on 2026-12-15 during the owner interview. Record changes with a date, reason and link to the decision they replace. The [roadmap](ROADMAP.md) tracks delivery separately.

## D01 · One owner per deployment

One Sift owner uses one linked WhatsApp account from multiple authenticated browsers. The phone remains primary. A single gateway session avoids cross-account routing and data isolation work. A second user needs a separate deployment.

## D02 · Personal opens first

A fresh launch always starts in Personal, even after leaving Groups open. Keep group counts inside All and Groups. No group badge in Personal, the app icon or navigation. Preserve the active filter when returning from a thread within the same session. A user can deliberately visit groups without changing tomorrow's starting point.

## D03 · A visible latest message is the read boundary

Only consider a read update when the selected thread is focused, the document is visible and the newest message is in view. Target only incoming messages actually seen. Browsing the list, scrolling through older history and receiving background events stay passive.

If the gateway cannot target a safe set, suppress the write. If a count is unreliable, omit it. Missing counts can ship. Falsely marking unread messages as read cannot.

## D04 · A timeout leaves delivery unknown

Hold drafts per chat in memory. Reloading loses drafts. Offline users can type, but sending is disabled. A timeout leaves one “Delivery unknown” bubble until reconciliation or an explicit resend after a duplicate warning. This trades offline convenience for control over duplicate delivery.

## D05 · Request recent history

At the first approved link, request 30 days and at most 100 initial messages per chat. These are best-effort transfer targets. More or less history may arrive and stored messages can age past 30 days. WAHA owns persisted session data and available history. Fetch attachments on demand. Avoid a second message archive. Notifications start off.

## D06 · Authenticate separately from WhatsApp

A Sift passphrase protects access even on the private network. Each browser session can be revoked without unlinking the phone. Future private Railway hosting is acceptable with Tailscale and HTTPS. The owner accepts the hosting trust boundary. Deployment still needs separate approval.

## D07 · Prove personal text first

The first usable milestone covers finding a person, reading available context and replying reliably. Clearly label unsupported attachments. Group interactions, rich actions and multimedia remain planned. This keeps duplicate sends and missed messages visible as release blockers.

## D08 · Use WAHA through a narrow adapter

Start with GOWS to avoid Chromium. Keep NOWEB as a deliberate fallback if validation finds a blocking gap. An engine switch may change history and session behavior, so discuss migration before switching. See [evidence and image pin](PHASE-0.md).

## D09 · Deliver documentation first

This pass ends with local documentation and research. The mock application is the next increment. Defer release numbering until there is a release candidate.

## D10 · License Sift under AGPL v3 only

On 2026-12-15 the owner chose [GNU AGPL version 3 only](../LICENSE) (`AGPL-3.0-only`). People who use a modified Sift instance over a network should be able to inspect the code they rely on. Section 13 requires those who modify Sift to prominently offer remote users the corresponding source of that version at no charge.

## D11 · Keep the first build local and reproducible

On 2026-12-15 the mock foundation targeted Node 22.12+ on 22.x and 24.x, with the local 22.12.0 installation as the first test target. TypeScript project references build the shared modules before the API. Zod provides runtime validation and inferred types on both sides. The mock uses its own in-memory operation IDs for send reconciliation. A real gateway will need verified correlation before adopting that behavior.

Vite proxies API calls during development. Express serves the built client so a single mock container can use the same relative paths. The isolated gateway profile cannot reach WhatsApp. Keep this setup separate from production. The Rollup override selects an available archive after npm returned 404 for 4.71.1. Recheck it on toolchain upgrades.

### Docker follow-up · 2026-12-15

After a disk-full failure the cached Bookworm image contained an empty Node executable. Shell commands appeared to succeed without producing build artifacts. Use the verified Node 22 Trixie slim digest for both stages and check the binary before installing dependencies. Review and update the base digest when taking Node security updates.

## D12 · Isolate the spare-account link

On 2026-12-15 the owner approved pairing a spare account locally. Use a separate Compose project, owner credential, linked-device volume and loopback port. Keep the fictional inbox independent. Launching the stack makes no request to create a WhatsApp session. The owner explicitly starts pairing and scans the code. Restrict this step to sign-in, connection status, pairing, sign-out and unlink. Review live chat access separately.

Compose defaults to the pinned GOWS release. A damaged local Docker cache required an isolated builder to copy the filesystem from that digest into a fresh local image. The ignored environment file selects this machine's local image through `SIFT_WAHA_IMAGE`. Its image digest differs from upstream. Keep the upstream pin for clean installs and treat overrides as privileged configuration.

## D13 · Start with opt-in personal snapshots

After the owner confirmed pairing, enable read-only browsing in the authenticated preview. Require a deliberate action to show previews and another to load a thread. Close the inbox on tab hide or a lost session. Reuse the mock layout with initials, manual refresh and no delivery assertions. Keep group browsing, automatic updates, read receipts, media downloads and sends gated separately.

## D14 · Refresh from gateway events and enable deliberate replies

On 2026-12-16 advance D13 to automatic personal updates and opt-in text sends on the spare account. The existing `ws` package is now a direct runtime dependency so the API can bound payload size and check heartbeats. WAHA closed a header-only WebSocket with code 1008 immediately after upgrading. Use its [private socket authentication](SECURITY.md#local-pairing) and wait for a pong before reporting readiness. The browser uses streaming fetch for one-way refresh signals. This avoids changing the linked session's webhook configuration or exposing a new listener. One private connection per open inbox is acceptable for one owner. Periodic snapshots cover missed signals.

Use the gateway's generated ID to help reconcile ambiguous outcomes. Keep one pending send per chat and protect against replay within the running API. A gateway response alone cannot prove recipient delivery. Leave reads disabled until targeted behavior is verified.

## D15 · Keep group browsing separate from sending

On 2026-12-16 extend the linked preview to the D02 filters. The API defaults to Personal. Request group summaries and group refresh signals only for All or Groups. Require a listed group before loading its history. Keep the send contract restricted to personal IDs. Profile thumbnails load for visible rows via the authenticated API and fall back to initials. Do not expand the history request or relink to investigate incomplete history.

## D16 · Separate new arrivals in Sift from WhatsApp unread counts

On 2026-12-16 the linked GOWS chat list and overview both lacked a reliable unread count. Use a local counter for observed personal arrivals and label it as new. Preserve D03's visibility boundary. Extend D14 with an option to enable receipts for the open thread, off by default. The pinned source supports exact message targeting. The effect on the phone remains a separate live check.

## D17 · Open personal photos on demand and display observed reactions

On 2026-12-16 extend D13 to allow a deliberate photo request for an eligible personal history item. D05 still rules out a second archive. Require enough metadata to check file identity, type and size. Exclude view-once images and quoted media because the gateway can process both photos in a single request.

The gateway omits reactions from history. Keep incoming emoji and removal events for outgoing personal messages in the existing bounded activity map. Accept missed updates while disconnected. Do not infer reactions from text. D16 controls only Sift’s own mark-as-read requests. The owner keeps WhatsApp read receipts off on the spare account.

## D18 · React to individual personal messages

On 2026-12-16 expand D17 to both participants and message directions after the owner reproduced the missing reaction. Keep **Enable replies** as the explicit gate for sending. A choice in the message picker sends one reaction to that specific item. Keep it separate from composing text. Hold each participant’s latest reaction independently, with the same bounded lifetime and no historical backfill. Never automatically retry an uncertain reaction.

### D18 follow-up · 2026-12-16

Offer the picker from each eligible personal bubble and let the owner enable replies inside it. Include confirmed sends before their history echo. Use only a validated gateway mapping to bridge different event and history addresses for one person. The additional lookup is confined to reaction events and requires no contact directory or new storage.

## D19 · Show synced thumbnails in personal threads

On 2026-12-16 extend D17 to show the small JPEG preview already present in eligible personal history. The owner requested photos directly in conversation. Opening the thread reveals thumbnails and tapping one requests the original. This preserves the D05 on-demand download decision and avoids fetching full images as the owner scrolls. Preview quality depends on the sender’s thumbnail.

## D20 · Quote a personal text within the existing reply flow

On 2026-12-16 add a reply arrow beside the reaction control. The owner requested that row actions appear on hover anywhere across the row. Use keyboard focus and a tap on touchscreens as equivalent ways to reach them. Selecting a quote only prepares the draft. D14 still gates sending while D04 governs uncertain delivery and explicit resend. Store the excerpt in browser memory and send the original message ID to the API. Restrict the first version to personal text.

## D21 · Remember observed reactions across restarts

On 2026-12-16 the owner chose 30 days for observed reactions. This supersedes the eight-hour in-memory reaction lifetime in D17 and D18. GOWS omits reaction rows from history. Store a bounded encrypted snapshot of the latest reaction or removal per actor and target on the existing private owner volume. Keep message history with WAHA under D05. Changes missed while offline can leave stale reactions. Changing the gateway key or linked identity invalidates the cache.

## D22 · Start a chat from synced contacts

On 2026-12-16 extend personal text to contacts outside the loaded overview. Load saved names on demand and search the available numbers locally. Use only exact addresses and confirmed gateway aliases to identify existing threads. Neither a matching name nor a phone suffix establishes identity. Keep arbitrary number entry outside this picker. Preserve the explicit reply control and normal first-send safeguards even when history is empty.

## D23 · Review one personal attachment before sending

On 2026-12-17 expand the planned photo flow to video, audio and documents at the owner's request. Reuse the linked personal composer and D04 delivery rules. Start with one file, up to 8 MiB for photos to match the existing viewer and 16 MiB otherwise to bound memory during multipart parsing and base64 conversion. Check binary formats with the adapter's `file-type` dependency, including Office packages that share a ZIP container. Keep the original audio as a file with a name. Send MP4 as video without conversion and other supported videos as files. Browser codec support can vary. Keep microphone recording and multiple selection separate.

## D24 · Review personal voice notes before sending

On 2026-12-17 use the browser recorder and the existing private gateway's voice conversion. Keep named audio attachments under D23. Start the microphone only on request, stop after five minutes or when the tab is hidden, and require a separate Send action. Limit the recording upload to 8 MiB. Reuse D04 and the existing on-demand loader. Do not issue played receipts or keep a recording archive.

## D25 · Open the personal composer immediately and count chats with new arrivals

On 2026-12-17 the owner removed the **Enable replies** step from D14, D18, D20 and D22. Opening a personal conversation exposes the composer. Each send still requires a deliberate action, an authenticated browser and a successfully opened chat. Expand D20 to verified sent and received messages including attachments. Keep group messaging read-only under D15.

Update D02 and D16 at the owner's request. Show a nonzero count of distinct chats with unseen arrivals on both Personal and Groups, even while Personal is selected. Group names and previews stay in All and Groups. Use the existing bounded activity records because the gateway lacks reliable WhatsApp unread totals. Preserve D03 and the per-chat read control. Revisit the persistent preference during the Settings review.

## D26 · Send text to an opened group

On 2026-12-17 extend D15 and D25 to allow text, emoji and quoted replies in an existing group. Preserve Personal on launch. Name the destination above the composer and reuse the draft, quote and uncertain delivery safeguards. Keep group receipts, media, mentions, reactions and administrative actions outside this step. The owner deferred phone checks to a single [group test session](../plan.md#group-phone-checks).

## D27 · Complete messaging in existing groups

On 2026-12-17 extend D26 with group details, searchable participants, individual text mentions, membership and settings updates, media, voice notes and per-member reactions. Keep Personal on launch. Leave the personal read setting unchanged and clear group arrivals only in Sift. Advanced group administration stays outside the MVP.

Require a current membership check for reactions and a posting check for text and uploads. This adds a gateway lookup and can temporarily disable posting when details are unavailable. It also catches a changed role or departed mention target before dispatch. Allow up to 20 explicitly selected other members per text. Keep the directory in memory. Share the encrypted 30-day reaction cache across personal and group messages, including the actor ID for each observed group reaction or removal. Reuse on-demand downloads without a separate media archive.

## D28 · Organize chats inside Sift

On 2026-12-17 use local chat preferences because the installed engine cannot synchronize WhatsApp chat pins, mute and archive status. Label the distinction in the menu. Keep up to ten pins across both types of chat so supplemental lookups stay bounded. Archive removes the pin, preserves mute and keeps a chat out of the inbox until restored. Muted and archived arrivals remain available on their rows and stay out of D25 tab totals. These actions never open history or clear read state.

Keep the preferences encrypted in a separate account-bound file in the existing owner volume. This allows multiple owner browsers to share changes without keeping a second chat list with names or content. Clear on unlink. Leave all package versions unchanged at the owner's request.

## D29 · Edit, revoke and forward individual messages

On 2026-12-17 offer editing for sent plain text without mentions and explicit deletion for everyone on eligible sent messages. The installed delete handler requests revocation. It provides no local-only delete operation. Use native forwarding to one other listed destination with a separate confirmation. Require a fresh exact source check because the gateway resolves the source by token. Exclude view-once media and fail closed when the gateway cannot verify the item.

Keep recent edits and deletion markers in bounded server memory to handle stale history. Do not store edit text in the persistent reaction or preference snapshots. A restart or missed event may leave Sift dependent on older gateway history. Measure [WhatsApp’s 15-minute edit window](https://about.fb.com/news/2023/05/edit-whatsapp-messages/) from the original send time. Recheck the gateway timestamp on the server before submitting an edit. Keep edit link previews off and never retry an ambiguous action automatically.

## D30 · Browser appearance and read controls

On 2026-12-18 share the existing theme preference between Settings and the sign-in, device and chat screens on the same origin. Store only Light, Dark or System under the browser’s theme key. Default to System. A storage failure must leave the app usable. Show known issues without reading any chat data. Keep D03 in effect. Changing the theme never grants permission for a read receipt.

## D31 · Install the client independently of linking WhatsApp

On 2026-12-18 make the web client installable with a same-origin manifest. The existing gateway link belongs to the server. Every browser or installed app still needs a valid Sift login. Do not embed account state, pairing material or a chat route in launch URLs. Keep access restricted to loopback pending a separate private HTTPS setup.

Use a small service worker in built previews. It can replace a failed network request for the root navigation with a static retry page. Do not store responses, intercept API requests, send in the background or request notification permission. Use native browser prompts only after an explicit action in Sift.

## D32 · Linking on one screen

On 2026-12-18 offer phone pairing first when the gateway awaits authentication. Keep QR available separately. Allow a short return from WhatsApp without automatically revealing or requesting a code. Sift’s 90-second display limit is independent of WhatsApp’s expiry.

## D33 · Visible stickers

On 2026-12-18 the owner chose automatic loading for visible stickers. Make a narrow exception to D05 and D19 for verified WebP stickers up to 1 MiB with a canvas up to 512 pixels per side. Keep history requests free of media downloads. Ordinary photos, audio, documents and video still require explicit requests for originals.

## D34 · Read settings and launch disclosure

On 2026-12-18 the owner chose two independent account-wide switches, both on by default. This replaces the temporary personal setting in [D16](#d16--separate-new-arrivals-in-sift-from-whatsapp-unread-counts), D25 and D30 and the local-only group behavior in [D27](#d27--complete-messaging-in-existing-groups). Keep [D03](#d03--a-visible-latest-message-is-the-read-boundary). The eye opens the same controls as Settings → Privacy. Turning one off applies to all browsers for that account. Local badges still clear.

Explain the defaults and potential visibility to senders before anyone opens a conversation. Keep the README, website, onboarding and release notes aligned using the [launch checklist](../plan.md#read-receipt-launch-checklist).

## D35 · Separate development from daily hosting

The development computer can be switched off during daily use. Target an always-on private deployment with both Sift and its gateway. Keep the Railway plan and verify the hosting arrangement before provisioning anything. Extend D31 with an optional [private HTTPS origin](SECURITY.md#private-https-origin). Keep the development preview on loopback by default, require separate browser sign-in, and bind each session to its origin. No host network changes are needed for development.

## D36 · Optional notifications while Sift is closed

The owner chose closed-app Web Push with Sift’s own mute and archive rules from D28. A phone mute cannot be inferred from this gateway. Explain this in Settings. Personal alerts, group alerts and lock-screen previews each default off. Request permission only when a chat type is enabled. Extend D31 with silent service worker alerts that return to Sift without opening a thread.

Use `web-push` for payload encryption and VAPID authentication. This adds a browser provider to the delivery path. Limit registration to the signed-in session so closing a window can preserve delivery without retaining a push address after server restart. A fresh login requires fresh opt-in. See [Web Push privacy](SECURITY.md#web-push-privacy).

## D37 · Self-hosted search and chat actions

On 2026-12-22 the owner reaffirmed [D01](#d01--one-owner-per-deployment). Sift stays self-hosted with one linked account. Exclude multi-tenancy from the roadmap.

Keep [D05](#d05--request-recent-history). Search synced text on demand in bounded batches, with no persisted index. This takes longer on large inboxes and avoids maintaining another message store. Keep group content out of ordinary Personal name filtering. Explicit all-chat message search includes groups. Search the archive separately.

Use anchored, nonmodal popovers for organization, reactions and the first message action menu. Keep confirmation dialogs for destructive or uncertain actions and forms for editing or choosing a destination.

## D38 · Curated palettes and responsive Settings

On 2026-12-22 the owner chose ten palettes with an independent True black switch. Keep Light, Dark and System separate from the palette so a device can switch modes without losing its colors. True black applies only in dark mode. Defer custom accents.

This updates the storage choice in [D30](#d30--browser-appearance-and-read-controls). Read the previous `theme` mode when `sift.appearance` is absent. Save only the mode, palette name and True black preference in this browser. If saving fails, keep the current selection in memory until reload. Appearance never changes account-wide privacy controls.

Show Settings in place of the chat list on desktop so the open conversation serves as a live preview. Use the full screen on phones with a sample conversation and browser back navigation.

## D39 · Railway hosts both services

The owner chose their Railway account for both Sift and the WhatsApp gateway. Both must work with the owner's laptop powered off. Keep the local preview for development. This confirms the hosting target in [D35](#d35--separate-development-from-daily-hosting). Keep the inbox private and the public website separate. Provisioning and production deployment still require explicit approval.

## D40 · Public HTTPS with two factors

On 2026-12-22 the owner selected Railway Hobby for the inbox, with a passphrase plus an authenticator app code. Keep the owner’s custom hostname in local deployment notes and out of public examples. Assume anyone can find the sign-in page. This replaces the private browser route proposed in D06 and D35. Keep the gateway private and the marketing site separate. Preserve local development access as a separate mode.

Provision both factors offline to avoid a public setup flow. Use [OTPAuth](https://github.com/hectorm/otpauth) in the API to validate time-based codes. The deployment needs a protected shared secret and a persistent counter for replay prevention. This adds a dependency and places trust in the hosting account. The owner must safeguard recovery material. Use one writer for the counter and keep local credentials separate.

## D41 · Temporary Railway domain first

The owner deferred the custom domain and chose local preparation only. The first approved hosted test will use a generated Railway domain. In a Railway service, take the exact generated hostname from platform metadata when no explicit origin is configured. Later an explicit HTTPS origin replaces it. Keep a single allowed browser origin and separate credentials for the trial. Keep push disabled until a valid operator contact is configured. Provisioning, publishing and real account linking each need their own authorization.

## D42 · Start at the first new message

Open a linked chat at its first observed new message and keep a divider there for that visit. A search result takes priority. Reaching the end of the newest message in focus clears that chat’s local arrivals through the loaded snapshot, including messages scrolled past. Later arrivals stay new. The independent WhatsApp switches in D34 still apply only to fully visible eligible texts.

## D43 · Count arrivals while the inbox is closed

The final browser stream used to take arrival tracking with it when push was off. Keep a separate connection for arrivals and revocations once the signed-in owner has a connected account. The extra private socket lets Sift maintain D42 across tab closure without requiring notification permission or reading history in the background. Retain the existing in-memory limits and accept gaps during downtime.

## D44 · Label status and view once replies

Use the status broadcast address in the reply context or explicit view once metadata to show a fixed label beside the reply text. A matching view once original in the same history page can also identify the reply. Preserve the exclusion of status feeds and view once media from the viewer. Explain these limits in Settings and the README.

## D45 · Separate static homepage and support

Build the homepage from `site/` with the existing Vite toolchain. Its interactive example uses fictional conversations and browser memory only. Keep the website out of the Railway app bundle. The owner chose GitHub Issues for support once the repository is public. Until then, describe availability and withhold inaccessible links. Keep the push operator’s contact private.

## D46 · Browser-only public demo

Reuse the app inbox, settings, search, voice recorder and fictional fixtures in a separate static entry point under `/demo/`. Each tab runs a local conversation script. Keep the API-backed development mock separate so visitors cannot see each other’s messages. The published demo blocks network connections through its content security policy and plays recordings from browser object URLs. No WhatsApp pairing, service worker, transcription or model provider is involved.

Cap each session at 50 outgoing messages including voice notes up to 30 seconds each. Reset cancels pending replies and revokes recording URLs. Reload starts fresh. Only appearance preferences can persist. The comparison cites the projects’ own documentation and should be reviewed again before publication.

## D47 · Installable demo and local files

Keep the demo independently installable under `/demo/` with its own manifest, name, scope and launcher colors. It needs a connection to launch. No service worker or offline message store is registered. The linked app retains its existing worker. Sift Demo uses scripted conversations, original illustrations and the same message controls as Sift. Files stay in browser memory with a 5 MiB individual and 25 MiB combined budget including recordings. Documents are available through a local download. Forwarding shares the same bytes. Reset revokes all object URLs.

Keep the current repository private during preparation. Review author metadata, public security reporting, release links and support access before changing visibility.

## D48 · Owner-managed static website upload

The owner will publish the reviewed static build through the Cloudflare Pages dashboard. Direct Upload needs no repository connection or Railway secrets. Updates require another upload or a CI workflow. Cloudflare's built-in Git integration would require a new Pages project. Keep the authenticated app, private gateway and their DNS records separate from the public website.

## D49 · Resume after an app switch

Supersede D13’s rule to close the inbox whenever the tab is hidden. Retain the mounted thread, drafts and position, mask the inbox until a fresh session check succeeds and refresh missed changes on return. Hide pairing secrets, discard recordings and keep D34’s rules for focused, visible messages. Losing authorization still closes the inbox and clears drafts.

## D50 · Optional browser trust for hosted sign-in

Keep D40’s passphrase and authenticator for every new public login. Auto-submit the completed code. To avoid repeated app switching, offer a fixed 90-day trusted browser session before code entry. Keep the default session at eight hours in memory. Reopen Personal directly for returning trusted browsers and leave every thread closed. Individual revocation is available on the device screen. Browser access is a bearer credential, so trust is opt-in and limited to private devices.

Use the existing owner volume and one API writer. Replace a bounded, authenticated snapshot on trust changes. Keep cookies, chat permissions, notifications and content out of it. This adds a small synchronous file operation to durable session changes and avoids database deployment. Follow the [restore rules](SECURITY.md#trusted-browsers) to prevent previously revoked access from returning.

## D51 · Forward to up to five reviewed chats

Extend D29 to a selection of up to five existing destinations. Review the full list and require an additional confirmation for groups. Use one native forward and a unique operation ID per recipient, preserving all server-side source and destination checks. Show partial outcomes without automatic retries. Keep the original content intact, without sending a separate caption. Only navigate when exactly one chat was chosen and confirmed.

## D52 · Local emoji data

Use the pinned English catalog from emoji-picker-element-data in both the browser and the API. Load its separate browser chunk when a picker opens, search in memory and use the system emoji font. This avoids an external service, persistent usage history and a duplicate picker framework. The API accepts only complete catalog entries or removal, excluding standalone modifiers. Older device fonts may lack newer glyphs.

## D53 · Single browser demo; remove Phase 1 mock

Supersede the dual-mock setup in [D46](#d46--browser-only-public-demo). Keep only the standalone browser demo under `site/demo/` (`npm run site:dev` or `npm run dev` → `http://127.0.0.1:4174/demo/`) and upgrade it to cover formatting, multi-page quote jumps, grouped photos with the slider viewer, virtualized history, **Known issues**, and a fictional **New chat** directory. Remove the Phase 1 API mock (`apps/api/src/app.ts`, `mockAdapter`, `fixtures.ts`, `connectionSchema`, `compose.yaml`, `.env.example`, and `apps/web/src/api.ts`). `apps/api/src/server.ts` now fails fast unless `SIFT_LINK=true`.

## D54 · Render Blueprint and agent deploy instructions

Add a root `render.yaml` Blueprint backed by `infrastructure/docker/Dockerfile.gateway` (to preserve quiet gateway logs) and strict `SIFT_GATEWAY_NETWORK=render` validation matching Railway's single-label private host and HTTPS origin guarantees. Render requires paid plans for private services and persistent disks, and live deployment remains unverified until tested on an account. Keep the Railway 1-click button off `/deploy/` until a real published template URL exists. Provide a single-source `site/deploy/agents.md` prompt served statically and copied by **Copy for agents** on `/deploy/`.

## D55 · Opt-in Umami analytics on public docs pages only

Inject Umami Cloud at static build time only when `VITE_UMAMI_WEBSITE_ID` (validated UUID) is provided, restricted by `data-domains` (defaulting to `sift.kshl.link`). Emit the script only on `/` and `/deploy/`, keeping `/demo/` at `connect-src 'none'` and keeping the self-hosted app (`apps/web/`) completely free of analytics or telemetry. This keeps forks and offline tests clean while giving the official site basic cookieless pageview counts.

## D53 · Group photos visually

The synced message contract has no album identifier. Present up to four consecutive photos from one sender within 60 seconds of the first as a grid. Require a matching member ID for incoming group photos. Split at the new-message divider, date changes and quoted or restricted media. Keep each bubble, caption, read eligibility and action target independent. Never fetch originals to build the grid.

## D54 · Window long threads without changing the read boundary

Keep fetched history in memory for search, quote lookup and the current draft. After 60 rows, measure blocks of 15 and unmount distant rows while reserving their height. Keep the prepend boundary, end, navigation targets, active media and focused controls available. This uses the browser’s intersection observer without another runtime dependency. A visible bubble maps to its logical message index. Read requests still require the actual newest message and focused, visible content.
