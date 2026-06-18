import { app } from 'electron';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runMigrations } from './migrations';

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) {
    return dbInstance;
  }

  const userDataPath = app.getPath('userData');
  mkdirSync(userDataPath, { recursive: true });
  const dbPath = join(userDataPath, 'nagi-rss.sqlite');
  dbInstance = new DatabaseSync(dbPath);
  runMigrations(dbInstance);
  return dbInstance;
}
