# Changelog

Use major.minor.patch for releases. Keep pending changes under Unreleased until a version is cut.

## Unreleased

### After 1.0.1

- Removed the Phase 1 API-backed mock inbox, `/api/chats` mock routes, `compose.yaml`, and `.env.example`. `SIFT_LINK=true` is now required to run the API server. **Breaking change** for bare `docker compose up` or `npm start` without `SIFT_LINK=true`.
- Consolidated local fictional testing into the standalone browser demo (`npm run site:dev` / `npm run dev` → `http://127.0.0.1:4174/demo/`), adding formatted sample notes, a multi-page quoted-reply jump, a 3-photo collage opening in the slider viewer, virtualized long history, **Known issues** in Settings, and a fictional **New chat** directory with automatic search paging.
- Added a root `render.yaml` Blueprint, quiet-log gateway wrapper (`infrastructure/docker/Dockerfile.gateway`), and strict `SIFT_GATEWAY_NETWORK=render` support (live Render deploy unverified; requires paid plans for private services and persistent disks).
- Added **Deploy on Render**, a prominent **Copy for agents** button, and `/deploy/agents.md` to `/deploy/`. Railway 1-click template link remains pending until a template is published.
- Added opt-in, build-time Umami analytics (`VITE_UMAMI_WEBSITE_ID` + `data-domains`) strictly for `/` and `/deploy/`, leaving `/demo/` at `connect-src 'none'` and the self-hosted app telemetry-free.

### [1.0.1](docs/releases/v1.0.1.md) · 2026-12-29

- Read bold, italic, struck-through, code, list and quoted text in conversations. Message contents stay plain text on the wire.
- Select a quoted message to find its original in synced history, then return to the reply.
- Load more chat, contact and forwarding results automatically while searching or scrolling. Contact searches remain local.
- Review up to five forward destinations. Confirm groups explicitly, open a single destination on success and check individual outcomes when needed.
- Search the full local emoji catalog, pick a skin tone and insert at the cursor or react to a message.
- Group up to four nearby photos from the same sender while keeping each caption and action separate. Switch between photos in the viewer with arrows, keyboard keys, dots or swipe.
- Keep long conversations responsive by rendering nearby messages and preserving your place when earlier history loads.
- Use subtle feedback for selection, dialogs and quote navigation. Follow the device’s reduced motion preference.

## 1.0.0 · 2026-12-29

