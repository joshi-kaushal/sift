# Deploy Sift (Agent Instructions)

Help one owner deploy **Sift** (`https://github.com/joshi-kaushal/sift`) — an open-source (AGPL-3.0-only), single-owner, self-hosted WhatsApp client — with **two always-on services** and **two separate persistent volumes**:

- `sift` (public HTTPS web service, volume at `/sift/state`, port `3000`, health check `/api/health`)
- `sift-gateway` (private-only WAHA GOWS service, volume at `/app/.sessions`, port `3000`, no public domain or TCP proxy)

No PostgreSQL database or Redis service is required.

## Hard safety boundaries (follow strictly)

1. **Never ask the owner to paste secrets into chat.** This includes `passphrase.txt`, `SIFT_TOTP_SECRET`, `SIFT_OWNER_RECORD`, `SIFT_GATEWAY_KEY`, `WAHA_API_KEY`, QR codes, pairing codes, phone numbers, or session files. Instruct the owner to paste credentials directly into the hosting dashboard.
2. **Never run `node scripts/setup-railway.mjs` inside a cloud build or CI job.** The owner runs it once on a trusted local computer.
3. **Never expose `sift-gateway` publicly.** Do not generate a public domain, route, or TCP proxy for it, even temporarily for debugging.
4. **Recommend a secondary WhatsApp account first.** Sift uses an unofficial linked-device integration (WAHA GOWS) that can risk account restrictions.
5. **Warn the owner before opening a chat.** Both personal and group read receipts start **on** across Sift browsers. Direct the owner to **Settings -> Privacy** before opening a conversation if they want receipts off.
6. **Get explicit approval** before provisioning paid resources, pushing branches, modifying DNS, or linking WhatsApp.
7. **Keep the gateway image pinned by digest.** Match `compose.link.yaml` in the revision being deployed (for v1.0.1: `devlikeapro/waha:gows-2026.11.1@sha256:21fe3a3be3f500764ab7705609ad045e147845726423e896a90f7ba4ca179b76`).

## Step 1: Generate owner credentials locally (owner runs this)

On a trusted computer with Node.js 22.12+ (22.x) or 24.x:

```sh
git clone https://github.com/joshi-kaushal/sift.git
cd sift
npm ci
npm run build:core
node scripts/setup-railway.mjs
```

Tell the owner:
- Store `.local/railway/passphrase.txt` in a password manager (never put the passphrase on the server).
- Add the value of `SIFT_TOTP_SECRET` from `.local/railway/app.env` to an authenticator app (TOTP, SHA-1, 6 digits, 30s period).
- Keep an offline backup of `.local/railway/app.env` separate from the passphrase. `SIFT_GATEWAY_KEY` also encrypts stored reactions and chat preferences.
- Keep `.local/` private and out of Git, screenshots, logs, and tickets.

## Step 2A: Deploy on Railway (verified manual flow)

1. Create an empty Railway project with one replica per service and sleeping disabled.
2. Create an empty service named **exactly** `sift-gateway`:
   - Attach a volume at `/app/.sessions`.
   - Leave public networking empty.
   - Set Docker image: `devlikeapro/waha:gows-2026.11.1@sha256:21fe3a3be3f500764ab7705609ad045e147845726423e896a90f7ba4ca179b76`
   - Set custom start command to suppress raw gateway logs:
     `/usr/bin/tini -- /bin/sh -c 'exec /entrypoint.sh >/dev/null 2>&1'`
   - Set environment variables:
     - `PORT=3000`
     - `WHATSAPP_API_PORT=3000`
     - `WHATSAPP_DEFAULT_ENGINE=GOWS`
     - `WAHA_DASHBOARD_ENABLED=false`
     - `WHATSAPP_SWAGGER_ENABLED=false`
     - `WAHA_PRINT_QR=false`
     - `WAHA_LOG_LEVEL=error`
     - `WAHA_HTTP_LOG_LEVEL=error`
     - `WAHA_EVENTS_DOWNLOAD_MEDIA=false`
     - `WAHA_API_DOWNLOAD_MEDIA=false`
     - `WAHA_GOWS_DEVICE_REQUIRE_FULL_SYNC=false`
     - `WAHA_GOWS_DEVICE_HISTORY_SYNC_FULL_SYNC_DAYS_LIMIT=30`
     - `WAHA_GOWS_DEVICE_HISTORY_SYNC_RECENT_SYNC_DAYS_LIMIT=30`
     - `WAHA_GOWS_DEVICE_HISTORY_SYNC_INITIAL_SYNC_MAX_MESSAGES_PER_CHAT=100`
     - `WAHA_API_KEY` = value of `SIFT_GATEWAY_KEY` from `.local/railway/app.env` (entered privately by the owner)
