<p align="center">
  <img src="apps/web/public/sift.svg" width="82" height="82" alt="" />
</p>
<h1 align="center">Sift</h1>
<p align="center"><strong>Make messaging boring again!</strong></p>
<p align="center">An open-source, self-hosted WhatsApp client that debloats your inbox. No stories, channels or communities. And definitely no AI.</p>
<p align="center">
  <a href="https://sift.kshl.link/">sift.kshl.link</a> ·
  <a href="https://sift.kshl.link/demo/">Try the demo</a> ·
  <a href="#self-host-sift">Self-host</a> ·
  <a href="https://sift.kshl.link/deploy/">Railway guide</a> ·
  <a href="docs/GUIDE.md">Handbook</a> ·
  <a href="docs/ROADMAP.md">Roadmap</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

![Sift in dark mode with a fictional chat open, personal conversations on the left and groups in their own tab](docs/assets/inbox.png)

## Why Sift?

I built Sift because I was tired of opening WhatsApp to reply to a friend and getting sidetracked. It felt like a new feature showed up every day. Between the AI prompts, Channels and broadcasts, more and more of the app was devoted to things neither I nor the people I talk to cared about. I just wanted to have a conversation.

Sift opens in **Personal** every time. If a group gets 300 messages overnight, you can still find the friend who asked if you’re free for lunch. **Groups** is one tap away, and **All** brings both lists together.

### What you can do in Sift

- **Catch up** on personal and group chats. Jump to the first new message Sift saw, search one conversation or find a phrase across synced chats.
- **Reply** with text, a quote, an emoji reaction or a voice note. Mention someone in a group, share a photo or send a video, audio file or document.
- **Organize your inbox.** Pin, mute or archive chats and choose which notifications you get. These settings stay in Sift.
- **Make it yours.** Install Sift on your phone or desktop, use keyboard shortcuts and choose from ten palettes with light, dark and true black options.

### What you can’t do in Sift

- **Make or answer voice and video calls.** Use WhatsApp for calls. You can still send and play voice notes in Sift.
- **Post or view Status updates (stories).** Sift can label a reply to a story. Open WhatsApp to see the original.
- **Open view-once messages.** When the synced message includes enough information, Sift shows a placeholder and labels replies.
- **Browse Channels, manage Communities or send broadcasts.** Sift focuses on personal and group chats.

There’s no AI assistant, chatbot, generated summary or advertising. Search looks for the words you type.

## Try the demo

[Open the demo](https://sift.kshl.link/demo/) and try replying to a message, recording a voice note or forwarding a file to a group. The conversations are fictional and the replies are scripted. You don’t need a WhatsApp account or a sign-in.

You can also [run the demo locally](docs/GUIDE.md#public-homepage).

| Demo limit | What to expect |
| --- | --- |
| 50 sends | Each tab gets its own inbox. Reset or reload to start over. |
| 5 MiB per file | Preview supported photos, audio and video. Save documents such as PDFs locally. |
| 25 MiB total | Includes voice notes of up to 30 seconds each. Recording requires microphone permission. |

The demo keeps conversations and files in memory. Only appearance preferences can persist. **Install Sift Demo** opens a separate app that needs a connection at launch.

## Self-host Sift

Each instance serves **one owner and one WhatsApp account**. Sift’s server and its private WAHA gateway can access decrypted messages. Use a host you trust. Keep the gateway and both data volumes private.

> [!WARNING]
> Sift is experimental, unofficial and independent of WhatsApp and Meta. Linking can lead to account restrictions. Start with a secondary account and keep the official app available.

### Local pairing

Use Node.js 22.12+ on the 22.x line or Node.js 24.x, npm and Docker. From the repository root, run `npm ci` to install dependencies. Run the setup helper once, then start the two local services.

```sh
node scripts/setup-link.mjs
docker compose --env-file .local/pairing/link.env -f compose.link.yaml up -d --build --wait
```

1. Open `http://localhost:3120/`. Use the code in `.local/pairing/setup-code.txt` and choose a unique passphrase.
2. In WhatsApp, open **Linked devices**. Use the phone number code on one screen or scan the QR code from another.
3. Review **Settings → Privacy** before opening a chat. Keep everything in `.local/` private.

See the [pairing and unlinking guide](docs/GUIDE.md#local-pairing-preview) for the complete flow. The local setup listens on loopback. For public hosting, follow the [Railway guide](docs/RAILWAY.md) for HTTPS, passphrase and authenticator enrollment, persistent volumes and recovery.

## New messages, ticks and read receipts

> [!IMPORTANT]
> Personal and group read receipts both start **on**, including after upgrading from the older per-chat setting. Reading to the newest message in a focused conversation can clear your phone’s unread reminder and show senders, including group members, that you read their texts. Turn either switch off in **Settings → Privacy** before opening a chat. The switches apply across your Sift browsers.

Tab badges count chats with new messages that Sift observed. Five new messages in one conversation add one to the tab. Sift clears its local reminder when you reach the end, even with receipts off. Restarts, connection gaps and reads on other devices can produce different counts on your phone. [How unread counts and ticks work](docs/GUIDE.md#new-messages-ticks-and-read-receipts)

## Project status

[Sift v1.0.1](docs/releases/v1.0.1.md) is the latest stable release. The linked client works locally. Hosted sign-in and private gateway status checks work on Railway. Live updates on Railway, Render Blueprint deployment, recovery on persistent volumes and physical phone checks remain open.

Hosted sign-in can [trust a private browser for 90 days](docs/GUIDE.md#trust-a-private-browser). Select the option before entering your authenticator code. Anyone using that profile can read and send messages. Revoke access under **Manage device → Trusted browsers**.

Keep WhatsApp handy for gaps in synced history, expired attachments and reactions sent while Sift was disconnected.

See [known limitations](docs/GUIDE.md#settings-and-known-issues) and the [roadmap](docs/ROADMAP.md).

## Public homepage

The [homepage](https://sift.kshl.link/), [client comparison](https://sift.kshl.link/#compare), [Railway deployment guide](https://sift.kshl.link/deploy/) and [demo](https://sift.kshl.link/demo/) share one static build. After `npm ci`, use `npm run site:dev` to preview them locally or `npm run site:build` to build them. Serve only `site/dist/` on a separate origin from the private inbox. [Website guide](docs/GUIDE.md#public-homepage)

## Development

`npm run site:dev` (or `npm run dev`) starts the single browser-only fictional demo at `http://127.0.0.1:4174/demo/`. Running `npm start` requires `SIFT_LINK=true` and the linked environment; use `compose.link.yaml` for local pairing.

| Working on | Start here |
| --- | --- |
| Running tests and builds | [Verification](docs/GUIDE.md#verification) |
| App, server and gateway boundaries | [Architecture](docs/ARCHITECTURE.md) · [Gateway findings](docs/PHASE-0.md) |
| Authentication and data handling | [Security and recovery](docs/SECURITY.md) |
| Contributing | [Contribution guide](CONTRIBUTING.md) · [Decisions](docs/DECISIONS.md) |

## License

Sift is licensed under the [GNU Affero General Public License v3.0 only](LICENSE).
