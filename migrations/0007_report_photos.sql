CREATE TABLE IF NOT EXISTS haunt_report_photos (
 id TEXT PRIMARY KEY,
 venue_id TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
 target TEXT NOT NULL CHECK(target IN ('issue','incident')),
 entity_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('report','repair','incident')),
 slot INTEGER NOT NULL CHECK(slot BETWEEN 0 AND 3),
 uploaded_by TEXT NOT NULL,
 created_at TEXT NOT NULL,
 size INTEGER NOT NULL CHECK(size BETWEEN 1 AND 327680),
 image BLOB NOT NULL,
 UNIQUE(venue_id,target,entity_id,kind,slot)
);
CREATE INDEX IF NOT EXISTS haunt_report_photos_lookup ON haunt_report_photos(venue_id,target,entity_id,kind);
CREATE INDEX IF NOT EXISTS haunt_report_photos_size ON haunt_report_photos(size);
