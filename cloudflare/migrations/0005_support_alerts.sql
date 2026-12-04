ALTER TABLE support_requests ADD COLUMN alert_sent INTEGER;
ALTER TABLE support_requests ADD COLUMN alert_next INTEGER NOT NULL DEFAULT 0;
ALTER TABLE support_requests ADD COLUMN alert_attempts INTEGER NOT NULL DEFAULT 0;
CREATE INDEX support_requests_alert_queue ON support_requests(alert_next,received) WHERE alert_sent IS NULL;
