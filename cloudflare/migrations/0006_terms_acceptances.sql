CREATE TABLE terms_acceptances(
 account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 version TEXT NOT NULL,
 accepted INTEGER NOT NULL,
 PRIMARY KEY(account,version)
);
