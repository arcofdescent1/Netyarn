CREATE TABLE support_requests(
 id TEXT PRIMARY KEY,
 topic TEXT NOT NULL CHECK(topic IN ('account','privacy','safety','copyright','accessibility','feedback')),
 email TEXT NOT NULL,
 url TEXT NOT NULL,
 message TEXT NOT NULL,
 received INTEGER NOT NULL
);
CREATE INDEX support_requests_received ON support_requests(received);
