import type {
  Article,
  Cluster,
  ClusterDetail,
  ClusterGenerationSummary,
  OperationResult
} from '@shared/types';
import { getDb } from '@main/db';
import { RecommendationPipeline } from './recommendationPipeline';

function ok<T>(data: T): OperationResult<T> {
  return { ok: true, data };
}

function fail<T>(message: string, detail?: string): OperationResult<T> {
  return { ok: false, error: { message, detail } };
}

function mapCluster(row: Record<string, string>): Cluster {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary || null,
    recommendationReason: row.recommendation_reason,
    articleIds: JSON.parse(row.article_ids),
    createdAt: row.created_at
  };
}

export class ClusterService {
  constructor(private readonly recommendationPipeline = new RecommendationPipeline()) {}

  listClusters(): OperationResult<Cluster[]> {
    try {
      const db = getDb();
      const rows = db
        .prepare(`
          SELECT id, title, summary, recommendation_reason, article_ids, created_at
          FROM clusters
          ORDER BY created_at DESC
        `)
        .all() as Array<Record<string, string>>;

      return ok(rows.map(mapCluster));
    } catch (error) {
      return fail('おすすめクラスタ一覧の取得に失敗しました。', String(error));
    }
  }

  getCluster(clusterId: string): OperationResult<ClusterDetail> {
    try {
      const db = getDb();
      const clusterRow = db
        .prepare(`
          SELECT id, title, summary, recommendation_reason, article_ids, created_at
          FROM clusters
          WHERE id = ?
        `)
        .get(clusterId) as Record<string, string> | undefined;

      if (!clusterRow) {
        return fail('指定したクラスタが見つかりません。');
      }

      const cluster = mapCluster(clusterRow);
      if (cluster.articleIds.length === 0) {
        return ok({
          cluster,
          articles: []
        });
      }

      const articleRows = db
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
          WHERE articles.id IN (${cluster.articleIds.map(() => '?').join(',')})
        `)
        .all(...cluster.articleIds) as Array<Record<string, string | null>>;

      const articleMap = new Map(
        articleRows.map((row) => [
          row.id as string,
          {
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
          } satisfies Article
        ])
      );

      return ok({
        cluster,
        articles: cluster.articleIds
          .map((id) => articleMap.get(id))
          .filter((article): article is Article => Boolean(article))
      });
    } catch (error) {
      return fail('クラスタ詳細の取得に失敗しました。', String(error));
    }
  }

  async regenerateClusters(): Promise<OperationResult<ClusterGenerationSummary>> {
    try {
      const summary = await this.recommendationPipeline.regenerateFromLatestArticles();
      return ok(summary);
    } catch (error) {
      return fail('おすすめクラスタの再生成に失敗しました。', String(error));
    }
  }
}
