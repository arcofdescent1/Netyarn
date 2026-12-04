# Shared Workshop role matrix

The signed-in Workshop uses a local SQLite database and opaque server sessions. The browser demo has separate data. Projects, drafts, account handles, reports, moderation decisions, and messages created in the Shared Workshop are server records. The single-browser demo is not imported automatically because its pen names do not prove ownership.

| Action | Signed out | Public visitor | Reader | Reviewer | Contributor | Steward | Owner |
|---|---|---|---|---|---|---|---|
| Read visible pages of a Public project | No | Yes | Yes | Yes | Yes | Yes | Yes |
| Find or read an Invite only project | No | No | Yes | Yes | Yes | Yes | Yes |
| Read a Personal project | No | No | No | No | No | No | Yes |
| Post a critique | No | No | No | Yes | Yes | Yes | Yes |
| Save and submit a continuation draft | No | No | No | No | Yes | Yes | Yes |
| Read another account’s unsubmitted draft | No | No | No | No | No | No | No |
| Read the pending review queue | No | No | No | No | No | Yes | Yes |
| Publish, reject, or return a submission | No | No | No | No | No | Yes | Yes |
| Report visible project content | No | Yes | Yes | Yes | Yes | Yes | Yes |
| Review other members’ reports | No | No | No | No | No | Yes | Yes |
| Use an authorized project chat | No | No | Yes | Yes | Yes | Yes | Yes |
| Manage project membership or audience | No | No | No | No | No | No | Yes |

Authors can see their own submissions and resubmit after a revision request when they still have project access. Report details belong to the reporting account and project staff. Affected authors can see and appeal their own moderation decision, while the person who made the decision cannot decide its appeal. A direct message is visible only to its sender and recipient. A pen-name change keeps the same account ID and handle.

## Verification

From the repository root, run `node --test shared-api.test.cjs` with Node 24 or later. The test starts a temporary loopback listener, uses an in-memory database and six distinct cookie jars, and exercises identity, permissions, revision conflicts, appeal separation, chat revocation, and message privacy.

## Local scope

The server still binds to loopback. The authenticated Workshop supports project stories, drafts, review, project-level moderation, access, and messages. The illustrated browser demo retains its sample map, forums, guilds, and Studio tools separately. It is not an authorization boundary and its data is not shared. Public deployment would still need HTTPS, production account recovery and operations, durable backups, and server-backed equivalents for any remaining demo surfaces included in the pilot.
