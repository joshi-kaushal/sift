<p align="center">
  <img src="apps/web/public/sift.svg" width="82" height="82" alt="" />
</p>
<h1 align="center">Sift</h1>
<p align="center"><strong>Make messaging boring again!</strong></p>
<p align="center">A self-hosted WhatsApp client that opens to the people you came to talk to.</p>
<p align="center">
  <a href="#try-the-demo">Try the demo</a> ·
  <a href="#self-host-sift">Self-host</a> ·
  <a href="docs/GUIDE.md">Handbook</a> ·
  <a href="docs/ROADMAP.md">Roadmap</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

![Sift in dark mode with a fictional chat open, personal conversations on the left and groups in their own tab](docs/assets/inbox.png)

## Why Sift?

I built Sift because I wanted to open WhatsApp, reply to someone and get on with my day. Each time I opened the app, there was more competing for my attention.

Sift starts in **Personal** every time. If a group gets 300 messages overnight, it stays in **Groups** until you decide to catch up. **All** brings both lists together.

- **Catch up** from the first new message Sift observed. Find a phrase across synced conversations or search inside one thread.
- **Reply** with a quote, reaction, voice note, photo, video or document. Pin important chats and mute or archive the rest.
- **Make it yours** with ten color palettes, light and dark modes, true black and keyboard shortcuts. Install it on your phone or desktop.
- **Keep search simple.** Sift matches text. There’s no AI assistant, chatbot, generated summary, Status feed, Channels, Communities hub, broadcast manager or advertising.

## Try the demo

From a checkout with Node.js 22.12+ on the 22.x line or Node.js 24.x and npm, run

```sh
npm ci
npm run site:dev
```

Open [Sift Demo](http://127.0.0.1:4174/demo/). Ask Richard about the last deploy, send Erlich your logo or forward a message to Pied Piper Engineering. The fictional *Silicon Valley* conversations use original, scripted replies. You can try the inbox without Docker, a sign-in or a WhatsApp account.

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

With Docker running, install dependencies with `npm ci` if needed. Run the setup helper once from the project root, then start the two local services.

```sh
node scripts/setup-link.mjs
docker compose --env-file .local/pairing/link.env -f compose.link.yaml up -d --build --wait
```

1. Open [localhost:3120](http://localhost:3120/). Use the code in `.local/pairing/setup-code.txt` and choose a unique passphrase.
2. In WhatsApp, open **Linked devices**. Use the phone number code on one screen or scan the QR code from another.
3. Review **Settings → Privacy** before opening a chat. Keep everything in `.local/` private.

See the [pairing and unlinking guide](docs/GUIDE.md#local-pairing-preview) for the complete flow. The local setup listens on loopback. For public hosting, follow the [Railway guide](docs/RAILWAY.md) for HTTPS, passphrase and authenticator enrollment, persistent volumes and recovery.

## New messages, ticks and read receipts

> [!IMPORTANT]
> Personal and group read receipts both start **on**, including after upgrading from the older per-chat setting. Reading to the newest message in a focused conversation can clear your phone’s unread reminder and show senders, including group members, that you read their texts. Turn either switch off in **Settings → Privacy** before opening a chat. The switches apply across your Sift browsers.

Tab badges count chats with new messages that Sift observed. Five new messages in one conversation add one to the tab. Sift clears its local reminder when you reach the end, even with receipts off. Restarts, connection gaps and reads on other devices can produce different counts on your phone. [How unread counts and ticks work](docs/GUIDE.md#new-messages-ticks-and-read-receipts)

## Project status

Sift is in pre-release. The linked client works locally. The public sign-in flow has been rehearsed in isolation. A hosted Railway trial, recovery on persistent volumes and physical phone checks remain open.

| Available in Sift | Keep WhatsApp handy for |
| --- | --- |
| Personal chats, groups, mentions and message search | Calls, status updates and opening view once messages |
| Attachment previews, voice notes and reactions | Expired media, missing history and reactions sent while disconnected |
| Separate notification controls, mute, pin and archive | WhatsApp’s own mute and archive settings |

See [known limitations](docs/GUIDE.md#settings-and-known-issues) and the [roadmap](docs/ROADMAP.md).

## Public homepage

The [homepage](http://127.0.0.1:4174/) and [client comparison](http://127.0.0.1:4174/#compare) run with the same command as the demo. Build both with `npm run site:build`. Serve only `site/dist/` on a separate origin from the private inbox. [Website guide](docs/GUIDE.md#public-homepage)

## Development

`npm run dev` starts the [development mock](http://127.0.0.1:5173/) and a local API. Its fictional chats are shared between browsers until the API restarts. Use the standalone demo above for per-tab isolation.

| Working on | Start here |
| --- | --- |
| Running tests and builds | [Verification](docs/GUIDE.md#verification) |
| App, server and gateway boundaries | [Architecture](docs/ARCHITECTURE.md) · [Gateway findings](docs/PHASE-0.md) |
| Authentication and data handling | [Security and recovery](docs/SECURITY.md) |
| Contributing | [Contribution guide](CONTRIBUTING.md) · [Decisions](docs/DECISIONS.md) |

## License

Sift is licensed under the [GNU Affero General Public License v3.0 only](LICENSE).
