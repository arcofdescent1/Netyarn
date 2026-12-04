# Local Netyarn

Run `node net-yarn/serve-local.cjs` from the workspace root. Open http://127.0.0.1:4189 in your browser.

## Choose a workspace

- **Shared Workshop** uses signed-in accounts and the local SQLite database. Projects, draft checkpoints, permissions, invitations, critiques, editions, guilds, groups, the Forum, and Inbox use the server. Group and Guild projects inherit membership and archived group projects become read-only. Open the Quick Inbox envelope to reply from a shared page. For a collaboration test, sign two accounts in from separate browser profiles. This loopback service is for this computer.
- **Writing Studio** opens drafts from either workshop. Shared drafts autosave to the same account and project, including checkpoints and private AI research or transcript text. Use **Review save conflict** when another tab saves first. Local Workshop drafts stay in the browser. Manuscript conversion, transcription, and Qwen use the loopback server. Studio recovery files are explicit downloads, and Local storage offers a browser workspace export.

## Local service dependencies

- **Sign-in & security** is available from the account avatar. Verify a private recovery email to try password reset. Choose an authenticator app or an SMS code to enable two-factor verification. Keep the one-time recovery codes somewhere private.
- The loopback server writes email and SMS codes to `.netyarn-data/auth-outbox` under `net-yarn`. Use the newest file matching your destination and action. Codes expire after ten minutes. This folder is outside the web root and ignored by Git. For hosted delivery, replace the `deliver` callback passed to `createSharedApi` with Resend for email and an SMS provider for texts. The callback receives `{channel,to,purpose,code}`.
- Project owners send guest invitations from **Access → Invite by email**. Recipients sign in or register, verify the invited address, then explicitly accept. Invitations expire after seven days and can be withdrawn. Share any published public page from its reader using **Share by email**.
- **Account → Email notifications** controls activity email sent to the verified recovery address. Individual projects can override the account defaults. A global pause takes precedence. Invitations and notification emails also appear in the local outbox. Their delivery payload includes `{id,channel,to,purpose,subject,body,link}`, with an optional `settingsLink` for notification emails. Use `id` as the delivery idempotency key when connecting a production transport.

- NetyarnAI uses an installed base Qwen3 model in Ollama.
- Dictation and transcription use Whisper. Use a browser with microphone permission and audio-worklet support for live capture.
- Narrabind audiobook jobs check their local runtime, narration voice, and FFmpeg before allowing generation. Configure `NETYARN_NARRABIND_ROOT` if the Narrabind source is elsewhere. Its own runtime settings can point to an installed narrator, Kokoro model files, and FFmpeg.
- To designate Forum moderators, start Netyarn with `NETYARN_FORUM_MODERATORS` set to a comma-separated list of existing account handles. Reporting on the public Forum is offered only after an account in that list exists. Groups and guilds have their own owners and moderators.

Run `node --test net-yarn/shared-api.test.cjs` for the role matrix. Run `node net-yarn/collaboration-browser.test.cjs` for the Chromium account handoffs using a fresh browser profile and an in-memory database.
Add `--live-ai` while the local preview and Ollama are running to verify Qwen from the shared Studio.
