import { v4 as uuidv4 } from 'uuid';
import { getDb } from '@main/db';
import { ClusteringService } from './clusteringService';
import { RecommendationService } from './recommendationService';
import { SettingsService } from './settingsService';
import { NotificationService } from './notificationService';
import { ContentFetchService } from './contentFetchService';
import type { Article, ClusterGenerationSummary } from '@shared/types';
import { getMainWindow } from '@main/window';

export class RecommendationPipeline {
  constructor(
    private readonly clusteringService = new ClusteringService(),
    private readonly recommendationService = new RecommendationService(),
    private readonly settingsService = new SettingsService(),
    private readonly notificationService = new NotificationService(() => getMainWindow()),
    private readonly contentFetchService = new ContentFetchService()
  ) {}

  async processNewArticles(newArticles: Article[]): Promise<number> {
    if (newArticles.length === 0) {
      return 0;
    }

    const settingsResult = this.settingsService.getSettings();
    if (!settingsResult.ok) {
      throw new Error('設定の読み込みに失敗しました。');
    }

    const articles = newArticles.slice(0, settingsResult.data.maxArticlesPerRun);
    const clusters = await this.clusteringService.clusterArticles(articles);
    const clusterArticleIds = new Set(clusters.flatMap((cluster) => cluster.articleIds));
    const articlesForRecommendation = clusterArticleIds.size === 0
      ? articles
      : this.loadArticlesForClusters(Array.from(clusterArticleIds));
    const db = getDb();
    const insert = db.prepare(`
      INSERT INTO clusters (id, title, summary, recommendation_reason, article_ids, created_at)
      VALUES (@id, @title, @summary, @recommendationReason, @articleIds, @createdAt)
    `);

    const now = new Date().toISOString();
    const rows: Array<{
      id: string;
      title: string;
      summary: string;
      recommendationReason: string;
      articleIds: string;
      createdAt: string;
    }> = [];

    for (const cluster of clusters) {
      const result = await this.recommendationService.buildRecommendation(
        cluster,
        articlesForRecommendation
      );
      rows.push({
        id: uuidv4(),
        title: result.title,
        summary: cluster.reason,
        recommendationReason: result.recommendation,
        articleIds: JSON.stringify(cluster.articleIds),
        createdAt: now
      });
    }

    db.exec('BEGIN');
    try {
      for (const row of rows) {
        insert.run(row);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }

    const settings = settingsResult.data;
    if (settings.notificationsEnabled) {
      for (const row of rows) {
        this.notificationService.notifyCluster(row.id, row.title, row.recommendationReason);
      }
    }

    return rows.length;
  }

  async regenerateFromLatestArticles(): Promise<ClusterGenerationSummary> {
    const settingsResult = this.settingsService.getSettings();
    if (!settingsResult.ok) {
      throw new Error(settingsResult.error.message);
    }

    const articles = this.loadLatestArticles(settingsResult.data.maxArticlesPerRun);

    // Enrich articles that don't have full_content yet before clustering
    await this.contentFetchService.enrichArticles(articles.map((a) => a.id));

    // Reload articles so full_content is available for embedding
    const enrichedArticles = this.loadLatestArticles(settingsResult.data.maxArticlesPerRun);

    const db = getDb();
    db.prepare('DELETE FROM clusters').run();

    const clustersCreated = await this.processNewArticles(enrichedArticles);
    return {
      sourceArticlesCount: articles.length,
      clustersCreated
    };
  }

  private loadLatestArticles(limit: number): Article[] {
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
        LIMIT ?
      `)
      .all(limit) as Array<Record<string, string | null>>;

    return rows.map((row) => ({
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
    }));
  }

  private loadArticlesForClusters(articleIds: string[]): Article[] {
    const db = getDb();
    const placeholders = articleIds.map(() => '?').join(', ');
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
        WHERE articles.id IN (${placeholders})
      `)
      .all(...articleIds) as Array<Record<string, string | null>>;

    return rows.map((row) => ({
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
    }));
  }

}
