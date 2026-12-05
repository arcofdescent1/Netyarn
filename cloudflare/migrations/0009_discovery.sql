CREATE TABLE IF NOT EXISTS discovery_projects(
 project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
 metadata TEXT NOT NULL DEFAULT '{}',
 feedback INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS discovery_profiles(
 account TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 metadata TEXT NOT NULL DEFAULT '{}',
 listed INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS discovery_media(
 entity TEXT NOT NULL CHECK(entity IN ('project','profile')),
 id TEXT NOT NULL,
 slot TEXT NOT NULL,
 image TEXT NOT NULL,
 alt TEXT NOT NULL,
 PRIMARY KEY(entity,id,slot)
);
CREATE TABLE IF NOT EXISTS discovery_shelf(
 account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 created INTEGER NOT NULL,
 PRIMARY KEY(account,project)
);
CREATE TABLE IF NOT EXISTS project_follows(
 account TEXT NOT NULL REFERENCES accounts(id),
 project TEXT NOT NULL REFERENCES projects(id),
 PRIMARY KEY(account,project)
);
CREATE TABLE IF NOT EXISTS author_follows(
 follower TEXT NOT NULL REFERENCES accounts(id),
 author TEXT NOT NULL REFERENCES accounts(id),
 PRIMARY KEY(follower,author)
);
CREATE INDEX IF NOT EXISTS discovery_project_sort ON projects(audience,created DESC,id DESC);
CREATE INDEX IF NOT EXISTS discovery_pages_author ON pages(author,status,project);
