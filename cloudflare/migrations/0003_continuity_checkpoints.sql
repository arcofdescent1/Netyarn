CREATE TABLE continuity_checks(
 id TEXT PRIMARY KEY,
 draft TEXT NOT NULL UNIQUE REFERENCES drafts(id) ON DELETE CASCADE,
 fingerprint TEXT NOT NULL,
 attempt TEXT NOT NULL,
 completed INTEGER NOT NULL DEFAULT 0,
 updated INTEGER NOT NULL
);
CREATE INDEX continuity_checks_updated ON continuity_checks(updated);
CREATE TABLE continuity_check_batches(
 continuity_check TEXT NOT NULL REFERENCES continuity_checks(id) ON DELETE CASCADE,
 batch INTEGER NOT NULL,
 result TEXT NOT NULL,
 PRIMARY KEY(continuity_check,batch)
);
