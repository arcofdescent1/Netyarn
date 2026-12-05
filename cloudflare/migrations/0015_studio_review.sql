CREATE TABLE IF NOT EXISTS studio_revision_bases(
 draft TEXT PRIMARY KEY REFERENCES drafts(id) ON DELETE CASCADE, version INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS studio_page_versions(
 id TEXT PRIMARY KEY, page TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE, version INTEGER NOT NULL,
 title TEXT NOT NULL, body TEXT NOT NULL, metadata TEXT NOT NULL, saved INTEGER NOT NULL, UNIQUE(page,version)
);
CREATE TABLE IF NOT EXISTS studio_suggestions(
 id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, page TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
 author TEXT NOT NULL REFERENCES accounts(id), version INTEGER NOT NULL, note TEXT NOT NULL, ai INTEGER NOT NULL, created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS studio_suggestions_page ON studio_suggestions(project,page,created);
CREATE TABLE IF NOT EXISTS studio_suggestion_edits(
 suggestion TEXT NOT NULL REFERENCES studio_suggestions(id) ON DELETE CASCADE, ordinal INTEGER NOT NULL,
 start_offset INTEGER NOT NULL, end_offset INTEGER NOT NULL, quote TEXT NOT NULL, replacement TEXT NOT NULL,
 decision TEXT NOT NULL DEFAULT 'pending' CHECK(decision IN ('pending','accept','reject')),
 decided_version INTEGER, PRIMARY KEY(suggestion,ordinal)
);
CREATE TABLE IF NOT EXISTS studio_critique_anchors(
 critique TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, page TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
 original TEXT NOT NULL, current TEXT
);
