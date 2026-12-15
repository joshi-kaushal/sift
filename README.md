# Sift

**Attention is all you have.**

Sift is a planned self-hosted WhatsApp client for one person. Open it, catch up with someone, reply and leave. Even if a group received 300 messages overnight, a fresh launch opens Personal without a group badge.

The official app stays on your phone. Sift will use an unofficial linked device through WAHA. It has no affiliation with WhatsApp or Meta. Linking carries risks of account restrictions and unexpected protocol changes. The gateway and Sift server can read decrypted conversations.

## Project status

As of 15 December 2026 this repository contains the design and Phase 0 research. There is no runnable app, dependency install, Compose stack or release yet. The WAHA image is selected. Its runtime contract still needs verification.

**Next up** is a responsive mock inbox with fictional conversations. The first usable release must then prove personal text works across devices, including after a connection drops.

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
