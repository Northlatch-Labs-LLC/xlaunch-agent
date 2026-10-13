-- up
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE
);
-- down
DROP TABLE users;
-- end of migration 0001-create-users
