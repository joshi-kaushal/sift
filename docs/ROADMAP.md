# Roadmap

The first usable release is **personal text**. The mock build is a development checkpoint. Phases describe engineering order and may contain follow-up work beyond that first release.

## Conversation improvements · 1.0.1

Improve message formatting, quoted navigation, emoji entry, photo grouping and long-history performance. Make contact and chat discovery progressive. Confirm up to five destinations before forwarding. Leave captions for a later release. Preserve read privacy, existing drafts and keyboard behavior across these changes.

## Stable scope · 1.0.0

The [first stable release](releases/v1.0.0.md) adds optional 90-day trust on private browsers, session-checked chat resumption, desktop input focus and touch keyboard improvements. Verify the on-screen keyboard and read behavior on real phones. Further rendering and formatting, expanded emoji, automatic contact paging, photo grouping, virtualized history, quoted-message navigation and forwarding improvements follow separately.

## Current priorities

1. Keyboard navigation and the in-app shortcut guide are complete.
2. Anchored chat and message menus, reactions and [message search](GUIDE.md#find-a-message) are available. Validate search latency on a large synced inbox and check mobile touch behavior on a phone.
3. Reopening sent audio is verified. Check read behavior next and document gaps the gateway cannot recover.
4. [Appearance](GUIDE.md#settings-and-known-issues) includes ten curated palettes, WhatsApp-inspired Classic and a separate True black switch. Check the full-screen settings on a phone. Custom accent colors can follow later.
5. Complete the [Railway Hobby trial](RAILWAY.md) on the generated domain. Sign-in and private gateway status checks work. Verify live updates and recovery with [one owner per deployment](DECISIONS.md#d01--one-owner-per-deployment).
6. The [static site](../README.md#public-homepage) includes a client comparison, Railway guide, independently installable demo and links to the public repository. Verify link previews after the next Cloudflare Worker deployment and test installation and voice recording on a physical phone. Keep the private inbox separate.

## Delivery sequence

| Phase | Outcome | Evidence to finish |
| --- | --- | --- |
| 0 · Feasibility | Local inventory, gateway selection, contract checks | [Running image and installed OpenAPI checked](PHASE-0.md). Verify each feature against the gateway before enabling it. |
| 1 · Foundation | npm workspaces, mock API and responsive client | Local inbox, tests and mock Docker health verified. Real mobile keyboard check remains open. |
| 2 · Gateway | Private authenticated access, pairing, session recovery, contacts, chats, history and events | Spare account linked. Personal previews match phone. Live incoming reply confirmed. Verify recovery, group browsing and deeper history against the phone. |
| 3 · Messaging | Personal text milestone, then group text and richer actions | Owner confirmed two-way personal text. Delivery indicators, Sift arrival counts and account-wide read controls implemented. Verify receipt propagation on the spare phone. The linked preview includes the group messaging features below. Verify against the [group checklist](../plan.md#group-phone-checks). |
| 4 · Multimedia | Attachments and voice notes | Personal uploads, inline photo previews, voice recording and on-demand playback implemented in the linked preview. Verify native voice notes in both directions on a phone and check temporary file cleanup. |
| 5 · Refinement | Installable PWA, optional notifications, shortcuts and performance | [Installable builds](GUIDE.md#install-sift), theme controls and [keyboard shortcuts](GUIDE.md#keyboard-shortcuts) are available. Verify native installation on desktop, then phones over HTTPS. Check accessibility, slow networks, reconnect and mobile keyboard behavior. |
| 6 · Production | Always-on hosting, independent of the development PC | The [isolated rehearsal](SECURITY.md#isolated-app-recovery-rehearsal) passed for local recovery and public two-factor sign-in. Verify hosted HTTPS, mobile access, persistent storage, gateway recovery and rollback. Obtain explicit approval before deploying. |

## First usable release

- Open Personal after a busy night in Groups. Search loaded chats or use **New chat** to search synced contacts by name or available number in the linked preview. The owner confirmed a first send to a new chat. Show nonzero counts of unmuted inbox chats with new arrivals beside Personal and Groups. Sort by latest eligible activity. Show names, pictures where available, previews and times.
- Linked chats open at a divider above the first new arrival. Reaching the newest message in focus clears the local badge. The connected server counts new arrivals with all tabs closed and push off. Phone confirmation is pending.
- Identify replies to WhatsApp status updates and view once messages when synced metadata permits. Show a placeholder for the view once original. Viewing stories and opening view once content remain outside Sift.
- Read older messages by scrolling up. Keep the same message under the reader's eyes when prepending history. Distinguish unavailable history, an empty conversation and a failed request.
- Send multiline text, emoji and links. The composer opens immediately. Quote sent or received personal texts and attachments, including voice notes. Verify both directions against the phone. Receive new messages and phone-originated sends in real time. Show only supported sent, delivered, read and failed states.
- Exercise the [read and delivery rules](DECISIONS.md) with two browsers, a hidden tab, overlapping pages, a dropped response and reconnect. An identical second message sent intentionally must survive reconciliation.
- Show a meaningful attachment type and available caption when playback or download is unavailable. Leave unimplemented actions out of the interface.
- Sign in, revoke one browser, recover from a server restart and unlink separately. Verify against an approved secondary account before claiming real WhatsApp support.

## Later scope

- **Group history and stickers.** The owner confirmed that older sent group messages are visible again and stickers display inline in both personal and group chats on the spare account. Sticker sending is separate.
- **Known issues.** The [linked Settings page](GUIDE.md#settings-and-known-issues) explains the limits of arrival counts, read confirmations, synced history and reactions. Sift can miss reactions added, changed or removed while disconnected. Reconnecting can leave a reaction missing or an old emoji visible because the gateway omits reactions from history. Track better handling of future gaps. Recovering previously lost reactions is out of scope.
- **Groups and chat organization.** All, Personal and Groups filters and available sender names are in the preview. The linked preview includes group details and pictures where available, searchable participants, posting restrictions, individual mentions, metadata updates, quoted replies, media, voice notes and per-member reactions. Verify these together in a consenting test group. Sift supports its own chat pins, archive and mute preferences through the [chat menu](GUIDE.md#organize-chats). Check long-press on a phone alongside filters and persistence. WhatsApp synchronization and individual message pins are separate capabilities. Advanced group administration stays outside the MVP.
- **Message actions.** The owner confirmed reactions and quoting in Sift. Observed personal reactions now survive app restarts for up to 30 days. Compare changes and removals with the spare phone across a restart and check gaps while disconnected. The linked preview supports editing your plain text for 15 minutes after sending, revoking your own messages and forwarding eligible messages. Compare edits and deletions from the phone with the open thread and reloaded history. Test forwarding to a person and a consenting group. Review privacy before adding optional URL previews.
- **Media.** Test personal attachments on the spare phone, including captions, filename preservation, codec support and expired files. Verify native mobile file pickers, microphone permissions, interruptions and voice playback after refresh.
- **Sent attachments after expiry · post-MVP, low priority.** Decide separately whether access after expiry warrants retaining a private copy.
- **Read receipts.** Settings → Privacy has independent personal and group switches, both on by default. Verify the effect on the phone and complete the [public launch checklist](../plan.md#read-receipt-launch-checklist), including the website disclosure before distribution.
- **Phone-number pairing.** The owner confirmed [pairing by code](PHASE-0.md#phone-number-pairing) on the spare account. QR remains available. Verify session recovery after a gateway restart and phone access over HTTPS.
- **Notifications.** Optional [Web Push](GUIDE.md#notifications) uses Sift’s own mute and archive choices. Check provider delivery with the app closed on desktop, Android and an installed iPhone app. Verify silence after sign-out, during an open inbox and for muted or archived chats.

## Design throughout

Keep navigation to Chats and Settings. Desktop shows the list and search beside the thread. Mobile starts with the list, opens a full-screen thread and returns with simple back navigation. Keep the composer accessible above the keyboard. Use calm neutral colors, light and dark themes, readable type, restrained motion, accessible contrast, visible focus and generous touch targets. Use the three-bubble logo. In the inbox app, reserve “Make messaging boring again!” for welcome or authentication screens.

## Excluded

Status and Stories, Channels, a Communities interface, broadcast management, calls, payments, business catalogues, CRM tools, bots, automated or bulk messages, AI features and summaries, advertising, engagement optimization and social feeds. Keep the official app available for these tasks.
