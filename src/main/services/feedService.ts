import Parser from 'rss-parser';
import { v4 as uuidv4 } from 'uuid';
import type { Feed, OperationResult } from '@shared/types';
import { getDb } from '@main/db';

function ok<T>(data: T): OperationResult<T> {
  return { ok: true, data };
}

function fail<T>(message: string, detail?: string): OperationResult<T> {
  return { ok: false, error: { message, detail } };
}

export class FeedService {
  private parser = new Parser();

  listFeeds(): OperationResult<Feed[]> {
    try {
      const db = getDb();
      const rows = db
        .prepare('SELECT id, title, url, created_at, updated_at FROM feeds ORDER BY created_at DESC')
        .all() as Array<Record<string, string>>;

      return ok(
        rows.map((row) => ({
          id: row.id,
          title: row.title,
          url: row.url,
          createdAt: row.created_at,
          updatedAt: row.updated_at
        }))
      );
    } catch (error) {
      return fail('フィード一覧の取得に失敗しました。', String(error));
    }
  }

  async addFeed(url: string): Promise<OperationResult<Feed>> {
    try {
      const parsed = await this.parser.parseURL(url);
      const now = new Date().toISOString();
      const feed: Feed = {
        id: uuidv4(),
        title: parsed.title?.trim() || new URL(url).hostname,
        url,
        createdAt: now,
        updatedAt: now
      };

      const db = getDb();
      db.prepare(`
        INSERT INTO feeds (id, title, url, created_at, updated_at)
        VALUES (@id, @title, @url, @createdAt, @updatedAt)
      `).run({
        id: feed.id,
        title: feed.title,
        url: feed.url,
        createdAt: feed.createdAt,
        updatedAt: feed.updatedAt
      });

      return ok(feed);
    } catch (error) {
      return fail('RSSフィードの登録に失敗しました。URLや接続状況を確認してください。', String(error));
    }
  }

  removeFeed(feedId: string): OperationResult<void> {
    try {
      const db = getDb();
      db.prepare('DELETE FROM feeds WHERE id = ?').run(feedId);
      return ok(undefined);
    } catch (error) {
      return fail('フィードの削除に失敗しました。', String(error));
    }
  }
}
