import Parser from 'rss-parser';
import { v4 as uuidv4 } from 'uuid';
import type { Article, Feed } from '@shared/types';
import { getDb } from '@main/db';
import { ContentFetchService } from './contentFetchService';

export class RssService {
  private parser = new Parser();
  private contentFetchService = new ContentFetchService();

  async refreshFeeds(feeds: Feed[]): Promise<{ newArticles: Article[]; fetchedFeedsCount: number }> {
    const db = getDb();
    const insertArticle = db.prepare(`
      INSERT INTO articles (
        id, feed_id, title, url, published_at, summary, content_snippet, created_at, updated_at
      )
      VALUES (
        @id, @feedId, @title, @url, @publishedAt, @summary, @contentSnippet, @createdAt, @updatedAt
      )
      ON CONFLICT(url) DO UPDATE SET
        title = excluded.title,
        summary = excluded.summary,
        content_snippet = excluded.content_snippet,
        published_at = excluded.published_at,
        updated_at = excluded.updated_at
    `);

    const existingUrlStmt = db.prepare('SELECT id FROM articles WHERE url = ?');
    const created: Article[] = [];

    for (const feed of feeds) {
      const parsed = await this.parser.parseURL(feed.url);
      const updateFeed = db.prepare('UPDATE feeds SET title = ?, updated_at = ? WHERE id = ?');
      updateFeed.run(parsed.title?.trim() || feed.title, new Date().toISOString(), feed.id);

      for (const item of parsed.items) {
        const url = item.link?.trim();
        if (!url) continue;

        const alreadyExists = existingUrlStmt.get(url) as { id: string } | undefined;
        const now = new Date().toISOString();
        const article: Article = {
          id: alreadyExists?.id ?? uuidv4(),
          feedId: feed.id,
          feedTitle: feed.title,
          title: item.title?.trim() || '(no title)',
          url,
          publishedAt: item.isoDate ?? item.pubDate ?? null,
          summary: item.content?.trim() || item.contentSnippet?.trim() || null,
          contentSnippet: item.contentSnippet?.trim() || null,
          fullContent: null,
          createdAt: now,
          updatedAt: now
        };

        insertArticle.run({
          id: article.id,
          feedId: article.feedId,
          title: article.title,
          url: article.url,
          publishedAt: article.publishedAt,
          summary: article.summary,
          contentSnippet: article.contentSnippet,
          createdAt: article.createdAt,
          updatedAt: article.updatedAt
        });

        if (!alreadyExists) {
          created.push(article);
        }
      }
    }

    if (created.length > 0) {
      // Fire and forget — enrich content in background without blocking RSS refresh
      this.contentFetchService.enrichArticles(created.map((a) => a.id)).catch(() => {});
    }

    return { newArticles: created, fetchedFeedsCount: feeds.length };
  }
}
