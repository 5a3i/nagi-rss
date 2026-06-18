import { v4 as uuidv4 } from 'uuid';
import { getDb } from '@main/db';
import { ClusteringService } from './clusteringService';
import { RecommendationService } from './recommendationService';
import { SettingsService } from './settingsService';
import { NotificationService } from './notificationService';
import type { Article, ClusterGenerationSummary, UserProfile } from '@shared/types';
import { getMainWindow } from '@main/window';

export class RecommendationPipeline {
  constructor(
    private readonly clusteringService = new ClusteringService(),
    private readonly recommendationService = new RecommendationService(),
    private readonly settingsService = new SettingsService(),
    private readonly notificationService = new NotificationService(() => getMainWindow())
  ) {}

  async processNewArticles(newArticles: Article[]): Promise<number> {
    if (newArticles.length === 0) {
      return 0;
    }

    const settingsResult = this.settingsService.getSettings();
    const profileResult = this.settingsService.getProfile();
    if (!settingsResult.ok || !profileResult.ok) {
      throw new Error('設定またはプロフィールの読み込みに失敗しました。');
    }

    const articles = newArticles.slice(0, settingsResult.data.maxArticlesPerRun);
    const rawClusters = await this.clusteringService.clusterArticles(articles);
    const clusterArticleIds = new Set(rawClusters.flatMap((cluster) => cluster.articleIds));
    const articlesForRecommendation = clusterArticleIds.size === 0
      ? articles
      : this.loadArticlesForClusters(Array.from(clusterArticleIds));
    const clusters = this.rankClustersForDisplay(
      rawClusters,
      articlesForRecommendation,
      profileResult.data
    );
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
        articlesForRecommendation,
        profileResult.data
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

    if (settingsResult.data.notificationsEnabled) {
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
    const db = getDb();
    db.prepare('DELETE FROM clusters').run();

    const clustersCreated = await this.processNewArticles(articles);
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
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at)
    }));
  }

  private rankClustersForDisplay(
    clusters: Awaited<ReturnType<ClusteringService['clusterArticles']>>,
    articles: Article[],
    userProfile: UserProfile
  ) {
    const articleMap = new Map(articles.map((article) => [article.id, article]));

    const scored = clusters
      .map((cluster) => {
        const clusterArticles = cluster.articleIds
          .map((articleId) => articleMap.get(articleId))
          .filter((article): article is Article => Boolean(article));

        return {
          cluster,
          score: scoreClusterForUser(clusterArticles, userProfile)
        };
      })
      .filter(({ cluster }) => cluster.articleIds.length > 0)
      .sort((left, right) => right.score - left.score);

    return scored.slice(0, 4).map(({ cluster }) => cluster);
  }
}

function scoreClusterForUser(
  articles: Article[],
  userProfile: UserProfile
): number {
  if (articles.length === 0) {
    return 0;
  }

  const combined = articles
    .map((article) => `${article.title} ${article.summary ?? ''} ${article.contentSnippet ?? ''}`)
    .join(' ')
    .toLowerCase();
  const profileTerms = [...userProfile.interests, ...userProfile.currentProjects]
    .join(' ')
    .toLowerCase();

  const uniqueFeeds = new Set(articles.map((article) => article.feedId)).size;
  const feedDiversityPenalty = uniqueFeeds === 1 && articles.length >= 2 ? 0.6 : 0;

  let score = articles.length >= 2 ? 1.2 : 0.45;
  score -= feedDiversityPenalty;

  if (/(llm|ai|agent|prompt|chatgpt|claude|gemma|ollama)/i.test(combined)) score += 0.8;
  if (/(mac|apple|ios|desktop|app|ux|product|workflow)/i.test(combined)) score += 0.45;
  if (/(rust|rails|developer|cli|開発|実装|エンジニア)/i.test(combined)) score += 0.45;

  if (/(llm|ai|mac|product|workflow|rss|アプリ|開発)/i.test(profileTerms)) {
    score += 0.35;
  }

  if (/(prime day|deal|sale|shopping|fortnite|skin|midterms|election)/i.test(combined)) {
    score -= 0.9;
  }

  if (articles.length === 1 && !/(llm|ai|mac|apple|adobe|rust|rails|app)/i.test(combined)) {
    score -= 0.4;
  }

  return score;
}
