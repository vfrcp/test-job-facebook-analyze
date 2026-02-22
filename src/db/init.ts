import { pool } from "../config/db";

const schema = `
  DROP TABLE IF EXISTS posts CASCADE;
  DROP TABLE IF EXISTS sources_for_followers CASCADE;
  DROP TABLE IF EXISTS accounts CASCADE;

  CREATE TABLE accounts (
    id              BIGINT PRIMARY KEY,
    username        TEXT,
    full_name       TEXT,
    description     TEXT,
    is_verified     BOOLEAN NOT NULL DEFAULT FALSE,
    restricted      TEXT,
    _id             INTEGER UNIQUE,
    _status         TEXT,
    id_alt          BIGINT
  );

  CREATE TABLE sources_for_followers (
    _id             INTEGER PRIMARY KEY REFERENCES accounts(_id),
    followers_count INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE posts (
    id              BIGINT PRIMARY KEY,
    created_time    TIMESTAMPTZ NOT NULL,
    profile_id      BIGINT NOT NULL REFERENCES accounts(id),
    text_original   TEXT,
    comments_count  INTEGER NOT NULL DEFAULT 0
  );

  CREATE INDEX idx_posts_profile_id ON posts(profile_id);
  CREATE INDEX idx_posts_created_time ON posts(created_time);
  CREATE INDEX idx_posts_profile_time ON posts(profile_id, created_time);
`;

export async function initDb(): Promise<void> {
  await pool.query(schema);
  console.log("Database schema created.");
}

if (require.main === module) {
  initDb()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
