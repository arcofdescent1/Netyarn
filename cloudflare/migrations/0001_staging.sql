CREATE TABLE accounts(
 id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, name TEXT NOT NULL, real_name TEXT NOT NULL,
 salt TEXT NOT NULL, password_hash TEXT NOT NULL, email TEXT, email_verified INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE sessions(
 proof TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL
);
CREATE INDEX sessions_account ON sessions(account);
CREATE INDEX sessions_expiry ON sessions(expires);
CREATE TABLE auth_codes(
 id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), purpose TEXT NOT NULL,
 email TEXT NOT NULL, proof TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
 claim TEXT, UNIQUE(account,purpose)
);
CREATE TABLE projects(
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(id), title TEXT NOT NULL,
 kind TEXT NOT NULL, audience TEXT NOT NULL CHECK(audience IN ('Personal','Invite only','Public')),
 summary TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE TABLE pages(
 id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id), author TEXT NOT NULL REFERENCES accounts(id),
 parent TEXT REFERENCES pages(id), title TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE INDEX pages_project ON pages(project,parent);
CREATE TABLE members(
 project TEXT NOT NULL REFERENCES projects(id), account TEXT NOT NULL REFERENCES accounts(id),
 role TEXT NOT NULL CHECK(role IN ('reader','reviewer','contributor','steward')), PRIMARY KEY(project,account)
);
CREATE TABLE email_invites(
 id TEXT PRIMARY KEY, proof TEXT NOT NULL UNIQUE, project TEXT NOT NULL REFERENCES projects(id),
 sender TEXT NOT NULL REFERENCES accounts(id), email TEXT NOT NULL, role TEXT NOT NULL,
 expires INTEGER NOT NULL, accepted TEXT REFERENCES accounts(id), sent INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX email_invites_project ON email_invites(project,expires);
CREATE TABLE rate_limits(
 name TEXT NOT NULL, window INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(name,window)
);
CREATE INDEX rate_limits_window ON rate_limits(window);
