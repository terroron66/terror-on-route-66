CREATE TABLE IF NOT EXISTS invite_links (
  email TEXT PRIMARY KEY NOT NULL REFERENCES invitations(email) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX IF NOT EXISTS invite_links_expiry ON invite_links(expires_at);
