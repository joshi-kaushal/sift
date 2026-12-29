# Security and operations

The [pairing preview](GUIDE.md#local-pairing-preview) implements local access for device management and personal and group messaging. Production access, backups and recovery remain future requirements.

## Local pairing

The browser uses a same-origin authenticated stream with up to four subscriptions per login. Revocation closes the browser streams. No raw event or message is sent on the update stream. The text API requires a conversation previously listed and opened in this session. Treat any signed-in browser as able to send messages.

REST requests use a server-side key header. WAHA's [WebSocket endpoint](https://waha.devlike.pro/docs/how-to/events/) requires the API key in the query string on this build. Only the server constructs that URL, directly to the fixed private Docker service. Redirects are disabled. Never log or forward the URL, socket or error objects. Keep gateway log collection disabled. Reassess transport encryption, proxy logs and credential handling before hosting elsewhere.

- The separate Compose project publishes only the app at `http://localhost:3120` on IPv4 loopback. The gateway has outbound access, a private API key and no published ports. Its dashboard, Swagger, QR printing and Docker log collection are disabled. The mock has no route to the gateway.
- Protect the computer, browser, Docker daemon, volumes and both files under `.local/pairing`. Other local services can share localhost cookies across ports. Use a trusted browser profile and avoid untrusted local services. This HTTP setup is for local testing only. Never forward the port.
- Setup verifies a random code against a SHA-256 digest and creates an exclusive owner file with a random salt and scrypt hash in the owner volume. The code file remains on disk and cannot reset an existing passphrase. Losing the volume could reopen setup with the same code. There is no passphrase recovery flow.
- Login allows one verification at a time and blocks after five failed attempts within a minute. The API checks the host, a custom header and the origin on mutations. It issues a Secure, HttpOnly, SameSite=Strict cookie scoped to `/api/link`. In-memory sessions expire after eight hours or on API restart. Sign-out revokes the current session. Successful unlink revokes all sessions. Remote revocation of individual browsers is pending.
- The gateway owns the linked volume. Linking may synchronize history immediately. Disabling media downloads and requesting recent history do not establish a retention deadline. Check removal under Linked devices on the phone after unlinking. Treat residual data as sensitive until separately verified or erased.

## Private HTTPS origin

Leave `SIFT_PRIVATE_ORIGIN` unset during local development. The linked server also accepts one explicitly configured, canonical [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve) origin such as `https://sift.example.ts.net`. Port 8443 is also supported. Omit the trailing slash. This setting only adds an allowed origin. It does not provision a certificate, change any listener or enable network access.

Keep the app behind a private TLS proxy that preserves the request host. Use a trusted, dedicated name. [Cookies are shared across ports](https://www.rfc-editor.org/rfc/rfc6265#section-8.5) and [certificate transparency can publish hostnames](https://tailscale.com/kb/1153/enabling-https). Restrict access to the owner’s devices. Keep the gateway private. Test unsigned and cross-origin denial before using real data.

Initial passphrase setup requires the loopback origin. Before deploying to an always-on server, arrange a private administrative connection for setup and recovery. Verify login, independent sign-out, restart and phone installation against the hosted address. Do not copy a running linked session or run two gateways against the same session files.

## Trust boundaries

The owner accepts hosting on Railway with a public HTTPS sign-in and private gateway. The WAHA linked device and Sift backend can access decrypted content. HTTPS protects transport between browser and server. Sift cannot promise end-to-end confidentiality from its host. WhatsApp integration is unofficial and can break or cause account restrictions. Respect any restriction and stop affected activity.

- **Development.** Default to fictional data on loopback. Isolate test storage. Never link the primary account. Obtain explicit approval before any live authentication with a secondary account.
- **Browser.** Require the owner's passphrase before showing private data, device state or QR codes. Keep WAHA addresses and credentials server-side. Limit PWA caching to static assets. Exclude API responses, QR, messages and media from service worker and HTTP caches.
- **API.** Store only an adaptive, salted passphrase hash. Rate-limit login attempts. Rotate session IDs on login, expire sessions and support per-browser revocation. Use Secure, HttpOnly, SameSite cookies over HTTPS. Protect state changes against CSRF. Limit origins to the intended client.
- **Sockets.** Authenticate upgrades, check the exact Origin, enforce expiry and disconnect revoked sessions. Validate payloads and bound sizes and rates. See OWASP guidance on [sessions](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) and [WebSockets](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html).
- **Gateway.** Use private Docker or Railway networking and [WAHA API authentication](https://waha.devlike.pro/docs/how-to/security/). Use a server-side header for REST and follow the local WebSocket exception above. Restrict management endpoints, dashboard and Swagger. Keep webhook ingress private and distinct from browser routes.
- **Webhooks.** Require a separate secret and [HMAC-SHA512 over the raw body](https://waha.devlike.pro/docs/how-to/events/). Limit body size before parsing, compare signatures in constant time, validate session and schema, deduplicate retries and reject invalid requests. Do not rely on unsigned timestamp or request ID headers for authenticity.

## Data handling

**Microphone.** Request audio only after a deliberate tap in a writable composer. Keep the clip in browser memory until explicit send. Stop all tracks on stop, dismissal or tab hide, including streams granted after dismissal. Hiding the tab discards any unsent clip, pauses playback and conceals the inbox until the session is checked again. Revoke preview URLs on close. Sift accepts up to 8 MiB for voice conversion under the authenticated upload rules below.

Only the authenticated attachment POST accepts multipart data. Restrict it to one transfer at a time, up to 16 MiB of file data plus 16 KiB of form overhead. Validate a single file and strict metadata, safe filename, size, extension and MIME. Check binary signatures and reject invalid UTF-8 or NUL bytes in text. These checks do not establish that a document is safe to open. Preserve the original bytes, including any embedded metadata. Never send caller-supplied URLs to WAHA.

Keep upload bytes in memory in Sift. The gateway may stage a temporary file and retain synced media separately. Keep request bodies out of logs. A private file download must match the opened history item, exact token, private file path, supported type, expected byte count and SHA-256. Reject view-once items. Return non-photo files with attachment disposition. Only play local blob URLs, revoke them on close and keep documents out of inline renderers.

Contact browsing is owner-only and requires a connected device. Return only validated personal IDs, saved names and available phone numbers. Never treat public profile names as proof of a saved contact. Keep search terms in the picker and selected IDs in request bodies. The server keeps eligible IDs in the login’s in-memory set until revocation. Sift stores no separate address book. A directory result alone grants no messaging access. Require explicit selection followed by a successful history request for a previously unlisted recipient.

An authenticated history response for a listed personal or group chat may contain a small JPEG already embedded in an eligible photo message. The adapter checks canonical base64, a 32 KiB byte limit, JPEG markers and frame dimensions up to 512 pixels per side. The browser decodes the image through a temporary blob URL, falls back on decode errors and revokes the URL when the preview leaves the page. Keep the preview out of logs, stored loader metadata, overview responses and persistent browser storage. The original still requires a deliberate request.

Each signed-in session retains up to 2,048 recent message targets as chat and message identifier pairs, with separate grants for quoting, reacting, editing, deleting and forwarding. Only allow items returned by history or a confirmed send in a listed, opened thread. A group send requires its own history grant. Keep participant information in memory. Recheck membership before reacting and posting rights before sending text, files or recordings. Validate every selected mention against the current roster and visible text. Reject self, bulk tags and stale targets. Keep broadcasts and Status outside this contract. Recheck access before dispatch and discard targets on sign-out. Reject unauthorized quote targets without sending a standalone text. Opening a conversation makes the composer available. Selecting a quote only prepares the draft. For reactions the server accepts a single complete entry from the pinned emoji catalog or the empty string for removal. Reactions share the text operation replay guard. The private peer lookup used for incoming events grants no additional send permissions.

Editing and deletion require an outgoing message and an exact source lookup. Never forward by a client-supplied token alone. Use the original serialized ID from an opened source conversation, an explicitly selected listed destination, verified media metadata and the shared replay guard. Suppress actions, media grants and receipts for observed deletions. Keep at most 512 current edit texts or deletion markers for up to eight hours in server memory, cleared on unlink or account change. No message content belongs in the reaction or preference files.

The adapter keeps up to 4,096 delivery and arrival entries in memory for eight hours, pruned during use. Unlinking clears them. The server requires an authenticated, previously opened conversation and current incoming messages. It checks the saved preference before dispatch and relies on the trusted browser for visibility. A receipt already dispatched cannot be recalled.

After a signed-in connected session check, the linked server continues tracking arrivals and revocations across tab closure and browser sign-out. This account-level listener discards raw payloads, retains no message bodies, sends no receipts and cannot trigger notifications. Unlinking or changing the linked account stops it and clears the in-memory activity.

For a recognized view once original, return only a placeholder and ordinary routing and display metadata. Suppress captions, previews, media grants and message actions. Represent status and view once reply context with fixed labels. Never include the original payload in those labels.

Store the two read switches in a separate encrypted snapshot at `/sift/state/organization.reads` using the existing account-bound snapshot format and HKDF context `sift/reads/v1`. Both switches default on for a new account or an upgrade without a saved preference. Pause both if decryption or validation fails. Preserve across sign-out and restart. Clear on unlink. Only a signed-in owner with a connected device can update a switch.

Chat organization requires the owner cookie, same-origin headers and a chat listed for that login. Store up to 4,096 chat IDs and three boolean preferences per ID in `/sift/state/organization`. Use the reaction snapshot format with a separate HKDF context `sift/organization/v1` and the validated account. Commit the encrypted snapshot before applying a change in memory. Invalid snapshots supply no preferences. Keep these preferences across sign-out and restart. Unlink clears them. No organization action changes WhatsApp settings or requests a read receipt.

The linked server stores up to 4,096 personal and group reaction entries combined in `/sift/state/reactions` on the owner volume. Each address and participant counts separately. Entries contain target and event identifiers, an actor flag, the participant ID for another group member, timestamps and an emoji or empty removal. Entries expire 30 days after observation. Pruning occurs on connected status checks and writes. An idle volume or backup may retain encrypted bytes longer. Unlinking clears the cache. Signing out keeps it for the same owner.

The server uses AES-256-GCM with a fresh nonce and a key derived via HKDF-SHA256 from the gateway secret and validated account ID. Protect both the secret and the host. A running server can decrypt this file. Invalid snapshots are discarded. A failed save leaves in-memory reactions available and does not cause a repeat send. Never put this cache in Git, browser storage or logs.

Each browser session can retain access metadata for up to 512 eligible media items from its listed personal or group conversations. Sign-out drops those permissions. A request requires an opened conversation and valid session through the transfer. Sift builds the private file path from the validated message token. Reject redirects, unexpected URLs, type or signature mismatches, files exceeding 8 MiB and any mismatch with the original length or SHA-256 digest. These limits apply to Sift. WAHA can independently finish a temporary download after cancellation. Its local expiry setting is 180 seconds. The app sends responses with `no-store` and releases the browser object URL when closing the viewer.

Profile thumbnails are separate from message attachments. An authenticated browser sends a chat ID to `POST /api/link/picture`. Only a URL supplied by the gateway for that browser session can be used. The server permits HTTPS on `pps.whatsapp.net` without URL credentials or redirects. It sends no API key or browser cookies. It checks JPEG, PNG or WebP signatures and caps each response at 1 MiB. The external image host sees the server's network request. Signed URLs stay server-side and are discarded with the session. The browser releases the temporary image URL when the avatar unmounts.

- Keep credentials, pairing artifacts, raw events, identifiers, media, message contents and browser traces out of source control and logs. Disable QR printing, debug logging and external analytics. Review [gateway logging](https://waha.devlike.pro/docs/how-to/observability/) and hosting logs with synthetic canaries before linking.
- Limit volume access to the relevant service. Treat session files and backups as credentials. Apply the [initial transfer policy](DECISIONS.md#d05--request-recent-history). Verify actual history volume and media expiration. Expiry of cached files does not erase messages.
- Authorize attachment access per session and conversation. Resolve opaque IDs server-side. Validate file signatures, MIME types and size. Generate storage names, reject path traversal and arbitrary fetch URLs, and clean partial transfers. Serve risky formats as downloads.
- Keep notifications off initially. Require opt-in and reliable unmuted state. Do not assume a background WebSocket survives. [Persistent browser notifications](https://developer.mozilla.org/en-US/docs/Web/API/Notifications_API) use service workers. Test permission, installed PWA and closed-app behavior on target browsers before promising delivery.

## Web Push privacy

Only an authenticated linked browser can register for alerts. Require an explicit permission action. The push subscription includes a private endpoint and encryption material. Keep it in server memory for that login and never echo it to clients or logs. Remove it on sign-out, expiry, unlink, account change or permanent provider rejection. Turning off both categories also asks the browser to unsubscribe. Protect the persistent VAPID signing key in the owner volume. Avoid changing it during normal upgrades.

The [Web Push library](https://github.com/web-push-libs/web-push) encrypts payloads and signs requests. Allow only known browser provider HTTPS hosts and validated keys. Providers can observe the server contact URI, endpoint and delivery metadata. A device can retain notifications, including opted-in preview text, outside Sift. Never include media, session data, chat routes or message IDs in an alert. Preserve explicit local opt-in and suppress delivery when Sift cannot read its mute preferences. The gateway does not synchronize WhatsApp mutes.

## Railway public sign-in

The [owner's plan](DECISIONS.md#d40--public-https-with-two-factors) uses two services in one Railway Hobby environment. Production requires separate approval. The hosted trial has verified owner sign-in, unauthenticated access controls and private session status. Recovery has been tested only in isolation.

- **Sift** serves the web client and API together. For the [temporary Railway address](RAILWAY.md), leave `SIFT_PUBLIC_ORIGIN` unset. Sift validates the generated hostname in Railway service metadata. A future explicit canonical HTTPS origin without a trailing slash replaces the generated origin. Only the selected host can sign in. Keep `SIFT_PRIVATE_ORIGIN` and `SIFT_SETUP_DIGEST` unset. Verify HTTPS routing, certificates and rejection of alternate hosts before linking.
- **sift-gateway** has no public route. With `SIFT_GATEWAY_NETWORK=railway`, REST and WebSocket traffic use `sift-gateway.railway.internal:3000` on [Railway private networking](https://docs.railway.com/networking/private-networking/how-it-works). With `SIFT_GATEWAY_NETWORK=render`, `SIFT_GATEWAY_HOST` must be a single lowercase DNS label and traffic uses `<host>:3000` on Render's private network (live Render deploy unverified). Compose retains `sift-gateway:3000`. Match the pinned gateway image, API key and privacy settings in `compose.link.yaml`. Verify internal resolution, WebSocket authentication, media handling and log suppression before linking.
- **Storage** needs separate [volumes](https://docs.railway.com/volumes/reference) at `/sift/state` for Sift and `/app/.sessions` for WAHA. Check unprivileged write access, capacity, restart and backup recovery. Run one writer per service. Allow for downtime on deploy.

### Owner enrollment

On a trusted computer with dependencies installed, run `npm run build:core` then `node scripts/setup-railway.mjs` once when ready to provision. The helper creates a new ignored `.local/railway/` directory and refuses to replace it. It writes plain-text secrets. Restrict access, including filesystem permissions on Windows, and keep them out of source control, logs, tickets and chat.

1. Store the generated passphrase from `passphrase.txt` in a password manager. Keep it off the server. The salted scrypt record goes to Sift as `SIFT_OWNER_RECORD`.
2. Enter `SIFT_TOTP_SECRET` from `app.env` manually in an authenticator as a time-based key using SHA-1, six digits and 30 seconds. Protect an offline recovery copy separately from the passphrase.
3. Configure the Sift service with the generated `app.env` values. Supply the origin separately only for a custom domain. Give the gateway only the matching `WAHA_API_KEY` from `SIFT_GATEWAY_KEY` and its own configuration. Protect sensitive values as [sealed variables](https://docs.railway.com/variables). Keep untrusted builds away from them. After verified enrollment and secure backups, remove staging copies securely.

The server requires both factors for every new public session. The [TOTP verification window](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html) allows one adjacent step either side. The last accepted counter is written before issuing the session. Keep it across restarts. After restoring an older snapshot, keep access closed until earlier codes expire. The existing five-attempt limiter is shared across the instance. Check edge throttling and lockout recovery before launch. There is no public reset flow. Recover via the operator account using protected backups or replace the affected credentials and restart the service. Preserve the gateway key during owner credential rotation.

### Trusted browsers

Public sign-in can issue a fixed 90-day session only after successful passphrase and authenticator verification and explicit opt-in. Otherwise the eight-hour in-memory lifetime applies. Use a private browser on a locked device. Possession of the cookie allows reading and sending until revocation or expiry. Trust does not renew on use. A browser can revoke a different trusted login under **Manage device → Trusted browsers**. Sign out removes local trust. Unlinking revokes all sessions before contacting the gateway, even if its response is lost.

Protect the single-writer owner volume. The authenticated snapshot at `/sift/state/otp-counter.browsers` holds at most 16 origin-bound token hashes, random management IDs and expiry times. It contains no cookie, message data or permissions. The API rejects snapshots from a different origin or owner configuration. Restarting requires fresh chat access checks and clears Web Push subscriptions.

**Recovery and rollback.** Never restore a previous trust snapshot. A backup could re-enable a revoked cookie. Exclude `otp-counter.browsers` and its temporary `.next` file from recovery. To invalidate every browser, stop the API and retire these files before restarting it. Preserve the separate `otp-counter` replay counter. Follow this procedure when rolling back to a build without trust support or when changing credentials.

## Isolated app recovery rehearsal

Run this from the project root in PowerShell with Linux containers. The build uses the app Dockerfile. The rehearsal runs a disposable copy without a network, host ports, mounted files or existing volumes. It generates fictional credentials inside the container. Never pass a pairing environment file or mount a real volume here.

```powershell
docker build -t sift-link-sift-link:rehearsal -f infrastructure/docker/Dockerfile .
if ($LASTEXITCODE) { throw 'Build failed' }
Get-Content -Raw scripts/check-recovery.mjs | docker run --rm -i --pull=never --network none --read-only --tmpfs /sift/state:uid=1000,gid=1000,mode=0700,size=1m sift-link-sift-link:rehearsal node --input-type=module
if ($LASTEXITCODE) { throw 'Recovery rehearsal failed' }
```

The script starts the built server, checks that first-time setup requires the local origin, then signs in through simulated private proxy headers. It stops the writer, snapshots the owner file and push keys in memory, checks a normal restart, then restores those files and checks a fresh process again. Each restart must reject the previous cookie, accept the original passphrase and retain the push identity with alerts off.

The rehearsal also selects the public profile, rejects local access and passphrase-only sign-in, signs in with both factors and rejects a reused code after restart. A real deployment still needs HTTPS routing, durable volumes, encrypted backups and a rollback rehearsal covering the gateway session, chat preferences and reaction cache.

## Recovery and removal checklist

Turn these procedures into tested commands once service names, mounts and backup tooling exist. Rehearse with synthetic or approved test data.

1. **Back up.** Inventory session files, app state and required configuration. Quiesce writers, capture consistent snapshots and record image digests and schema versions. Encrypt backups, keep recovery keys separately and exclude transient media. Resume and verify health.
2. **Restore.** Isolate the recovery environment. Ensure only one process can use a given linked identity. Restore matching images and snapshots with restricted permissions. Check owner login, history and reconnect before returning access. If credentials are invalid, require an approved relink.
3. **Upgrade or roll back.** Test the new pinned schema and capabilities against fixtures first. Take a recovery point, upgrade one instance and verify login, state and events. On failure stop the new writer, restore the prior image and compatible snapshot, then reconcile gaps. Disclose any data loss window.
4. **Sign out.** Revoke the selected browser session, close its sockets and clear its local state. Preserve the WhatsApp link.
5. **Unlink.** Confirm intent separately. Stop new sends and use the verified [session logout operation](https://waha.devlike.pro/docs/how-to/sessions/). Verify removal under Linked Devices on the phone and revoke there if needed. Invalidate outstanding access and pairing material.
6. **Erase local data.** Obtain explicit destructive approval for named targets. Stop writers, inventory and remove only the chosen session, app database, media, browser storage and authorized backup copies. Document retained provider snapshots and their expiry. Verify a clean startup has no old session or history.

## Visible stickers

Only auto-load WebP attachments identified as stickers. Use the authenticated photo route and its session, message ID, URL, length and SHA-256 checks. Reject view-once content, quoted media, mixed image types and stickers over 1 MiB. Check the [WebP header and canvas](https://developers.google.com/speed/webp/docs/riff_container) before serving. Limit each side to 512 pixels. Release object URLs when leaving the thread.

## Phone pairing

Treat the code like the QR. Never persist the number or code in Sift. Keep both out of URLs, logs and telemetry. The [pinned handler](PHASE-0.md#phone-number-pairing) can log codes at info level. Keep WAHA and HTTP at error with gateway log collection disabled. Recheck before changing images or hosting. Suppress request and response bodies at any future proxy. Clearing the display does not revoke a code at WhatsApp.
