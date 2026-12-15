# Sift

**Attention is all you have.**

Sift is a planned self-hosted WhatsApp client for one person. Open it, catch up with someone, reply and leave. Even if a group received 300 messages overnight, a fresh launch opens Personal without a group badge.

The official app stays on your phone. Sift will use an unofficial linked device through WAHA. It has no affiliation with WhatsApp or Meta. Linking carries risks of account restrictions and unexpected protocol changes. The gateway and Sift server can read decrypted conversations.

## Project status

The Phase 1 mock inbox runs locally with fictional conversations. It has no WhatsApp connection or owner authentication. Keep it on loopback and use fictional messages only. All browsers of one server share the same in-memory data. Restarting the API resets it. Reloading clears drafts.

## Run locally

Use Node.js 22.12+ on the 22.x line or Node.js 24.x, with npm. From the repository root run

```sh
npm ci
npm run dev
```

Open [the Vite inbox](http://127.0.0.1:5173). The dev server proxies `/api` to Express on port 3100. For a built preview instead, stop the dev process, run `npm run build` and then `npm start`. Open [the built inbox](http://127.0.0.1:3100). Both modes work without Docker, environment variables or WhatsApp credentials.

Start in Personal. Try filtering by name, switching chats with an unfinished draft, scrolling up in Maya’s thread or opening the print. Use Enter to send on desktop and Shift+Enter for a new line. Thread search covers loaded messages. Settings controls the theme. Sending changes only the mock server. Other tabs need a refresh.

## Verification

```sh
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:e2e
```

The browser suite starts a separate mock on port 3199. Use a Playwright Chromium installation or set `$env:PLAYWRIGHT_CHANNEL = 'chrome'` in PowerShell for installed Chrome. For a project-local browser install set `$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD/.local/browsers"` before `npx playwright install chromium` and keep it set for the test run.

## Optional Docker preview

The default Compose configuration builds the web app into the API image. Run `docker compose up --build --wait` and open the built inbox. When the local Node preview is already using port 3100, set `$env:SIFT_PORT = '3110'` in PowerShell before starting Compose and open [the Docker inbox](http://127.0.0.1:3110). Stop it with `docker compose stop`. The separate `gateway` profile has no published port or route to the mock. Reserve it for the [unpaired checks](docs/PHASE-0.md#unpaired-checks).

## Project guides

| To find | Read |
| --- | --- |
| Current work, verification steps and exit criteria | [Implementation plan](plan.md) |
| Release scope, later features and exclusions | [Roadmap](docs/ROADMAP.md) |
| Decisions from the interview and their trade-offs | [Decision log](docs/DECISIONS.md) |
| Gateway version, evidence and remaining experiments | [Phase 0 findings](docs/PHASE-0.md) |
| Data flow, API boundaries and message reconciliation | [Architecture](docs/ARCHITECTURE.md) |
| Privacy, access and recovery requirements | [Security](docs/SECURITY.md) |
| Instructions for coding agents | [AGENTS.md](AGENTS.md) |
| Changes since the last release | [Changelog](CHANGELOG.md) |

## License

Copyright © 2026 Kaushal

Sift is licensed under the [GNU Affero General Public License, version 3 only](LICENSE) (`AGPL-3.0-only`).
