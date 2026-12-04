# Netyarn cloud architecture

## Decision

Use Cloudflare Workers Static Assets for the browser-only preview. For the invite-only beta, add one same-origin API Worker and a dedicated D1 database. Use private object storage and isolated publishing workers when people start uploading books or generating media. Keep the local Studio available for Ollama, Whisper, and the existing converters.

The Cloudflare dashboard shows separate Narrabind web and control-plane Workers. Its checked-in control plane uses D1, R2, and Queues. Reuse the deployment and job patterns, and give Netyarn its own resources, credentials, and release lifecycle.

## Preview and beta

| Release | Lives in Cloudflare | Readiness |
| --- | --- | --- |
| Static preview | `netyarn-preview` serves the existing `dist` on a workers.dev hostname. The first release needs no database, uploads, or paid products. | Browser-local writing, story maps, seeded discovery, and browser printing. The preview explains where drafts live. |
| Invite-only beta | Same-origin /api, dedicated D1, a managed OIDC identity provider, and separate staging data. | Prove account isolation, invitations, critiques, moderation, Inbox, and draft recovery with real accounts. Roll out in small cohorts. |
| Publishing and media | Private object storage, a job table and outbox, a dispatch queue when needed, and isolated CPU/GPU execution. | Enable per job type after permission, retry, cost, and recovery checks. Narrabind is a separate provider. |

The current local host binds to 127.0.0.1, uses Node SQLite and local disk for durable data, and starts native Python, Whisper, and Narrabind processes. Its Ollama endpoint is also local. Port the application contracts and tests to Worker request handlers and D1, with reviewed migrations and real transactions, instead of treating the local process as a deployable backend. [Cloudflare Node.js compatibility](https://developers.cloudflare.com/workers/runtime-apis/nodejs/)

The preview configuration is `wrangler.jsonc`. Validate it with `wrangler deploy --dry-run` and `wrangler dev --local` from `net-yarn`. The deployment root is `dist`; SQLite data, local inference models, test corpora, and manuscript assets never enter the asset bundle.

## Application boundaries

- **Browser.** Keep the responsive Workshop, Story map, Studio, and reading surfaces on one origin. Use IndexedDB in the beta for a local draft journal and pending saves. Keep zoom, pan, and selection local. Render only the active continuation range, and fetch nearby nodes with cursor pagination. Show clear saved, offline, and conflict states. Server drafts use revision checks and preserve both versions on a conflict. Do not silently import browser demo records into a shared account.
- **Domain API and database.** One TypeScript Worker with modules for accounts, spaces and membership, stories and revisions, conversations, moderation, discovery, and publishing. D1 owns stable IDs, roles, revisions, permissions, reports, and jobs. Model a story as project-scoped pages with parent links and immutable revisions. Freeze explicit revisions, contributor credits, and rights in each edition. Use indexed project/parent/status queries, cursor feeds, and one account-scoped Inbox query. Use explicit role grants and audit events for account and moderation changes.
- **Access.** Resolve Personal, Invite, Group, Guild, and Public policies at the API on every read and write, including search, notifications, and downloads. Default to private. Separate age ratings from permissions and build enforcement into content queries. Use managed identity, secure HTTP-only cookies, revocation, origin and CSRF checks, and rate limits. Validate input and sanitize content, remove image metadata at intake, and keep attachments quarantined pending verification. Give staff narrow privileges and require independent appeal review. Public search may index approved excerpts only. Recheck visibility before exposing stale results from any asynchronous index.
- **Publishing.** The API validates edition rights and consent, reserves an idempotency key, and saves the edition and job together. Dispatch an opaque job ID through an outbox and queue. Isolate document parsing, PDF rendering, and model execution in CPU/GPU workers with bounded input, execution time, disk, network access, and concurrency. Store private artifacts under generated keys and authorize each download before issuing a short-lived scoped URL. Narrabind is called through a separate service credential and a versioned job contract. Verify callback signatures and prevent replays. Record AI use with attribution, and keep research, transcript, and draft sharing opt-in.
- **Discovery, messages, and real time.** Start with indexed tags and cursor-based public catalog queries. Measure query scans before adding a dedicated search index and treat an index as a rebuildable projection. Persist messages and notifications first. Begin with refresh and enable real-time fanout only when usage justifies it. Use a presence or chat connection layer if needed and retain the database as message history. Keep free membership and paid recognition independent of editorial rank and moderator privileges.

## Failure and recovery

- Store job progress durably and use leases, bounded retries with backoff, idempotent state transitions, and a dead-letter path. Recover stalled dispatch from the outbox. If Narrabind or AI is unavailable, writing, reading, review, and draft recovery continue; show the last confirmed job state.
- Use a separate staging database and storage. Run backward-compatible migrations before switching API versions. Smoke-test sign-in, save/restore, access changes, and Inbox with independent accounts before promotion. Roll back the Worker and assets together where possible. Keep database migrations compatible with the prior code during the rollback window.
- Use D1 Time Travel and daily encrypted logical backups once real manuscripts are stored. Test restoring into a separate environment, including media references. Set initial recovery targets of at most 24 hours of data loss and four hours to restore service, then validate those targets in a drill.
- Collect request IDs, latency, error counts, D1 scans and writes, job age, retries, and quota use. Avoid logging manuscript text, private messages, and tokens. Alert before shared account limits are exhausted. When backpressure activates, preserve local draft checkpoints and prioritize save, read, and moderation operations over expensive generation and broad discovery refreshes.

## Free limits and upgrade gates

- Static assets are free and unlimited when they are served without invoking a Worker script. Workers Free allows **100,000 dynamic requests per day** and **10 ms CPU per HTTP invocation**. Reserve the shared allowance for real API calls and budget CPU and usage from measured p95 behavior. [Static asset billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) · [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- D1 Free includes **5 million rows read and 100,000 rows written daily**, **500 MB per database**, and **7 days of Time Travel**. Existing services on the account compete for account-level quotas. An unindexed scan can consume substantially more reads than the number of results returned. [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
- R2 Standard has an included monthly allowance of **10 GB-month**, **1 million Class A** and **10 million Class B operations**. It requires an active subscription and can incur usage charges. Cloudflare Queues on Free retains messages for 24 hours, so the application job table must outlive the queue. Provider inference, email, and external processing may have separate costs. [R2 pricing](https://developers.cloudflare.com/r2/pricing/) · [R2 setup](https://developers.cloudflare.com/r2/get-started/) · [Queues limits](https://developers.cloudflare.com/queues/platform/limits/)

Move beyond the free tier before shared daily quotas or CPU budgets become a recurring source of failed saves. The static preview can be published first. The beta release gate is passing independent-account authorization, recovery, and load checks with zero private data leakage.
