# Sift handbook

[Overview](../README.md) | [Local demo](#public-homepage) | [Pairing](#local-pairing-preview) | [Using Sift](#using-sift) | [Privacy and read receipts](#new-messages-ticks-and-read-receipts)

The website demo runs entirely in your browser. The development mock below shares its fictional conversations through a local API. For real pairing use the [separate Docker setup](#local-pairing-preview).

## Run locally

Use Node.js 22.12+ on the 22.x line or Node.js 24.x, with npm. From the repository root run

```sh
npm ci
npm run dev
```

Open [the Vite inbox](http://127.0.0.1:5173). The dev server proxies `/api` to Express on port 3100. For a built preview instead, stop the dev process, run `npm run build` and then `npm start`. Open [the built inbox](http://127.0.0.1:3100). Both modes work without Docker, environment variables or WhatsApp credentials.

Start in Personal. Try filtering by name, switching chats with an unfinished draft, scrolling up in Maya’s thread or opening the print. Use Enter to send on desktop and Shift+Enter for a new line. Thread search covers loaded messages. Settings controls the theme. Sending changes only the mock server. Other tabs need a refresh.

## Public homepage

The official [Deploy Sift website](../.github/workflows/pages.yml) workflow builds the public site for selected pushes to main. It checks the custom domain’s account, Worker name and environment before deploying only `site/dist/` to the existing Cloudflare Worker. Keep the deployment token in the repository’s Actions secrets. The separate Pages Direct Upload instructions below are for manual hosting.

After `npm ci`, run `npm run site:dev` to open the [local homepage](http://127.0.0.1:4174/). The [comparison](http://127.0.0.1:4174/#compare) links to the client documentation. The [full-screen demo](http://127.0.0.1:4174/demo/) reuses the app’s inbox with a separate in-memory data source for each tab. Try asking about the last deploy, replying in a group, searching, reacting or changing the theme.

The static demo needs no account or API. Contacts follow scripts and acknowledge voice notes without listening to them. Each session allows 50 sends, including recordings of up to 30 seconds each. Files are limited to 5 MiB each and 25 MiB in total, including voice recordings. Drop or paste a file, or choose the paperclip. The demo previews supported images, video and audio. Click the filename to save a local copy of a document. Install Sift Demo to open it separately from a linked inbox. It needs a connection at launch. Recording requires localhost or HTTPS and microphone permission. Reset or reload to clear chats and recordings. Appearance preferences can persist. The development mock at port 5173 still shares state through its own server.

Run `npm run site:build` for the standalone static build. Stop the development server before running `npm run site:preview` on the same port. The [deployment guide](http://127.0.0.1:4174/deploy/) walks through owner enrollment and both Railway services. Check its image digest and settings against `compose.link.yaml` and `compose.rehearsal.yaml` when updating WAHA.

For [Cloudflare Pages Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/), select the built `site/dist/` folder or zip all its contents. Keep `index.html`, `_headers`, `robots.txt`, `sitemap.xml`, `assets/`, `deploy/`, `demo/` and `social/` at the archive root. The static site requires no environment variables. Keep the project folder and `.local/` private. Confirm the three pages work on the preview hostname. Attach `sift.kshl.link` in the Pages project's [custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/) and verify all three pages and their social preview images over HTTPS. Use a new deployment on the same project for updates. Keep the authenticated inbox on its own hostname.

## Verification

During development, run the tests for the behavior you changed. For example, run `npx vitest run tests/web.test.tsx` for the mock inbox and `npm run build` followed by `npx playwright test tests/personal.spec.ts` for the simulated linked composer. Before a release, run all checks below.

```sh
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:e2e
```

The browser suite starts a separate mock on port 3199. Use a Playwright Chromium installation or set `$env:PLAYWRIGHT_CHANNEL = 'chrome'` in PowerShell for installed Chrome. For a project-local browser install set `$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD/.local/browsers"` before `npx playwright install chromium` and keep it set for the test run.

## Optional Docker preview

The default Compose configuration builds the web app into the API image. Run `docker compose up --build --wait` and open the built inbox. When the local Node preview is already using port 3100, set `$env:SIFT_PORT = '3110'` in PowerShell before starting Compose and open [the Docker inbox](http://127.0.0.1:3110). Stop it with `docker compose stop`. The separate `gateway` profile has no published port or route to the mock. Reserve it for the [unpaired checks](PHASE-0.md#unpaired-checks).

## Local pairing preview

For hosted testing, see [Railway preparation](RAILWAY.md). The first trial can use a generated Railway address. No domain purchase is needed.

For development, use only an approved secondary WhatsApp account on a trusted computer. The local gateway can read and store decrypted history after linking. The requested 30 days and 100 initial messages per chat are best-effort settings. See [local access and storage](SECURITY.md#local-pairing).

On first install only, run `node scripts/setup-link.mjs` from the project root. Keep the generated files under `.local/pairing` private. Start or rebuild with Docker Desktop running.

```sh
docker compose --env-file .local/pairing/link.env -f compose.link.yaml up -d --build --wait
```

1. Open [Sift pairing](http://localhost:3120/) in Chrome on this computer. Use the exact hostname and port shown.
2. Copy the code from `.local/pairing/setup-code.txt` into the setup form. Choose a unique passphrase of at least 14 characters and save it securely. Subsequent sign-ins use only the passphrase.
3. Switch WhatsApp to the approved number first. Choose **Link account** if shown. If a session failed, check WhatsApp for restrictions before choosing **Retry connection**. Enter that number with its country code and choose **Get pairing code**. In WhatsApp choose **Linked devices → Link a device → Link with phone number instead**. Verify the device and enter the eight characters shown in Sift. Keep the code private. For a second screen choose **Use QR code instead**.
4. Wait for **WhatsApp connected** and verify the device on the phone. Signing out leaves the phone link active. To revoke it, use **Unlink device** and verify removal on the phone. Revoke on the phone directly if needed.

Stop both services with `docker compose --env-file .local/pairing/link.env -f compose.link.yaml stop`. Stopping preserves volumes. Check link status after restarting. Keep the preview on loopback.

## Using Sift

### Message and chat menus

Right-click a chat or hold it on a touchscreen to pin, mute or archive it. Use the archive button to find it again. Right-click a message to see the available actions for that message. On touchscreens tap the message row, then the three dots. Selecting text leaves the browser’s native copy menu available. Copying a message explicitly puts it on the device clipboard, which can outlive the demo session.

### Browse chats

After signing in, choose **Open personal chats**. The inbox starts in **Personal**. Choose **All** or **Groups** to open a group and send a text. Each page filters up to 30 recent gateway chats. Search by name in the selected tab. More chats load as you scroll or search. Use **More results** to advance manually when needed. [Message search](#find-a-message) can look beyond that list.

Open a conversation and scroll up for older messages. When the linked device only has one message, check the phone for earlier history. Names and profile pictures can be missing. Sift shows initials when a thumbnail is unavailable.

While the inbox is open, incoming changes trigger a refresh of recent chats and the selected thread. Sift also rechecks every 30 seconds and after reconnecting. Use the refresh icon for a manual check. Switching apps or tabs keeps the conversation and draft in memory. Sift checks your session on return. Recording stops and unsent voice notes are discarded when you leave. Use the back arrow beside Sift to manage the device or sign out. Ordinary sessions last eight hours or until the server restarts.

### Trust a private browser

On the public HTTPS sign-in page, enter your passphrase and optionally select **Trust this browser for 90 days** before entering the six-digit code. The last digit submits the form. Use this only on a private, screen-locked device. Anyone with access to that browser profile can read and send messages. Trust is specific to that browser and address, expires 90 days from sign-in, and survives closing the app and restarting the server. Sift reopens Personal without selecting a conversation. Clearing site data or changing either owner credential requires signing in again.

Choose **Manage device → Sign out** to end access here. If you lose a device, sign in elsewhere and open **Manage device → Trusted browsers**. Identify the other browser by sign-in time, choose **Revoke access** and confirm. This keeps WhatsApp linked. Unlinking signs out all browsers. You can trust up to 16 browsers. Adding another signs out the oldest trusted browser.

### Install Sift

An open window can still be using the previous app after an update. If the sign-in or device screen offers **Reload Sift**, copy any drafts you want to keep and reload. Older windows without this notice can be refreshed manually. For example, an outdated window can show **View photo** for a sticker and fail to display it.

On this computer open [the local preview](http://localhost:3120/) in a regular browser window. Choose **Install Sift** on the sign-in or device screen, or open **Settings → Install Sift** in the inbox. The button opens the browser’s install prompt when available. Otherwise it shows manual steps. The installed app opens in its own window and still needs the Sift server. If a launch fails after the app has been online, supported browsers can show a retry screen. No messages or media are cached for offline use.

**Phone access.** A phone’s localhost points to the phone itself. The local preview supports an optional [private HTTPS address](SECURITY.md#private-https-origin). A separate [public HTTPS mode](SECURITY.md#railway-public-sign-in) requires a passphrase and a six-digit authenticator code on each new login. The gateway stays private. Hosting and physical phone access still need verification. Browsers using the same server share its WhatsApp link.

On iPhone use [Safari’s Share → Add to Home Screen](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios). On Android use the [install option in Chrome’s menu](https://support.google.com/chrome/answer/9658361?hl=en&co=GENIE.Platform%3DAndroid).

**Linking on the same phone.** Sift offers [phone-number pairing](https://faq.whatsapp.com/1324084875126592) while the gateway is waiting to link. Sift hides the code when you switch away. Return and select **Show code again** if needed. Sift clears the display after 90 seconds. WhatsApp controls actual validity. Once connected, other browsers on that server just need the Sift passphrase.

### Find a message

- **Across chats** — Type in the sidebar, then press **Enter** or choose **Search messages in all chats**. This includes personal and group conversations even from the Personal tab. Open Archived to search archived chats separately. Choose **Search more messages** to continue in batches. Only history synced to the gateway is available.
- **In a chat** — Choose the magnifying glass or press **Ctrl+Shift+F**. Sift highlights matches alongside surrounding messages. **Enter** moves to an older match and **Shift+Enter** moves to a newer one. Choose **Search earlier messages** to include another page.
- **Read receipts** — Searching and opening a result in search mode stay passive. Leaving search resumes the usual rules for the focused chat. Sift keeps the results in memory. Edit the sidebar query or close the results to clear them.

### Keyboard shortcuts

Open **Settings → Keyboard shortcuts** or press **Ctrl+/** for the guide. On Mac, use **⌘** instead of **Ctrl**.

- **Ctrl+K** focuses chat search. Use **↓** and **↑** to move through results without opening them. Press **Enter** to open the focused chat.
- **Ctrl+Shift+K** opens New chat when linked and online.
- **Ctrl+Shift+F** searches loaded messages in the open chat. **Ctrl+.** returns to the message box.
- **Esc** dismisses a dialog, search, picker or quoted reply before leaving the chat. Typed drafts stay in memory until you reload.

### Settings and known issues

Open the gear beside **Refresh chats**. Settings replaces the chat list on desktop and fills the screen on mobile. Your open chat and unsent draft stay in place.

In **Settings → Appearance**, choose **Light**, **Dark** or **System** to follow your device. Tap a palette to preview it immediately. Choose from Sift, Classic, Midnight, Forest, Lavender, Mocha, Rose, Nord, Monochrome and Obsidian.

Obsidian pairs orange accents with a black chat background in dark mode. Turn on **True black** to make both the chat and sidebar backgrounds pure black with any dark palette. Light mode disables the switch. Sift remembers your choice when dark mode returns, including when System follows your device.

Sift remembers these choices in this browser and applies them at sign-in and in the inbox. If storage is blocked, changes last until reload. **Reset to defaults** restores Sift, System and True black off.

**Known issues** explains gaps in reactions, tab counts, gray ticks and incomplete history. Use the back arrow to return to Settings or Escape to close it. [Privacy](#new-messages-ticks-and-read-receipts) controls how Sift marks incoming texts as read.

- **Status replies.** A “Reply to status” label identifies a reply to a WhatsApp story. Open WhatsApp to see the original status.
- **View once messages.** Sift shows a placeholder and labels replies without opening, previewing or forwarding the original. Use WhatsApp on your phone to view it if it’s still available. Missing messages or reply details in synced history can leave either label unavailable.

### Notifications

Open **Settings → Notifications** in the linked app. Personal chats, group chats and message previews start off. Turning on a chat type can prompt for browser permission. Previews can put the chat name and a short text excerpt on your lock screen. With previews off, the alert identifies only Sift and the type of chat.

- Mute or archive a chat **in Sift** to silence it. WhatsApp mute settings do not sync to Sift.
- Sift requests silent alerts while this browser’s inbox is closed. Clicking one returns to Sift without selecting a conversation. A busy chat can produce a single alert for its latest message. Alerts can replace an earlier alert of the same type.
- The server can send Web Push while the tab or installed app is closed. It needs a running server, connected gateway and active Sift sign-in. Alerts stop on sign-out, unlink, session expiry or a Sift server restart. Enable alerts again after signing in. An alert already sent may still arrive.
- Use a browser that supports [Web Push](https://developer.mozilla.org/en-US/docs/Web/API/Push_API) on localhost or HTTPS. On iPhone and iPad use a [Home Screen web app](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) on iOS or iPadOS 16.4 or later. Browser policies, operating system settings and connectivity affect delivery. Closed-app delivery still needs verification on real devices.

For self-hosting, put `SIFT_PUSH_CONTACT=https://your-domain.example/contact` in the ignored `.local/pairing/push.env` file, replacing the example with your public contact page or a `mailto:` URI. Recreate the Sift app service to load the setting. Leave it unset to disable Web Push. See [Web Push privacy](SECURITY.md#web-push-privacy).

### Organize chats

In the linked inbox, hover anywhere on a chat and select **…** below the date. You can also right-click or hold the row for half a second. With a keyboard, Tab from the chat to its menu button and press Enter. These actions open the menu without opening the conversation. Changes apply across your Sift browsers. Your WhatsApp settings stay unchanged.

- **Pin chat** keeps up to ten chats at the top across all filters. Pinned chats are ordered by recent activity.
- **Mute chat** silences Sift notifications and removes the chat from the Personal or Groups tab total. A quiet marker on the row still shows new arrivals. Unmuting restores the count if those messages remain unseen.
- **Archive chat** removes its pin and moves the conversation out of the inbox until you unarchive it. New messages stay there. Use the archive icon beside search and choose Personal, Groups or All. Use **…** again to restore the chat. Muting survives archiving.

Sift stores encrypted preferences on the private server. Signing out or restarting keeps them. Unlinking clears them. An older pin or archived conversation can be unavailable if the gateway no longer resolves its exact chat ID.

### Send a personal text

Open an existing chat or choose **New chat** beside the refresh button. Search saved contacts by name or available phone number. Spaces, parentheses, dots and dashes in a phone number are fine. The picker uses named personal contacts synced to the linked device. More results load as you type or scroll. Contact names and phone numbers are matched in your browser.

Selecting someone opens available history without sending anything. A contact can have no synced messages even if older ones exist on your phone. Check the recipient before sending. The composer sends **real WhatsApp messages from your linked account**. Click the arrow or press Enter on desktop. Shift+Enter starts a new line. On a phone, Enter starts a new line and the send arrow sends the message. In-memory drafts survive chat switches and disappear on reload or sign-out. Offline sending is disabled.

Use `*bold*`, `_italics_`, `~strikethrough~` or backticks for code. Begin a line with `- ` for a bullet or `> ` for a quotation. Messages are sent with the characters you typed. Sift formats them for display and treats HTML as text.

To quote a sent or received message, including a file, photo or voice note, hover anywhere across its row and choose **Reply to message**. On a touchscreen, tap the row to reveal the controls. Keyboard users can Tab to the reply arrow. Check the excerpt above the composer, then type and send. Cancel the quote with **×** or Escape to keep your typed draft. The selection follows the draft if you switch chats.

Select a linked quote to highlight the original. **Back to reply** returns you to the message you were reading. Sift checks up to ten additional pages of synced history. Missing or ambiguous originals may be unavailable. Status and view-once replies have no jump.

Up to four consecutive photos from one sender within a minute can appear together. A grid is a visual grouping. Each tile has its own caption and message actions. Open a tile to request the original.

If Sift shows **Delivery unknown**, check the phone before resending. Sift will try to match the message in recent history by ID. It never retries a send automatically. Resending uses the original quote and creates a new message that may duplicate the first one.

### Edit, delete or forward a message

Hover over the message row or tap it on a touchscreen, then select **…** next to Reply. The menu lists available actions for that message.

- **Edit message** updates your own plain text within [15 minutes of sending](https://about.fb.com/news/2023/05/edit-whatsapp-messages/). If time runs out, you can copy your edit before closing the editor. Your composer draft stays separate. Messages with mentions and attachment captions cannot be edited here.
- **Delete for everyone** asks WhatsApp to revoke your own message after confirmation. Check the conversation and preview first. Recipients may have already read or saved it.
- **Forward message** sends an eligible text or verified attachment to up to five other existing chats. Pick people or groups, choose **Review**, confirm any groups and select **Forward**. One confirmed choice opens that chat. Multiple successes leave the original chat open. If any result is uncertain, check WhatsApp before repeating it. Sift uses WhatsApp forwarding without downloading the attachment to your browser. View-once media is excluded.

The gateway can reject older or unavailable messages. If Sift cannot confirm a change, check your phone before trying again. Sift remembers observed edits and deletions in server memory for up to eight hours. After a restart, expiry or a missed update, the gateway's synced history determines what appears. Live phone verification is still pending.

### Send a group message

Choose **Groups** or **All** and open an existing group. Check the group name above the composer. Send text or emoji with the arrow, or press Enter on desktop. Shift+Enter adds a line. Hover over a message row or tap it on a touchscreen to quote it, including your own messages. Each group keeps its own draft.

Group messages go to the entire group from your linked account. A single tick indicates a send acknowledgement. Sift makes no claim that every member received or read the message. WhatsApp controls who can post. If a send is uncertain, check the phone before trying again.

Select the group title or **Group info** to see the picture, description, posting rules and searchable participants. Sift uses available names, numbers or a short member label. Changes to group details and membership refresh the open group. Use **Refresh group info** to check again. If Sift cannot confirm your posting rights, you can still browse the synced history.

To mention someone, type **@** followed by their name or number, or tap the @ button. Select a participant by tapping or pressing Enter. Check the name above the composer. Deleting the numeric tag removes the mention. Select up to 20 other participants per text. A typed name alone sends plain text.

You can also send files and voice notes, open eligible media, and react to individual messages. Matching emoji from different members show a count. **Mark group chats as read** controls read requests separately from personal chats. See the [group test checklist](../plan.md#group-phone-checks).

### Attach a file

In a linked personal or group conversation, click the paperclip, paste a file into the composer or drop it into the thread. Review the recipient, filename and size. Add an optional caption of up to 1,024 characters and choose **Send**. Your typed text draft stays separate. Cancelling discards the selection. Files can contain private metadata.

| Format | Limit per file | Delivery |
| --- | --- | --- |
| JPG, JPEG, PNG | 8 MiB | Photo |
| MP4 | 16 MiB | Video without conversion |
| MOV, WebM | 16 MiB | Named file |
| MP3, WAV, M4A, OGG, Opus, FLAC | 16 MiB | Named audio file |
| PDF, UTF-8 TXT and CSV, DOCX, XLSX, PPTX | 16 MiB | Document |

Send one file at a time. Upload progress covers the transfer to Sift. The sending indicator then waits for the gateway. If delivery is unknown, check WhatsApp before dismissing the warning and selecting the file again. Sift keeps no upload queue.

Tap an eligible synced filename to fetch the file on demand. Compatible audio and video can play in the browser. Choose **Download** to save a copy. A file may be unavailable if expired, oversized, view-once or missing the metadata needed to verify it.

### Voice notes

In a linked personal or group chat, leave the message box empty. Tap the microphone to record. Allow microphone access when prompted. Tap **Stop** to listen, then **Send** or **Discard**. A selected quote applies to the voice note. Switching tabs or closing the dialog stops the microphone and discards the unsent clip.

Recording needs a compatible browser on localhost or HTTPS. Clips stay in the tab until you send them. The recorder stops at five minutes and rejects clips over 8 MiB. If delivery is unknown, check WhatsApp before recording another note.

Tap a synced **Voice note** button to fetch the clip, then press play. Playback sends no played receipt. An unavailable clip may appear as a label only.

### Photos and reactions

Small WebP stickers load automatically when visible in an open personal or group chat. Sift displays static and animated WebP in the browser. Select **Retry sticker** if a download fails. Unsupported formats, view-once content, stickers over 1 MiB or 512 pixels per side, and missing or expired files may be unavailable. Sticker sending is outside this preview.

- In personal and group chats, photos with a synced thumbnail appear directly in the conversation. The small preview can look soft. Tap it to open the original JPEG or PNG up to 8 MiB. If there’s no usable preview, select **View photo**. Sift skips view-once messages, photos quoting other media and files without verifiable metadata. If WhatsApp can no longer supply the file, check your phone.
- Keep the inbox open to receive new reactions on personal and group messages. Your reaction is labeled **You**. Sift remembers observed reactions and removals across refreshes and app restarts for up to 30 days in a [bounded encrypted cache](SECURITY.md#data-handling). Unlinking clears it. The gateway omits reactions from history, so earlier losses and changes missed while disconnected cannot be recovered. A missed removal can leave a stale reaction visible.
- Hover over the message row or tap it on a touchscreen to reveal the **smile-plus**. Check the preview and pick an emoji to send it immediately. Reopen the picker to change it or select **Remove my reaction**. The smiley in the composer inserts an emoji at your cursor or replaces selected text. Search by name, switch categories or choose a skin tone. **More emoji** opens the same catalog for reactions. The device font determines which symbols are visible. If Sift cannot confirm a reaction, check WhatsApp before trying again.

### New messages, ticks and read receipts

- **Personal** and **Groups** each show how many unmuted inbox chats have unseen arrivals in Sift. A chat with five new messages adds one to its tab. Zero badges stay hidden. Search leaves the totals unchanged.
- **Catching up.** Open a chat to jump to the first new message Sift can find. A divider marks where you started until you leave. Sift checks up to ten pages and labels partial counts as loaded. Reaching the end of the newest message in the focused chat clears the local badge, even with receipts off. Only fully visible eligible texts can trigger WhatsApp read receipts.
- **While Sift is closed.** After signing in and connecting, you can close every tab or the installed app. The running server keeps counting arrivals even with notifications off. It shares up to 4,096 activity records across browsers for up to eight hours. Restarting the server or unlinking clears them. Sign in again after a restart to resume tracking. Messages missed during a gap can appear in history without a new badge or divider.
- **Outgoing ticks** reflect the gateway's acknowledgement for each message. One tick means sent, two gray ticks mean delivered and two blue ticks mean read. Gray ticks can remain even when a later message turns blue. They mean Sift has no read confirmation for that particular text. Both privacy switches control incoming messages only. A clock means pending. Unknown delivery states have no tick. Groups have no delivery indicators.
- **Settings → Privacy** has two independent switches, **Mark personal chats as read** and **Mark group chats as read**. Both start on. The eye icon in a chat opens the same account-wide settings. Changes survive sign-out and restart. Unlinking resets them. Your WhatsApp privacy settings stay the same.
- **What counts as read?** Sift waits until the chat has focus and the newest message is visible. Only fully visible, verified incoming texts are eligible. List previews, search, background tabs and scrolling through older history stay passive. Turning a switch off stops future requests for that chat type. It cannot recall a receipt already sent. Phone synchronization is unverified, and older messages or attachments may remain unread.
