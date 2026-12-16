CREATE TABLE IF NOT EXISTS venues (
 id TEXT PRIMARY KEY, name TEXT NOT NULL
);
INSERT OR IGNORE INTO venues(id,name) VALUES ('terror','Terror On Route 66');
CREATE TABLE IF NOT EXISTS venue_members (
 venue_id TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
 member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 crew_id TEXT,
 PRIMARY KEY(venue_id,member_id),
 UNIQUE(venue_id,crew_id)
);
CREATE TABLE IF NOT EXISTS check_attempts (
 member_id TEXT NOT NULL, venue_id TEXT NOT NULL, bucket INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(member_id,venue_id,bucket)
);
CREATE TABLE IF NOT EXISTS sms_contacts (
 member_id TEXT PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
 phone TEXT NOT NULL UNIQUE, consent_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS push_devices (
 endpoint TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS push_devices_member ON push_devices(member_id);
CREATE TABLE IF NOT EXISTS notification_limits (
 member_id TEXT NOT NULL, action TEXT NOT NULL, bucket INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(member_id,action,bucket)
);
