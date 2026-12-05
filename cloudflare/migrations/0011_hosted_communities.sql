
CREATE TABLE community_spaces(
 id TEXT PRIMARY KEY, owner TEXT REFERENCES accounts(id), kind TEXT NOT NULL CHECK(kind IN ('Forum','Guild','Group')),
 title TEXT NOT NULL, description TEXT NOT NULL, tags TEXT NOT NULL, policy TEXT NOT NULL CHECK(policy IN ('Open','Invite only','Request to join')),
 end_date TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0, rules TEXT NOT NULL DEFAULT '', metadata TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE forum_moderators(
 account TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 granted_by TEXT NOT NULL REFERENCES accounts(id)
);
CREATE TABLE community_members(
 space TEXT NOT NULL REFERENCES community_spaces(id), account TEXT NOT NULL REFERENCES accounts(id),
 role TEXT NOT NULL CHECK(role IN ('member','moderator')), PRIMARY KEY(space,account)
);
CREATE TABLE community_offers(
 id TEXT PRIMARY KEY, space TEXT NOT NULL REFERENCES community_spaces(id), account TEXT NOT NULL REFERENCES accounts(id),
 kind TEXT NOT NULL CHECK(kind IN ('invitation','request')), role TEXT NOT NULL CHECK(role IN ('member','moderator')), UNIQUE(space,account)
);
CREATE TABLE community_posts(
 id TEXT PRIMARY KEY, space TEXT NOT NULL REFERENCES community_spaces(id), parent TEXT REFERENCES community_posts(id),
 author TEXT NOT NULL REFERENCES accounts(id), title TEXT NOT NULL, body TEXT NOT NULL,
 created INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, pin TEXT NOT NULL DEFAULT '' CHECK(pin IN ('','Announcement','Critique request'))
);
CREATE TABLE community_votes(
 post TEXT NOT NULL REFERENCES community_posts(id), account TEXT NOT NULL REFERENCES accounts(id),
 value INTEGER NOT NULL CHECK(value IN (-1,1)), PRIMARY KEY(post,account)
);
CREATE TABLE community_chat(
 id TEXT PRIMARY KEY, space TEXT NOT NULL REFERENCES community_spaces(id), author TEXT NOT NULL REFERENCES accounts(id),
 body TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE TABLE community_reports(
 id TEXT PRIMARY KEY, space TEXT NOT NULL REFERENCES community_spaces(id), post TEXT NOT NULL REFERENCES community_posts(id),
 reporter TEXT NOT NULL REFERENCES accounts(id), reason TEXT NOT NULL, outcome TEXT, actor TEXT REFERENCES accounts(id),
 decision TEXT, appeal TEXT, verdict TEXT, appeal_actor TEXT REFERENCES accounts(id), response TEXT
);
CREATE UNIQUE INDEX community_pending_reports ON community_reports(post,reporter) WHERE actor IS NULL;
CREATE TABLE community_notices(
 id TEXT PRIMARY KEY, space TEXT NOT NULL REFERENCES community_spaces(id), recipient TEXT NOT NULL REFERENCES accounts(id),
 kind TEXT NOT NULL, target TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX community_notices_recipient ON community_notices(recipient,created DESC);
CREATE INDEX community_offers_recipient ON community_offers(account,space);
CREATE INDEX community_members_account ON community_members(account,space);
CREATE INDEX community_posts_space ON community_posts(space,created);
CREATE INDEX community_reports_space ON community_reports(space);
CREATE INDEX community_chat_space ON community_chat(space,created);
INSERT INTO community_spaces(id,kind,title,description,tags,policy,end_date,rules)
 VALUES('forum','Forum','Forum','Talk writing craft, ask for critiques, and share what you are reading.','','Open','','Use specific, respectful feedback. Share work you have permission to post.');
ALTER TABLE projects ADD COLUMN space_id TEXT REFERENCES community_spaces(id);
CREATE INDEX projects_community ON projects(space_id);
CREATE VIEW hosted_project_roles AS
 SELECT id AS project, owner AS account, 'owner' AS role FROM projects
 UNION ALL
 SELECT p.id,m.account,m.role FROM projects p JOIN members m ON p.id=m.project
 WHERE p.space_id IS NULL AND p.audience<>'Personal' AND m.account<>p.owner
 UNION ALL
 SELECT p.id,cm.account,COALESCE(m.role,'contributor') FROM projects p JOIN community_members cm ON cm.space=p.space_id
 LEFT JOIN members m ON m.project=p.id AND m.account=cm.account WHERE cm.account<>p.owner
 UNION ALL
 SELECT p.id,s.owner,COALESCE(m.role,'contributor') FROM projects p JOIN community_spaces s ON s.id=p.space_id
 LEFT JOIN members m ON m.project=p.id AND m.account=s.owner WHERE s.owner<>p.owner;
CREATE VIEW hosted_visible_community_posts AS
 WITH RECURSIVE visible(id) AS (
  SELECT id FROM community_posts WHERE parent IS NULL AND hidden=0
  UNION ALL
  SELECT p.id FROM community_posts p JOIN visible v ON v.id=p.parent WHERE p.hidden=0
 )
 SELECT p.* FROM community_posts p JOIN visible v ON v.id=p.id;
