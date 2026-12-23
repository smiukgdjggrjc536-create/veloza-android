-- The current providers schema already excludes legacy URL/provider columns.
-- Keep this migration safe for databases initialized from the current schema.
DELETE FROM providers WHERE source NOT IN ('tiktok','youtube');
