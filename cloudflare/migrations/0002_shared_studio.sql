ALTER TABLE pages ADD COLUMN status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('published','pending','revision','rejected'));
ALTER TABLE pages ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE pages ADD COLUMN note TEXT NOT NULL DEFAULT '';
ALTER TABLE pages ADD COLUMN metadata TEXT NOT NULL DEFAULT '{}';
CREATE UNIQUE INDEX pages_single_seed ON pages(project) WHERE parent IS NULL;
CREATE TABLE drafts(
 id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id), owner TEXT NOT NULL REFERENCES accounts(id),
 parent TEXT REFERENCES pages(id), revision_of TEXT REFERENCES pages(id), title TEXT NOT NULL, body TEXT NOT NULL,
 version INTEGER NOT NULL, updated INTEGER NOT NULL, metadata TEXT NOT NULL DEFAULT '{}',
 submitted_for TEXT, mutation TEXT
);
CREATE UNIQUE INDEX drafts_unique_target ON drafts(project,owner,COALESCE(parent,''),COALESCE(revision_of,''));
CREATE TABLE draft_checkpoints(
 id TEXT PRIMARY KEY, draft TEXT NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,
 label TEXT NOT NULL, contents TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE INDEX draft_checkpoints_draft ON draft_checkpoints(draft,created);
CREATE TABLE project_critiques(
 id TEXT PRIMARY KEY,project TEXT NOT NULL REFERENCES projects(id),page TEXT NOT NULL REFERENCES pages(id),
 author TEXT NOT NULL REFERENCES accounts(id),parent TEXT REFERENCES project_critiques(id),
 body TEXT NOT NULL,created INTEGER NOT NULL
);
CREATE INDEX project_critiques_project ON project_critiques(project,created);
CREATE TABLE project_ratings(
 page TEXT NOT NULL REFERENCES pages(id),account TEXT NOT NULL REFERENCES accounts(id),
 stars INTEGER NOT NULL CHECK(stars BETWEEN 1 AND 5), PRIMARY KEY(page,account)
);
