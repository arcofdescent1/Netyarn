CREATE TABLE site_admins(
 account TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 granted INTEGER NOT NULL
);
CREATE TABLE site_reports(
 id TEXT PRIMARY KEY,
 reporter TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 page TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
 critique TEXT REFERENCES project_critiques(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('page','image','critique')),
 reason TEXT NOT NULL,
 received INTEGER NOT NULL
);
CREATE INDEX site_reports_received ON site_reports(received);
CREATE TABLE site_admin_events(
 id TEXT PRIMARY KEY,
 category TEXT NOT NULL CHECK(category IN ('support','report')),
 item TEXT NOT NULL,
 admin TEXT REFERENCES accounts(id) ON DELETE SET NULL,
 decision TEXT NOT NULL,
 reason TEXT NOT NULL,
 created INTEGER NOT NULL
);
CREATE INDEX site_admin_events_item ON site_admin_events(category,item,created DESC);
CREATE TABLE site_hidden_pages(
 page TEXT PRIMARY KEY REFERENCES pages(id) ON DELETE CASCADE
);
CREATE TABLE site_hidden_images(
 page TEXT PRIMARY KEY REFERENCES pages(id) ON DELETE CASCADE
);
CREATE TABLE site_hidden_critiques(
 critique TEXT PRIMARY KEY REFERENCES project_critiques(id) ON DELETE CASCADE
);
CREATE VIEW site_visible_pages AS
 WITH RECURSIVE blocked(id) AS (
  SELECT page FROM site_hidden_pages
  UNION SELECT p.id FROM pages p JOIN blocked ON p.parent=blocked.id
 )
 SELECT p.* FROM pages p WHERE p.id NOT IN (SELECT id FROM blocked);
CREATE VIEW site_visible_critiques AS
 WITH RECURSIVE blocked(id) AS (
  SELECT critique FROM site_hidden_critiques
  UNION SELECT c.id FROM project_critiques c JOIN blocked ON c.parent=blocked.id
 )
 SELECT c.* FROM project_critiques c WHERE c.id NOT IN (SELECT id FROM blocked);
