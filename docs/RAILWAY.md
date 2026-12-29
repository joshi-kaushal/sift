# Railway preparation

Use a generated [Railway domain](https://docs.railway.com/networking/domains/working-with-domains) for the first trial. No domain purchase, DNS edits or Tailscale route are needed. Hosting can consume Hobby credits. Obtain approval before provisioning, uploading or starting services. Link a secondary account only with separate permission.

## Local checks

1. Run the [isolated app rehearsal](SECURITY.md#isolated-app-recovery-rehearsal) from the project root. It builds `sift-link-sift-link:rehearsal`. The temporary state mount exercises sign-in, recovery and code replay prevention. The final stage simulates Railway metadata and checks that a different Railway host cannot reach owner status.
2. Have the pinned GOWS image from [the rehearsal configuration](../compose.rehearsal.yaml) available locally. This check never pulls images. On the machine affected by the [damaged Docker cache](PHASE-0.md#unpaired-checks), use the verified local extraction by setting `$env:SIFT_WAHA_IMAGE = 'sift-local-gows:2026.11.1'` for the rehearsal only.
3. Run the following in a fresh PowerShell 7 session. The project name is unique. There are no published ports, outgoing network routes, saved sessions or production volumes. Only the checker script is mounted, read-only. The check expects an empty authenticated session list, refused unsigned requests, disabled Swagger and a WebSocket pong. It never starts pairing.

```powershell
$env:SIFT_REHEARSAL_KEY = [Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()
$project = 'sift-rehearsal-' + [guid]::NewGuid().ToString('N')
try {
  docker compose -p $project -f compose.rehearsal.yaml up --no-attach sift-gateway --no-build --exit-code-from check
  if ($LASTEXITCODE) { throw 'Gateway check failed' }
} finally {
  docker compose -p $project -f compose.rehearsal.yaml down
  $env:SIFT_REHEARSAL_KEY = $null
}
```

4. Review the committed inputs and run `node scripts/package-railway.mjs`. It creates a new directory and ZIP in `.local/builds` from an allowlist at the current commit. Inspect the output before any upload. Keep the workspace, Git history, credentials, test artifacts and local state off the service. The packaging command has no Railway side effects.

## First hosted trial after approval

Use a separate project with two services and one replica each. Disable sleeping for the test. Do all configuration with the gateway unlinked. Do not copy local state.

| Setting | Sift app | WhatsApp gateway |
| --- | --- | --- |
| Source | Reviewed build directory, including root [railway.json](../railway.json) | Upstream GOWS image pinned by digest in [Compose](../compose.link.yaml) |
| Service name | `sift` | `sift-gateway` |
| Volume | `/sift/state` | `/app/.sessions` |
| Networking | One generated HTTPS domain, listen on Railway's `PORT` | Private only, set `PORT=3000` and `WHATSAPP_API_PORT=3000`, no public domain or TCP proxy |
| Authentication | Fresh [owner enrollment](SECURITY.md#owner-enrollment) and matching gateway key | `WAHA_API_KEY` equal to the app's `SIFT_GATEWAY_KEY` |

**Gateway.** Copy the non-secret gateway environment values from the rehearsal file. Set the actual key separately. Use the following [image start command](https://docs.railway.com/deployments/start-command) to preserve signal handling and suppress raw gateway output. This trades server log detail for privacy. Rely on version, session status and authenticated connectivity checks. Verify the platform actually honors this command before linking.

```sh
/usr/bin/tini -- /bin/sh -c 'exec /entrypoint.sh >/dev/null 2>&1'
```

**Gateway port.** Set both port variables on `sift-gateway` itself. [WAHA accepts either variable](https://waha.devlike.pro/docs/how-to/config/), and Sift connects to port 3000 on the private network. A successful deployment can still leave `/api/link/session` returning 502. Verify that a signed-in tab receives 200 after the gateway restarts. Never expose the gateway to troubleshoot it.

**App.** Generate the domain and attach storage before expecting a healthy deploy. Leave `SIFT_PUBLIC_ORIGIN`, `SIFT_PRIVATE_ORIGIN`, `SIFT_SETUP_DIGEST` and `SIFT_PUSH_CONTACT` unset. Confirm a working contact before enabling push. The [service variables](https://docs.railway.com/variables/reference) provide the hostname and volume mount path. The app accepts one exact generated host under `up.railway.app`. An explicit custom origin replaces that host later. A changed origin requires a new browser login, installation and notification consent.

**Volume permissions.** Start with the image's node user. If a fresh [volume](https://docs.railway.com/volumes/reference) is root-owned and startup fails with `EPERM` on `chmod '/sift/state'`, set `RAILWAY_RUN_UID=0` on the app only and redeploy. The Railway startup code confirms an actual mount at the expected path, changes ownership of that directory alone, drops privileges to UID and GID 1000, sets mode 0700 and probes writes before listening. Investigate any pre-existing files with incompatible permissions separately.

**First login.** Follow [owner enrollment](SECURITY.md#owner-enrollment) to add the time-based key to your authenticator before signing in. The gateway key authenticates private REST requests and the live WebSocket connection. Sift also derives encryption keys for reactions, chat organization and read preferences from it. Preserve the matching key with recovery material. Replacing it on both services restores their ability to communicate but leaves previously encrypted state unreadable.

## Acceptance and rollback

For a GitHub-connected Sift service, set [Railway watch paths](https://docs.railway.com/builds/build-configuration) to `/apps/**`, `/packages/**`, `/infrastructure/docker/Dockerfile`, `/.dockerignore`, `/package.json`, `/package-lock.json`, `/tsconfig.build.json` and `/railway.json`. Keep these aligned with Docker build inputs. Changes confined to the website, tests or documentation then skip app deployment.

- Verify [health checks](https://docs.railway.com/deployments/healthchecks) reach `/api/health`. This checks app startup only. Separately check HTTPS, redirects, secure cookies, alternate host denial and the private gateway connection. Verify request logs exclude credentials, identifiers and content using fictional data.
- Check fresh sign-in, passphrase-only denial, expired and reused codes, throttling and recovery after the shared one-minute limit. Arrange upstream abuse protection before live use. Confirm a restart ends ordinary sessions and preserves the last accepted counter and unexpired trusted browsers. Check remote revocation before and after restarting. Follow the [browser trust recovery rules](SECURITY.md#trusted-browsers) during restore or rollback.
- Rehearse [backup and rollback](SECURITY.md#recovery-and-removal-checklist) on disposable data first. Retain a known-good app bundle and matching gateway digest. Stop writers before restoring matching snapshots. Keep the service closed until earlier authenticator codes expire. Never run a duplicate linked gateway.
- Only after separate approval, verify recovery with a secondary account, then mobile installation, notifications and reconnect with the development computer off. Keep the custom domain and public website separate until ownership is verified.
