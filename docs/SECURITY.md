# Security and operations

The [pairing preview](../README.md#local-pairing-preview) implements local access for device management and personal text messaging. Production access, backups and recovery remain future requirements.

## Local pairing

The browser uses a same-origin authenticated stream with up to four subscriptions per login. Revocation closes the browser streams. No raw event or message is sent on the update stream. The text API requires a personal conversation previously listed and opened in this session. The composer toggle is a user interface safeguard. Treat any signed-in browser as able to send messages.

REST requests use a server-side key header. WAHA's [WebSocket endpoint](https://waha.devlike.pro/docs/how-to/events/) requires the API key in the query string on this build. Only the server constructs that URL, directly to the fixed private Docker service. Redirects are disabled. Never log or forward the URL, socket or error objects. Keep gateway log collection disabled. Reassess transport encryption, proxy logs and credential handling before hosting elsewhere.

- The separate Compose project publishes only the app at `http://localhost:3120` on IPv4 loopback. The gateway has outbound access, a private API key and no published ports. Its dashboard, Swagger, QR printing and Docker log collection are disabled. The mock has no route to the gateway.
- Protect the computer, browser, Docker daemon, volumes and both files under `.local/pairing`. Other local services can share localhost cookies across ports. Use a trusted browser profile and avoid untrusted local services. This HTTP setup is for local testing only. Never forward the port.
- Setup verifies a random code against a SHA-256 digest and creates an exclusive owner file with a random salt and scrypt hash in the owner volume. The code file remains on disk and cannot reset an existing passphrase. Losing the volume could reopen setup with the same code. There is no passphrase recovery flow.
- Login allows one verification at a time and blocks after five failed attempts within a minute. The API checks the host, a custom header and the origin on mutations. It issues a Secure, HttpOnly, SameSite=Strict cookie scoped to `/api/link`. In-memory sessions expire after eight hours or on API restart. Sign-out revokes the current session. Successful unlink revokes all sessions. Remote revocation of individual browsers is pending.
- The gateway owns the linked volume. Linking may synchronize history immediately. Disabling media downloads and requesting recent history do not establish a retention deadline. Check removal under Linked devices on the phone after unlinking. Treat residual data as sensitive until separately verified or erased.

## Trust boundaries

The owner accepts private hosting on Railway. The WAHA linked device and Sift backend can access decrypted content. HTTPS protects transport between browser and server. Sift cannot promise end-to-end confidentiality from its host. WhatsApp integration is unofficial and can break or cause account restrictions. Respect any restriction and stop affected activity.

- **Development.** Default to fictional data on loopback. Isolate test storage. Never link the primary account. Obtain explicit approval before any live authentication with a secondary account.
- **Browser.** Require the owner's passphrase before showing private data, device state or QR codes. Keep WAHA addresses and credentials server-side. Limit PWA caching to static assets. Exclude API responses, QR, messages and media from service worker and HTTP caches.
- **API.** Store only an adaptive, salted passphrase hash. Rate-limit login attempts. Rotate session IDs on login, expire sessions and support per-browser revocation. Use Secure, HttpOnly, SameSite cookies over HTTPS. Protect state changes against CSRF. Limit origins to the intended client.
- **Sockets.** Authenticate upgrades, check the exact Origin, enforce expiry and disconnect revoked sessions. Validate payloads and bound sizes and rates. See OWASP guidance on [sessions](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) and [WebSockets](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html).
- **Gateway.** Use private Docker or Railway networking and [WAHA API authentication](https://waha.devlike.pro/docs/how-to/security/). Use a server-side header for REST and follow the local WebSocket exception above. Restrict management endpoints, dashboard and Swagger. Keep webhook ingress private and distinct from browser routes.
- **Webhooks.** Require a separate secret and [HMAC-SHA512 over the raw body](https://waha.devlike.pro/docs/how-to/events/). Limit body size before parsing, compare signatures in constant time, validate session and schema, deduplicate retries and reject invalid requests. Do not rely on unsigned timestamp or request ID headers for authenticity.

## Data handling

An authenticated history response for a listed personal chat may contain a small JPEG already embedded in an eligible photo message. The adapter checks canonical base64, a 32 KiB byte limit, JPEG markers and frame dimensions up to 512 pixels per side. The browser decodes the image through a temporary blob URL, falls back on decode errors and revokes the URL when the preview leaves the page. Keep the preview out of logs, stored loader metadata, overview responses and persistent browser storage. The original still requires a deliberate request.

Each signed-in session retains up to 2,048 recent reaction targets as chat and message identifier pairs. Only allow personal items returned by history or a confirmed send in a listed, opened thread. Recheck access before dispatch and discard targets on sign-out. Enabling replies is a browser control. A signed-in browser can send reactions. The server accepts only preset emoji or removal and shares the text operation replay guard. The private peer lookup used for incoming events grants no additional send permissions.

The adapter keeps a bounded in-memory record of up to 4,096 activity entries with an eight-hour window, pruned during use. It contains message identifiers, routing identifiers, timestamps, reaction emoji and status flags. Unlinking clears it. The browser's receipt preference lives only in the open personal thread. Server checks constrain requests to an authenticated, previously opened conversation and current incoming messages. The server relies on the trusted browser for visibility and consent. A receipt already dispatched cannot be recalled.

Each browser session can retain access metadata for up to 512 eligible photos from its listed personal conversations. Sign-out drops those permissions. A request requires an opened conversation and valid session through the transfer. Sift builds the private file path from the validated message token. Reject redirects, unexpected URLs, type or signature mismatches, files exceeding 8 MiB and any mismatch with the original length or SHA-256 digest. These limits apply to Sift. WAHA can independently finish a temporary download after cancellation. Its local expiry setting is 180 seconds. The app sends responses with `no-store` and releases the browser object URL when closing the viewer.

Profile thumbnails are separate from message attachments. An authenticated browser sends a chat ID to `POST /api/link/picture`. Only a URL supplied by the gateway for that browser session can be used. The server permits HTTPS on `pps.whatsapp.net` without URL credentials or redirects. It sends no API key or browser cookies. It checks JPEG, PNG or WebP signatures and caps each response at 1 MiB. The external image host sees the server's network request. Signed URLs stay server-side and are discarded with the session. The browser releases the temporary image URL when the avatar unmounts.

- Keep credentials, pairing artifacts, raw events, identifiers, media, message contents and browser traces out of source control and logs. Disable QR printing, debug logging and external analytics. Review [gateway logging](https://waha.devlike.pro/docs/how-to/observability/) and hosting logs with synthetic canaries before linking.
- Limit volume access to the relevant service. Treat session files and backups as credentials. Apply the [initial transfer policy](DECISIONS.md#d05--request-recent-history). Verify actual history volume and media expiration. Expiry of cached files does not erase messages.
- Authorize attachment access per session and conversation. Resolve opaque IDs server-side. Validate file signatures, MIME types and size. Generate storage names, reject path traversal and arbitrary fetch URLs, and clean partial transfers. Serve risky formats as downloads.
- Keep notifications off initially. Require opt-in and reliable unmuted state. Do not assume a background WebSocket survives. [Persistent browser notifications](https://developer.mozilla.org/en-US/docs/Web/API/Notifications_API) use service workers. Test permission, installed PWA and closed-app behavior on target browsers before promising delivery.

## Private Railway design to test

[Railway private networking](https://docs.railway.com/networking/private-networking/how-it-works) connects services in one environment. Browser access needs its own private route. [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve) proxies HTTP to loopback. One candidate is to serve the built web app and Express together with a co-located [userspace Tailscale process](https://tailscale.com/docs/features/containers/docker/docker-params). Keep internal webhooks reachable only on the private service network. Expose neither a public Railway domain nor Funnel.

[Railway volumes](https://docs.railway.com/volumes/reference) allow one mount per service and prevent replicas. Plan separate gateway and app volumes, protecting Tailscale state and any app database in separate directories. Budget for redeploy downtime. Verify plan capacity, mount permissions, certificate renewal, WebSocket upgrades, webhook routing, restart recovery and denial from outside the tailnet. Review the topology before implementation. Production requires explicit approval.

## Recovery and removal checklist

Turn these procedures into tested commands once service names, mounts and backup tooling exist. Rehearse with synthetic or approved test data.

1. **Back up.** Inventory session files, app state and required configuration. Quiesce writers, capture consistent snapshots and record image digests and schema versions. Encrypt backups, keep recovery keys separately and exclude transient media. Resume and verify health.
2. **Restore.** Isolate the recovery environment. Ensure only one process can use a given linked identity. Restore matching images and snapshots with restricted permissions. Check owner login, history and reconnect before returning access. If credentials are invalid, require an approved relink.
3. **Upgrade or roll back.** Test the new pinned schema and capabilities against fixtures first. Take a recovery point, upgrade one instance and verify login, state and events. On failure stop the new writer, restore the prior image and compatible snapshot, then reconcile gaps. Disclose any data loss window.
4. **Sign out.** Revoke the selected browser session, close its sockets and clear its local state. Preserve the WhatsApp link.
5. **Unlink.** Confirm intent separately. Stop new sends and use the verified [session logout operation](https://waha.devlike.pro/docs/how-to/sessions/). Verify removal under Linked Devices on the phone and revoke there if needed. Invalidate outstanding access and pairing material.
6. **Erase local data.** Obtain explicit destructive approval for named targets. Stop writers, inventory and remove only the chosen session, app database, media, browser storage and authorized backup copies. Document retained provider snapshots and their expiry. Verify a clean startup has no old session or history.