[Release notes](docs/releases/v1.0.0.md) · [Upgrade and recovery](docs/SECURITY.md#trusted-browsers)

**Before opening a chat**, review **Settings → Privacy**. Both personal and group read receipts start on across browsers. Senders, including group members, may see when you read their texts. Turn either switch off there. Sift counts arrivals it observed, so its badges may differ from WhatsApp.

### Changes since 1.0.0-rc.1

- On a private device, opt into 90 days of browser access after public two-factor sign-in. Reopen Personal directly and revoke other trusted sessions under **Manage device → Trusted browsers**. Ordinary sessions still expire after eight hours or a server restart.

- Sign in automatically when you enter or paste a six-digit authenticator code with a valid-length passphrase.

- Resume your conversation after switching apps or tabs. Sift checks your session on return and keeps background tabs from sending read receipts.

- Keep the message field focused when tapping Send so you can keep typing on mobile.

- Focus the message box at the end of the draft when opening a writable desktop chat. Phone users can read first and tap to type.

- Add the Railway deployment guide, public project links and social previews. Publish static assets from main to the verified Cloudflare Worker. Document Railway build filters.

## 1.0.0-rc.1 · 2026-12-25

### Added

- Try the installable Sift Demo with scripted replies, file attachments and local chat and message menus. Each demo session holds up to 25 MiB including voice notes, with a 5 MiB file limit.
- Add right-click message actions to the linked inbox, including copy, reply and react where available.

### Changed

- Adopt the three-bubble logo and “Make messaging boring again!” across Sift, the website, demo and README. Use brighter orange in dark mode and refresh the install icons.
- Explain why Sift exists, what it supports and when to use WhatsApp. Link the README to the public website and demo. Keep the quick start separate from the full handbook.
- Replace the homepage’s guided tour with a full-screen demo using the app inbox, scripted fictional replies, search, reactions, quotes and local voice notes. Add a comparison with official WhatsApp and other desktop clients.
- Add a standalone Sift homepage with a fictional interactive inbox, setup instructions, read receipt defaults, privacy guidance and known limitations. The site can be built separately from the linked app.

- Label replies to WhatsApp status updates and view once messages. Show a placeholder for view once content and explain the limits in Settings. Restore hover actions for mice on touch-capable devices.

- Keep the chat badge and new-message divider working for messages that arrive while every Sift tab is closed, even with notifications off.

- Open linked chats at a new-message divider. Fix lingering chat and tab badges after scrolling through a backlog, including when the last message is taller than the screen. Keep WhatsApp read receipts limited to fully visible eligible texts.

- Support a generated Railway hostname before custom DNS setup. Check app storage and server configuration before accepting traffic. Add an isolated gateway rehearsal and a local packaging command.

- Prepare Railway hosting with a public HTTPS sign-in, offline owner enrollment and an authenticator code on every new login. Route gateway requests and updates over Railway’s private service address. Document first login, gateway key recovery and startup on a root-owned volume.

- Add an offline Docker rehearsal for first-time setup, sign-in after restart and recovery of the owner file and notification signing keys using fictional credentials.

- Choose from ten palettes in **Settings → Appearance**. Preview changes in light or dark mode and follow the device theme. **True black** is available only in dark mode and remembers your choice. Settings now opens in the desktop sidebar or fills the screen on mobile.

- Reopen named MP3 and Ogg attachments when the gateway stores them as `.mpga` and `.oga`. Recognize the `audio/wave` content type for WAV files. Remove the resolved audio warning from Settings.

- Search synced messages across personal and group chats, or search archived chats separately. Jump to a match in context, navigate highlights and load earlier messages.
- Open chat actions, message options and reactions beside their controls. Keep destructive confirmations explicit. Reuse unchanged chat previews and date formatters.

- Add keyboard shortcuts for chat navigation, new chats, message search and the composer. Open the guide with Ctrl+/ (⌘+/ on Mac) or from Settings.

- Simplify account and chat wording, remove the linked inbox footer and place Install Sift alongside Sign out and Unlink device.
- Add optional silent Web Push for personal and group messages, including when Sift is closed. Alerts and previews start off. Sift respects its own mute and archive settings. Phone mutes do not sync.

- Allow an optional private HTTPS address for the linked app. Keep local setup on loopback and require an independent sign-in at each address.

- **Privacy change for new and existing users.** Read receipts now start on for both personal and group chats. Senders may see when you read their texts. Review both account-wide switches in **Settings → Privacy** before opening a conversation. The eye icon opens the same settings.
- Offer **Reload Sift** on the sign-in and device screens when an open window is running an older client. Leave reload timing to the owner.
- Keep sent group messages visible after switching chats by matching the group address in gateway history. Apply the same rule to live updates, reactions and edits.
- Show eligible WebP stickers inline in personal chats and groups when they enter the visible area. Keep full photos and files on demand.

- Explain when the 15-minute WhatsApp edit window has closed. Keep an unfinished correction available to copy and block expired edits before sending them to WhatsApp.

- Reveal the chat menu below the date on row hover or keyboard focus. Right-click or hold a chat to organize it without opening the conversation.

- Start typing or reacting immediately in an opened personal conversation. Quote messages from either participant, including photos, files and voice notes.
- Show the number of chats with unseen arrivals beside Personal and Groups when positive. Personal remains the default.

### Added

- Link the spare WhatsApp account with a temporary phone-number pairing code. Keep QR available on request. Hide the code when switching apps and clear it after 90 seconds.

- Install Sift from the device screen or Settings in supporting browsers. Launch in a standalone window with branded icons. Show a retry page for offline launches without caching chat data.

- Open Settings in the linked inbox. Choose a browser theme and review known issues with reactions, audio, counts, delivery ticks and history. The theme also applies to sign-in and device management.

- Edit your own plain text, confirm deletion for everyone on your own messages, or forward an eligible message to one personal chat or group. Refresh bubbles and previews after supported edits and revocations.

- Pin, mute, archive and restore personal and group chats in the linked inbox. Preferences persist across Sift browsers and restarts. Muted and archived conversations stay out of tab totals. WhatsApp settings remain unchanged.

- Open group info, search participants, check posting rights and mention individual members in text. Group changes refresh automatically.
- Send and open eligible group media, documents and voice notes. React to a message and see observed reactions grouped by emoji.

- Send group text and emoji, quote your own messages or another member, and check the group name above the composer. Keep drafts and delivery recovery scoped to the selected group.

- Record a personal voice note, stop to listen, then discard or send it. Open eligible synced voice notes on demand. The microphone stops when the tab is hidden.

- Attach a photo, video, audio file or document in a linked personal chat. Choose, paste or drop one file, preview it, add a caption and send explicitly. Open supported synced files on demand for playback or download.

- Start a personal chat from saved contacts in the linked inbox. Search by name or available phone number, reopen a known chat or compose a first text without synced history.
- Quote a sent or received personal text. Keep the selected quote with the in-memory draft and any manual resend. Display available quoted text in synced messages.
- Reveal the reaction and reply controls when hovering anywhere across a message row, tapping on touchscreens or focusing the controls by keyboard.

- Show synced photo previews inside personal conversations. Tap to open the original. Eligible photos without a usable preview keep the **View photo** button.

- Added a per-message reaction picker for sent and received personal messages. Choose an emoji, change it or remove your own reaction after enabling replies.

- Added on-demand viewing of eligible JPEG and PNG photos and live incoming reactions on outgoing personal messages in the linked preview.

- Added personal delivery indicators and new-arrival badges for messages observed in Sift.
- Added All and read-only Groups to the linked Personal inbox, along with available sender names, profile thumbnails and a notice for single-message histories.
- Added event-driven personal chat updates, reconnect refresh, offline drafts and opt-in text replies from the linked spare account. Timed-out sends remain visible for ID-based reconciliation and require confirmation to resend.
- Documented the personal messaging workflow, engineering rules, delivery plan and security boundaries.
- Selected a WAHA image for validation and recorded gaps in gateway documentation and runtime evidence.
- Licensed Sift under the [GNU AGPL v3](LICENSE) (`AGPL-3.0-only`).
- Added a local fictional inbox with Personal-first filtering, search, paged history, theme settings, per-chat drafts and mock text sends.
- Added shared runtime schemas, an in-memory adapter, REST endpoints, browser tests and an optional Compose configuration.
- Added an opt-in local preview for spare-account pairing with one-time owner setup, passphrase login, private QR display, connection status, sign-out and confirmed unlink. Default development still uses fictional data.
- Added a separate read-only Personal view for the linked spare account, with paged chats and history, search, manual refresh and attachment labels.
- Extended mobile and desktop tests to check that opening a single preview shows multiple messages and loading older history prepends them.

### Fixed

- Document the private gateway port required on Railway. Show a retry message when the first gateway check fails and continue checking automatically.

- Reopen supported sent files on demand when WhatsApp wraps their metadata in a document with or without a caption.

- Match explicit read and played receipts when the gateway uses different verified phone and linked addresses for the same outgoing message. Keep earlier messages independent of later receipts.

- Keep observed personal reactions across reloads, changes of chat address and local app restarts. Remember the latest reaction or removal for each participant for up to 30 days in an encrypted, account-specific cache.

- Matched reactions across linked-device and phone identifiers confirmed by the gateway. Made the reaction picker available directly on personal messages, including confirmed sends still waiting for a history update.

- Fixed incoming reactions being dropped when the other phone referenced a sent message from its own perspective. Show each person’s reaction separately.

- Clarified that the eye icon controls Sift’s own mark-as-read requests. It leaves WhatsApp privacy settings unchanged.

- Eli Parker’s fictional photo now opens in the chat and viewer. A failed download still shows an unavailable attachment.
- Pinned the Docker build to a verified Node 22 image and check that its executable is nonempty before installing dependencies.

No application version has been released.
