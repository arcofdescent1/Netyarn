# Netyarn release guide

## Static preview

`wrangler.jsonc` targets `netyarn-preview` and publishes only `dist/`. It uses a workers.dev endpoint and a noindex header. It has no access to the local SQLite database, private uploads, local outbox, or model files. Anonymous readers can explore the bundled preview. Shared account actions require the hosted API.

1. Run `npm ci`, `npm test`, and `npm run preview:check`.
2. Create the GitHub environment `cloudflare-preview`. Add the Cloudflare account ID as the environment variable `CLOUDFLARE_ACCOUNT_ID` and an account-scoped Workers deployment token as the secret `CLOUDFLARE_API_TOKEN`. Enable required reviewers for the environment if your GitHub plan supports them.
3. On GitHub, run **Deploy static preview** from `main`. The workflow validates the bundle before deploying. Confirm that the landing page, Explore, browser-local Studio, and sample story map load on the deployment URL.
4. In Cloudflare, use Worker version history to restore the previous preview version if a release fails.

## Shared staging pilot

[Netyarn staging](https://netyarn-staging.dseppi.workers.dev/) runs a separate Worker and D1 database. It supports signup with a staging code or a project invitation, password sign-in, recovery email verification and reset, seeded projects, guest reading, and verified acceptance of email invitations. It uses the shared frontend components in a reduced navigation for the pilot. Studio, full collaboration, two-factor enrollment, and activity email preferences remain in the local implementation.

1. Set a strong `STAGING_SIGNUP_CODE` for approved testers and a separate random `CODE_SECRET` for verification codes. Both are Cloudflare Worker secrets. The sign-up code is needed for initial accounts only. Invitees can register with their invited email address and invitation link.
2. Verify a staging sending subdomain in Resend. Set `RESEND_API_KEY` to a sending-only key for that domain and `RESEND_FROM` to the verified sender address in **netyarn-staging → Settings → Variables and Secrets**. Keep the key out of Git and chat. [Verified Resend domains](https://resend.com/docs/dashboard/domains/introduction)
3. Check [staging health](https://netyarn-staging.dseppi.workers.dev/api/staging/health). `emailConfigured: true` confirms the secrets are present. Verify real delivery by opening a verification message and a project invitation in separate inboxes. Use an invitation-only seeded project and confirm the recipient cannot open it before accepting.
4. For changes, run `npm test` and `npm run staging:check`, review the staging database migration, then run `npm run staging:migrate` and `npm run staging:deploy`. Keep staging test data separate from member data.

## Shared production release

Hosted projects use the shared Writing Studio and Story Map on the same account and project. Drafts are private to their author and each save checks the current project role and draft version. Named checkpoints include draft fields and illustrations. A restore saves the previous draft first. Project owners and stewards review submitted branches before they appear on the published map. On-host tests can use `node collaboration-browser.test.cjs --hosted-studio` with the ignored staging signup-code file.

The hosted Studio writing tools use the unfine-tuned Qwen 3.8 27B instruction model through Cloudflare Workers AI. An explicit run sends the selected text or bounded draft excerpt, the brief, and optionally the story opening and recent published pages on the selected branch. Cloudflare receives no other draft records, private notes, or research attachments through this route. Project and draft access are checked before inference. The Worker limits requests per account and deployment, and returns quota errors without blocking writing or autosave. Use `node collaboration-browser.test.cjs --hosted-ai` to run the live staging Studio and Qwen smoke test.

Use the local server for local Qwen, private transcription, and native manuscript conversion.

[Production Worker](https://netyarn-production.dseppi.workers.dev/) serves the hosted Workshop against the dedicated `netyarn-production` database. Signup requires an email address and sends a confirmation automatically. The Workshop requires email verification. Password reset accepts a single-use code and revokes existing sessions. [Production health](https://netyarn-production.dseppi.workers.dev/api/production/health) checks its database and email bindings. The preview and staging remain separately addressable.

GoDaddy is the registrar for `netyarn.com`. Cloudflare is authoritative for DNS. The Resend sending configuration uses `resend._domainkey` as TXT and `rsend` and `send` as DNS-only CNAME records. Receiving stays disabled. Preserve these records and the existing DMARC policy during DNS changes. Cloudflare routes `netyarn.com/*` and `www.netyarn.com/*` to the production Worker over proxied DNS records. [Cloudflare Worker routes](https://developers.cloudflare.com/workers/configuration/routing/routes/)

After Resend verifies the domain, use a domain-scoped, sending-only key. Keep staging and production credentials separate. Validate email confirmation, recovery, and an invitation in real inboxes before enabling registration. Stage activity notifications through an opt-in, retryable outbox. Authenticator-app verification uses TOTP. SMS verification requires a separate delivery provider.

The Node loopback server is the development implementation. It depends on local SQLite, local files, background timers, and native processes. The static Worker configuration does not run that server. Keep production traffic and real member data off the preview.

| Release requirement | Acceptance check |
| --- | --- |
| Same-origin API on a staging Worker with dedicated D1 migrations | Independent accounts can sign in, recover an account, share projects, review drafts, and use Inbox. Private records are excluded from guest requests, discovery, and email links. |
| Production identity and delivery | Choose the hosted identity implementation, confirm secure cookies and persistent throttling, verify the Resend sender domain, and exercise invitation, recovery, and email preference flows. Enable SMS only when a production provider is configured. |
| Uploads, Qwen, speech, and publishing | Use private object storage and separately provisioned providers or workers. Confirm availability, permission checks, and understandable failure states for each feature offered in production. |
| Backups, rollback, and operational checks | Restore staging from backup, verify migration compatibility and rollback, check service limits and alerts, and test from two browser profiles and a mobile browser. |

Use separate bindings, credentials, and data for staging and production. Start production with a new database unless there is an explicit migration of authorized member data. The loopback database and developer outbox are excluded from Git.

## Footer and policy pages

The Terms of use and Privacy notice identify Seppi Holdings as the operator. Hosted registration records acceptance of the current Terms and an 18+ attestation. When revising the Terms, keep the effective date, registration checkbox value, and hosted Worker’s terms version in sync. The copyright support topic accepts ordinary inquiries through the site.

The hosted help form records requests in the private D1 `support_requests` table and returns a reference ID. The Worker’s `SUPPORT_INBOX` secret points to the receiving address for the [Netyarn inbox in Resend](https://resend.com/inboxes/support@netyarn.com). Alerts include the topic and reference. Look up the request in the appropriate D1 Console and reply from the Resend inbox. Review a list without contact details using `SELECT id, topic, datetime(received / 1000, 'unixepoch') AS received_utc, alert_sent FROM support_requests ORDER BY received DESC LIMIT 25;`. A missing `alert_sent` means the alert has not been accepted by the sending provider. Scheduled retries leave the original request available in the queue. Apply D1 migrations before enabling the form on an environment.
