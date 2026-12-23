-- Remove obsolete provider website endpoint and host configuration.
ALTER TABLE providers DROP COLUMN endpoint;
ALTER TABLE providers DROP COLUMN enabled;
ALTER TABLE providers DROP COLUMN authorization_note;
ALTER TABLE providers DROP COLUMN url_hosts;
