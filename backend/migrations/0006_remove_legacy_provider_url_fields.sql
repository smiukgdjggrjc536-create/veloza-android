-- Remove old URL-registered providers and obsolete URL/endpoint configuration.
DELETE FROM providers WHERE source NOT IN ('tiktok','youtube');
ALTER TABLE providers DROP COLUMN endpoint;
ALTER TABLE providers DROP COLUMN enabled;
ALTER TABLE providers DROP COLUMN authorization_note;
ALTER TABLE providers DROP COLUMN url_hosts;
