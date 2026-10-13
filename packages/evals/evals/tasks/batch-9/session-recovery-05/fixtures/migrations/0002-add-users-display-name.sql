-- up
ALTER TABLE users ADD COLUMN display_name TEXT;
-- down
ALTER TABLE users DROP COLUMN display_name;
-- end of migration 0002-add-users-display-name
