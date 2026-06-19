import type { Article, Feed, OperationResult, RefreshSummary } from '@shared/types';
import { getDb } from '@main/db';
import { FeedService } from './feedService';
import { RssService } from './rssService';
import { RecommendationPipeline } from './recommendationPipeline';

function ok<T>(data: T): OperationResult<T> {
  return { ok: true, data };
}

function fail<T>(message: string, detail?: string): OperationResult<T> {
  return { ok: false, error: { message, detail } };
}

export class ArticleService {
  constructor(
    private readonly feedService = new FeedService(),
    private readonly rssService = new RssService(),
    private readonly recommendationPipeline = new RecommendationPipeline()
  ) {}

  listArticles(): OperationResult<Article[]> {
    try {
      const db = getDb();
      const rows = db
        .prepare(`
          SELECT
            articles.id,
            articles.feed_id,
            feeds.title AS feed_title,
            articles.title,
            articles.url,
            articles.published_at,
            articles.summary,
            articles.content_snippet,
            articles.full_content,
            articles.created_at,
            articles.updated_at
          FROM articles
          JOIN feeds ON feeds.id = articles.feed_id
          ORDER BY COALESCE(articles.published_at, articles.created_at) DESC
        `)
        .all() as Array<Record<string, string | null>>;

      return ok(
        rows.map((row) => ({
          id: String(row.id),
          feedId: String(row.feed_id),
          feedTitle: String(row.feed_title),
          title: String(row.title),
          url: String(row.url),
          publishedAt: row.published_at,
          summary: row.summary,
          contentSnippet: row.content_snippet,
          fullContent: row.full_content ?? null,
          createdAt: String(row.created_at),
          updatedAt: String(row.updated_at)
        }))
      );
    } catch (error) {
      return fail('記事一覧の取得に失敗しました。', String(error));
    }
  }

  async refreshArticles(): Promise<OperationResult<RefreshSummary>> {
    const feedsResult = this.feedService.listFeeds();
    if (!feedsResult.ok) {
      return fail(feedsResult.error.message, feedsResult.error.detail);
    }

    const feeds: Feed[] = feedsResult.data;
    if (feeds.length === 0) {
      return ok({
        newArticlesCount: 0,
        fetchedFeedsCount: 0,
        clustersCreated: 0
      });
    }

    try {
      const { newArticles, fetchedFeedsCount } = await this.rssService.refreshFeeds(feeds);
      let clustersCreated = 0;

      try {
        clustersCreated = await this.recommendationPipeline.processNewArticles(newArticles);
      } catch (error) {
        return fail(
          '記事取得は完了しましたが、おすすめクラスタの生成に失敗しました。',
          String(error)
        );
      }

      return ok({
        newArticlesCount: newArticles.length,
        fetchedFeedsCount,
        clustersCreated
      });
    } catch (error) {
      return fail('RSS取得に失敗しました。フィードURLやネットワーク状態を確認してください。', String(error));
    }
  }
}
