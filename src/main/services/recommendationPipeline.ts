import { v4 as uuidv4 } from 'uuid';
import { getDb } from '@main/db';
import { ClusteringService } from './clusteringService';
import { RecommendationService } from './recommendationService';
import { SettingsService } from './settingsService';
import { NotificationService } from './notificationService';
import type { Article } from '@shared/types';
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
    const clusters = await this.clusteringService.clusterArticles(articles);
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
      const recommendationReason = await this.recommendationService.buildRecommendation(
        cluster,
        articles,
        profileResult.data
      );
      rows.push({
        id: uuidv4(),
        title: cluster.title,
        summary: cluster.reason,
        recommendationReason,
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
}