3. Create a second service named `sift` from the owner's fork or `joshi-kaushal/sift`:
   - Keep repository root as the build directory so `railway.json` selects `infrastructure/docker/Dockerfile` and `/api/health`.
   - Leave the start command at the image default.
   - Attach a **separate** volume at `/sift/state`.
   - Generate one public HTTPS domain with target port `3000`.
   - Set `PORT=3000` plus the six lines from `.local/railway/app.env`: `SIFT_LINK=true`, `SIFT_CONTAINER=true`, `SIFT_GATEWAY_NETWORK=railway`, `SIFT_GATEWAY_KEY`, `SIFT_OWNER_RECORD`, `SIFT_TOTP_SECRET`.
   - Leave `SIFT_PUBLIC_ORIGIN`, `SIFT_PRIVATE_ORIGIN`, `SIFT_SETUP_DIGEST`, and `SIFT_PUSH_CONTACT` unset unless configuring a custom domain or Web Push.
4. If startup fails with `EPERM` on `chmod '/sift/state'`, set `RAILWAY_RUN_UID=0` on `sift` only and redeploy. Sift verifies the mount, changes ownership of that directory to UID/GID `1000`, drops privileges to `node`, sets mode `0700`, and probes writes before listening.

Note: Railway does not have a published 1-click template URL for Sift yet.

## Step 2B: Deploy on Render (Blueprint — paid plans, live deploy unverified)

1. Open `https://render.com/deploy?repo=https://github.com/joshi-kaushal/sift` (uses root `render.yaml`).
2. Confirm the owner approves paid Starter plans for both `sift-gateway` (`pserv`, 1 GB disk at `/app/.sessions`, built from `infrastructure/docker/Dockerfile.gateway` with quiet logs) and `sift` (`web`, 1 GB disk at `/sift/state`, built from `infrastructure/docker/Dockerfile`). Render does not offer persistent disks or private services on the free plan.
3. During initial Blueprint creation, the owner privately enters:
   - `WAHA_API_KEY` (value of `SIFT_GATEWAY_KEY` from `.local/railway/app.env`; `render.yaml` wires `SIFT_GATEWAY_KEY` from `sift-gateway`)
   - `SIFT_OWNER_RECORD` (from `.local/railway/app.env`)
   - `SIFT_TOTP_SECRET` (from `.local/railway/app.env`)
4. `render.yaml` sets `PORT=3000`, `SIFT_LINK=true`, `SIFT_CONTAINER=true`, `SIFT_GATEWAY_NETWORK=render`, and injects `SIFT_GATEWAY_HOST` from `sift-gateway`'s internal host property.
5. Note: Live Blueprint deployment on Render has not been verified on a real account yet. Verify disk write permissions, internal host resolution, WebSocket updates, and quiet logs before linking a secondary WhatsApp account.

## Step 3: Custom domain (optional)

1. Add the custom subdomain on `sift` targeting port `3000` and configure the DNS records provided by the host.
2. Once HTTPS is active, set `SIFT_PUBLIC_ORIGIN=https://your-subdomain.example` (no path or trailing slash) and redeploy `sift` only.
3. Confirm the old generated hostname now returns `403 Forbidden` on `/`.

## Step 4: Verify before linking WhatsApp

1. Confirm `GET /api/health` returns `200 OK` on `sift`.
2. Open the public HTTPS URL and confirm it shows **Welcome back** asking for both a passphrase and a 6-digit authenticator code (never a setup code prompt or fictional inbox).
3. Have the owner sign in privately (optionally checking **Trust this browser for 90 days** only on a private device).
4. Confirm **Link account** appears (verifies private REST access to `sift-gateway`; `/api/link/session` returns `200`).
5. Confirm `sift-gateway` has no public domain or TCP proxy and logs do not leak identifiers or message content.
6. Remind the owner to review **Settings -> Privacy** (both read receipt switches default to **on**) before opening a chat.
7. Optionally enable abuse/rate limiting at the public edge, protect dashboard variables (e.g., Railway sealed variables), and back up `app.env` and both volumes while excluding `otp-counter.browsers` on restore.

## Key references

- Full guide: `https://sift.kshl.link/deploy/`
- Security & recovery: `https://github.com/joshi-kaushal/sift/blob/main/docs/SECURITY.md`
- Handbook: `https://github.com/joshi-kaushal/sift/blob/main/docs/GUIDE.md`
- Issues: `https://github.com/joshi-kaushal/sift/issues`
