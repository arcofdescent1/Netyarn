
CREATE TABLE account_factors(
 account TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 secret TEXT NOT NULL, last_step INTEGER NOT NULL DEFAULT -1
);
CREATE TABLE factor_challenges(
 id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 purpose TEXT NOT NULL CHECK(purpose IN ('enable','login','disable')), secret TEXT NOT NULL,
 password_hash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
 claim TEXT, UNIQUE(account,purpose)
);
CREATE INDEX factor_challenges_expiry ON factor_challenges(expires);
CREATE TABLE factor_recovery(
 account TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
 proof TEXT NOT NULL, PRIMARY KEY(account,proof)
);
