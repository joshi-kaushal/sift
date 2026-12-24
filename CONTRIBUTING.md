# Contributing to Sift

Sift helps one person catch up and reply. When proposing a change, describe the conversation task it improves. Check the [roadmap](docs/ROADMAP.md) and [decision log](docs/DECISIONS.md) first.

## Develop with fictional data

1. Use Node.js 22.12+ on the 22.x line or Node.js 24.x. Run `npm ci`.
2. Run `npm run dev` for the local mock or `npm run site:dev` for the standalone website and demo. Both work without WhatsApp credentials.
3. Keep the change focused. Add a regression test for behavior that could break. Use the existing workspace lockfile.
4. Run [the relevant checks](docs/GUIDE.md#verification), including narrow and desktop layouts for UI changes. Document any checks you could not run.

## Before submitting

Describe what changed and how you verified it. Include fictional screenshots for visual changes. Never share numbers, chat identifiers, message content, media, QR codes, pairing codes, logs with private data, or environment files. Keep linked account checks separate from automated tests.

The three-bubble mark in `apps/web/public/sift.svg` follows the surrounding color scheme. Use `#ed5b28` on light surfaces and `#ff7540` on dark surfaces. Run `node scripts/render-icons.mjs` with Playwright Chromium installed to update launcher images and the homepage copy. Set `PLAYWRIGHT_CHANNEL=chrome` to use installed Chrome.

Use [the security guide](docs/SECURITY.md) for changes to authentication, the gateway or data storage. Keep security reports private and omit live credentials. The public reporting channel will be confirmed before publication.
