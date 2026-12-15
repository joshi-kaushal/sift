# Proposed architecture

The default build uses an in-memory adapter. The separate linked preview uses authenticated REST and WAHA for device management and personal snapshots. WebSockets and webhooks are planned. The [decision log](DECISIONS.md) records the reasoning and the [Phase 0 report](PHASE-0.md) identifies evidence gaps.

## Implemented personal snapshots

The owner opens the inbox explicitly. The app fetches `GET /api/link/personal?offset=0` and posts the selected ID and optional cursor to `/api/link/history` to keep identifiers out of URLs. Both require an active owner session and connected device. The adapter uses only GET requests to WAHA for these reads. It requests merged identifiers, disables history media downloads and returns an allowlist of fields. No second archive is created.

Each page covers up to 30 raw records. The history cursor combines an inclusive timestamp with the number of raw records already consumed at that second. Merge by message ID and preserve the scroll position. This assumes stable gateway ordering within the second. Concurrent changes can still shift offsets. Manual refresh resets paging. Do not treat this snapshot as an event stream.

## Runtime and ownership

```text
Owner's browsers ── HTTPS REST + WSS ──► sift-api ── private HTTP ──► sift-gateway
   sift-web                                 ▲                         WAHA / GOWS
                                            └── signed webhooks ───────────┘   ↕
                                                                          WhatsApp
                                                                              ↕
                                                                       Primary phone
```

| Workspace | Responsibility |
| --- | --- |
| `apps/web` · sift-web | React, TypeScript, Vite, Tailwind CSS, shadcn/ui, Lucide and PWA shell. Own focus, navigation, in-memory drafts and optimistic rendering. |
| `apps/api` · sift-api | Node.js, TypeScript and Express. Authenticate browsers, serve REST, authorize WebSockets, validate webhooks and coordinate reconciliation. |
| `packages/whatsapp-adapter` | Server-only boundary for mock and WAHA implementations. Validate gateway payloads, translate errors and normalize IDs, capability differences, events and media. |
| `packages/shared` | Browser-safe types and runtime schemas shared by web and API. No raw WAHA types, secrets or server configuration. |
| `infrastructure/docker` and root `compose.yaml` | Container builds, private networking, health checks and persistent mounts. WAHA runs as sift-gateway. |

Use npm workspaces and a modular API. WAHA owns linked credentials and its message store. Add SQLite only for demonstrated application-specific needs such as revocable session records. Use local files or Docker volumes for transient media. Keep PostgreSQL, Redis, Kafka, RabbitMQ, Kubernetes and additional services out of the MVP.

## Sift contracts

These are candidate browser-facing routes. Map each through the adapter after checking the installed WAHA schema. Validate requests, responses and events at runtime.

| Area | Proposed API |
| --- | --- |
| Health and owner access | `GET /api/health` returns minimal status. Separate Sift sign-in, session listing and revocation from device management. |
| Linked device | `GET /api/session`, `POST /api/session/start`, `GET /api/session/qr`, `POST /api/session/logout` (unlink). |
| People | `GET /api/contacts`, `GET /api/contacts/:id`, `GET /api/chats/:id/participants`. |
| Threads | `GET /api/chats`, `GET /api/chats/:id`, `GET /api/chats/:id/messages`, `POST /api/chats/:id/read` with the seen IDs. |
| Send | `POST /api/messages/{text,image,video,voice,file}` with a client operation ID and destination. |
| Actions | `POST /api/messages/:id/reaction`, `PATCH /api/messages/:id`, `DELETE /api/messages/:id`. Preserve chat context when resolving message IDs. |
| Media | `GET /api/media/:id` streams an authorized attachment via the API. |

Model Chat, Contact, Message, MessageStatus, MessageType, Attachment, GroupParticipant, Session, ConnectionStatus and IncomingEvent as needed. Distinguish absent metadata from zero, false or empty. Keep IDs opaque across all layers. Treat the linked session, Sift login and browser socket as separate states.

## Synchronization

1. Fetch snapshots over REST. Subscribe to authenticated normalized events over WebSocket. Buffer arrivals during snapshot loading, merge by identity and recheck the newest page to cover gaps.
2. Verify the raw webhook signature before parsing. Validate the envelope and session. Filter Status, including group Status, and other excluded content from live events, history and overview previews before calculating ordering, counts or notifications.
3. Normalize `session.status`, `connection.changed`, `chat.created`, `chat.updated`, `contact.updated` and `message.{received,sent,updated,deleted,reaction,status}`. These are Sift concepts. Multiple gateway events may describe one change.
4. Deduplicate transport deliveries and merge messages by account, chat and stable message identity. Keep a deterministic tie-breaker for equal timestamps. Merge edits and reactions by target, protect deletions from stale snapshots and refetch when event order is ambiguous.
5. After reconnect refresh session, summaries and active history. Reconcile missed changes before declaring the view current. Never infer success from a reconnected socket.

## Failure scenarios

| Inject | Expected result |
| --- | --- |
| A phone echo arrives before the REST response | Reconcile the pending send using reliable identifiers. Show one confirmed message. Text and time alone cannot establish identity. |
| REST times out after the gateway accepted a send | Show “Delivery unknown”, refresh history and wait for correlated evidence. Never replay on reconnect. Explicit resend warns and creates a new operation. |
| Two identical texts are sent deliberately | Preserve both distinct IDs. A late delivered event cannot downgrade a read status. |
| A newer message arrives between visibility check and read request | Target only seen incoming IDs captured while focused at the latest message. Suppress the write if safe targeting is unavailable. |
| Page offsets shift while scrolling up | Merge overlapping results, preserve the visible anchor and check the boundary again. Treat missing history separately from request failure. |
| An edit or delete precedes its target | Resolve by target ID or refetch. A stale page cannot resurrect deleted content. |
| A group Status is the latest item in an overview | Use the last eligible message when available. Omit unknown preview or activity rather than revealing the post or moving the chat to the top. |
