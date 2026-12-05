-- #1432: a snapshot build must not clear `stale` if the feed was invalidated while it ran.
ALTER TABLE rss_snapshot_presence ADD COLUMN generation BIGINT NOT NULL DEFAULT 0;
