# Sift implementation plan

**Current checkpoint · 15 December 2026** — The local [mock inbox](README.md#run-locally) is ready for review. Finish Docker verification before integrating the live adapter. The [roadmap](docs/ROADMAP.md) covers later delivery.

## 0 · Close the remaining feasibility checks

- [x] Inspect the empty project and host tools, initialize local Git and record product decisions.
- [x] Compare engines, verify the release and image digest, review licensing, storage, history, events and media. See [Phase 0](docs/PHASE-0.md).
- [ ] When Docker's Linux engine is available, use the [unpaired checks](docs/PHASE-0.md#unpaired-checks) to validate the pinned runtime. Record the date, platform, reported version and route differences.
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
- [ ] Once Docker has adequate storage, build and start the default stack. Verify mock health, loopback access and absence of the gateway. Then run the isolated [unpaired checks](docs/PHASE-0.md#unpaired-checks).
- [ ] Confirm composer accessibility with a real mobile keyboard. The current checks use a mobile viewport in desktop Chrome.

**Done when** the default stack starts with fictional data, the gateway remains stopped, health checks pass and the README reproduces those results.

## Verification by layer

On 2026-12-15 a fresh checkout of the staged source passed an offline `npm ci`, type checking, lint, formatting, build, nine Vitest checks and five Playwright tests in installed Chrome. The Vite proxy returned 11 fictional chats. The built preview returned mock health. Compose configuration passed, but the [Docker storage issue](docs/PHASE-0.md#environment) blocked container and gateway runtime checks.

| Layer | Check |
| --- | --- |
| Vitest | Normalize opaque IDs, reject invalid payloads, order equal timestamps deterministically, deduplicate overlapping pages and preserve distinct identical texts. |
| React Testing Library | Filter and search, accessible composer, focus and visibility rules, draft switching, unknown counts and error recovery. |
| Supertest | Mock API validation, pagination and errors. Add session, access, upload and webhook checks as endpoints appear. |
| Playwright | Desktop split view, mobile back navigation, keyboard access, latest-message visibility, scroll anchoring and offline behavior. Check the on-screen keyboard on a real device separately. |
| Simulated gateway | Before live integration, inject the [event races](docs/ARCHITECTURE.md#failure-scenarios), duplicate webhooks, expired sessions and reconnect gaps. No real credentials. |
| Linked account | Only after explicit approval, execute the [secondary-account checks](docs/PHASE-0.md#secondary-account-checks) separately. Report actual observations apart from simulated results. |

## 2 · Review before linking

Review the adapter contract, login and revocation, private networking, gateway logging and storage with the owner. Complete simulated authentication and reconnect tests first. Approval for a secondary account is separate from production deployment.
