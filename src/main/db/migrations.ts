import { DEFAULT_PROFILE, DEFAULT_SETTINGS } from './schema';

type SqliteLike = {
  exec(sql: string): void;
  prepare(sql: string): {
    run(params?: Record<string, unknown>): unknown;
  };
};

export function runMigrations(db: SqliteLike): void {
  db.exec(`PRAGMA journal_mode = WAL;`);
  db.exec(`PRAGMA foreign_keys = ON;`);

  // Add full_content column if not exists
  try {
    db.exec(`ALTER TABLE articles ADD COLUMN full_content TEXT`);
  } catch {
    // column already exists
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS feeds (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      url TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS articles (
      id TEXT PRIMARY KEY,
      feed_id TEXT NOT NULL,
      title TEXT NOT NULL,
      url TEXT NOT NULL UNIQUE,
      published_at TEXT,
      summary TEXT,
      content_snippet TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(feed_id) REFERENCES feeds(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS clusters (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      summary TEXT,
      recommendation_reason TEXT NOT NULL,
      article_ids TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY,
      cluster_id TEXT NOT NULL,
      value TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(cluster_id) REFERENCES clusters(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS article_embeddings (
      article_id TEXT PRIMARY KEY,
      vector TEXT NOT NULL,
      source_text TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(article_id) REFERENCES articles(id) ON DELETE CASCADE
    );
  `);

  const insertSetting = db.prepare(`
    INSERT INTO settings (key, value)
    VALUES (@key, @value)
    ON CONFLICT(key) DO NOTHING
  `);

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    insertSetting.run({
      key,
      value: JSON.stringify(value)
    });
  }

  insertSetting.run({
    key: 'userProfile',
    value: JSON.stringify(DEFAULT_PROFILE)
  });
}
