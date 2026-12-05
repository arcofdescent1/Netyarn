CREATE TABLE inbox_threads(id TEXT PRIMARY KEY, member_key TEXT UNIQUE NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('direct','room')));
CREATE TABLE inbox_members(thread TEXT NOT NULL REFERENCES inbox_threads(id), account TEXT NOT NULL REFERENCES accounts(id), PRIMARY KEY(thread,account));
CREATE INDEX inbox_members_account ON inbox_members(account,thread);
CREATE TABLE inbox_messages(id TEXT PRIMARY KEY, thread TEXT NOT NULL REFERENCES inbox_threads(id), author TEXT NOT NULL REFERENCES accounts(id), body TEXT NOT NULL, created INTEGER NOT NULL, reply TEXT REFERENCES inbox_messages(id));
CREATE INDEX inbox_messages_thread ON inbox_messages(thread);
ALTER TABLE community_chat ADD COLUMN reply TEXT REFERENCES community_chat(id);
CREATE TABLE inbox_positions(account TEXT NOT NULL REFERENCES accounts(id), kind TEXT NOT NULL, thread TEXT NOT NULL, position INTEGER NOT NULL, PRIMARY KEY(account,kind,thread));
CREATE TABLE inbox_receipts(account TEXT NOT NULL REFERENCES accounts(id), request TEXT NOT NULL, fingerprint TEXT NOT NULL, kind TEXT NOT NULL, thread TEXT NOT NULL, message TEXT NOT NULL, PRIMARY KEY(account,request));
CREATE TABLE hosted_connections(id TEXT PRIMARY KEY, low TEXT NOT NULL REFERENCES accounts(id), high TEXT NOT NULL REFERENCES accounts(id), requester TEXT NOT NULL REFERENCES accounts(id), status TEXT NOT NULL CHECK(status IN ('pending','accepted','declined')), UNIQUE(low,high));
CREATE INDEX hosted_connections_high ON hosted_connections(high);
CREATE TABLE hosted_connection_preferences(account TEXT PRIMARY KEY REFERENCES accounts(id), open INTEGER NOT NULL, suggestions INTEGER NOT NULL);
CREATE TABLE hosted_discovery_dismissals(account TEXT NOT NULL REFERENCES accounts(id), kind TEXT NOT NULL, target TEXT NOT NULL, PRIMARY KEY(account,kind,target));
CREATE TABLE activity_notices(
 id TEXT PRIMARY KEY, recipient TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, actor TEXT REFERENCES accounts(id) ON DELETE SET NULL,
 kind TEXT NOT NULL, scope TEXT NOT NULL, target TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL,
 seen INTEGER NOT NULL DEFAULT 0, mail_due INTEGER, attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX activity_notices_recipient ON activity_notices(recipient,seen,created DESC);
CREATE INDEX activity_notices_mail ON activity_notices(mail_due) WHERE mail_due IS NOT NULL;
CREATE TABLE hosted_email_preferences(account TEXT NOT NULL REFERENCES accounts(id), scope TEXT NOT NULL, event TEXT NOT NULL, enabled INTEGER NOT NULL, PRIMARY KEY(account,scope,event));
CREATE TABLE hosted_review_events(id TEXT PRIMARY KEY,page TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,decision TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE site_message_reports(id TEXT PRIMARY KEY,reporter TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,thread_kind TEXT NOT NULL,message TEXT NOT NULL,reason TEXT NOT NULL,received INTEGER NOT NULL,UNIQUE(reporter,message));
CREATE TABLE site_hidden_messages(message TEXT PRIMARY KEY);
