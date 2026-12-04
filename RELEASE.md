# Netyarn release guide

## Static preview

`wrangler.jsonc` targets `netyarn-preview` and publishes only `dist/`. It uses a workers.dev endpoint and a noindex header. It has no access to the local SQLite database, private uploads, local outbox, or model files. Anonymous readers can explore the bundled preview. Shared account actions require the hosted API.

1. Run `npm ci`, `npm test`, and `npm run preview:check`.
2. Create the GitHub environment `cloudflare-preview`. Add the Cloudflare account ID as the environment variable `CLOUDFLARE_ACCOUNT_ID` and an account-scoped Workers deployment token as the secret `CLOUDFLARE_API_TOKEN`. Enable required reviewers for the environment if your GitHub plan supports them.
3. On GitHub, run **Deploy static preview** from `main`. The workflow validates the bundle before deploying. Confirm that the landing page, Explore, browser-local Studio, and sample story map load on the deployment URL.
4. In Cloudflare, use Worker version history to restore the previous preview version if a release fails.

## Shared production release

The Node loopback server is the development implementation. It depends on local SQLite, local files, background timers, and native processes. The static Worker configuration does not run that server. Keep production traffic and real member data off the preview.

| Release requirement | Acceptance check |
| --- | --- |
| Same-origin API on a staging Worker with dedicated D1 migrations | Independent accounts can sign in, recover an account, share projects, review drafts, and use Inbox. Private records are excluded from guest requests, discovery, and email links. |
| Production identity and delivery | Choose the hosted identity implementation, confirm secure cookies and persistent throttling, verify the Resend sender domain, and exercise invitation, recovery, and email preference flows. Enable SMS only when a production provider is configured. |
| Uploads, Qwen, speech, and publishing | Use private object storage and separately provisioned providers or workers. Confirm availability, permission checks, and understandable failure states for each feature offered in production. |
| Backups, rollback, and operational checks | Restore staging from backup, verify migration compatibility and rollback, check service limits and alerts, and test from two browser profiles and a mobile browser. |

Use separate bindings, credentials, and data for staging and production. Start production with a new database unless there is an explicit migration of authorized member data. The loopback database and developer outbox are excluded from Git.
