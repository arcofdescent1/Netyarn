# Netyarn

Netyarn is a collaborative writing workshop with branching stories, a manuscript studio, critique, and shared editions.

## Run it locally

Use Node.js 24 or newer. Run `npm start` and open [the local workshop](http://127.0.0.1:4189). See [Local development](LOCAL.md) for Qwen, transcription, Narrabind, and the local email outbox.

Run `npm ci` to install the pinned Cloudflare tooling. Run `npm test` for API and browser tests. On systems other than Windows, set `NETYARN_QA_CHROME` to the Chrome or Chromium executable. Browser tests use disposable accounts and a temporary browser profile.

## Cloudflare

The [release guide](RELEASE.md) covers the static preview and the separate requirements for a production release with shared accounts. The [architecture](ARCHITECTURE.md) describes how to move shared data and background jobs off the loopback development server.

## Parity baseline

See [the Phase 0 parity baseline](PARITY.md) for workflow acceptance, environment status, and the linked control and API inventory. Run `npm run parity:check` to detect drift.
