import type { Article } from '@shared/types';
import { getDb } from '@main/db';
import { EmbeddingService } from './embeddingService';

export type ResolvedCluster = {
  title: string;
  reason: string;
  articleIds: string[];
};

export class ClusteringService {
  constructor(private readonly embeddingService = new EmbeddingService()) {}

  async clusterArticles(articles: Article[]): Promise<ResolvedCluster[]> {
    if (articles.length === 0) {
      return [];
    }

    const contextArticles = this.loadRecentContextArticles(articles, 60);
    const allArticles = dedupeArticles([...articles, ...contextArticles]);
    const vectors = await this.embeddingService.ensureEmbeddings(allArticles);
    const articleMap = new Map(allArticles.map((article) => [article.id, article]));
    const seedIds = new Set(articles.map((article) => article.id));

    const clusters = articles.map((article) =>
      this.buildClusterFromSeed(article, allArticles, vectors)
    );

    return mergeClusters(clusters)
      .map((clusterIds) => {
        const clusterArticles = clusterIds
          .map((articleId) => articleMap.get(articleId))
          .filter((article): article is Article => Boolean(article));

        return {
          title: buildClusterTitle(clusterArticles),
          reason: buildClusterReason(clusterArticles, seedIds, vectors),
          articleIds: clusterArticles.map((article) => article.id)
        };
      })
      .filter((cluster) => cluster.articleIds.length > 0);
  }

  private loadRecentContextArticles(seedArticles: Article[], limit: number): Article[] {
    const excludeIds = new Set(seedArticles.map((article) => article.id));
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
      .all(limit + seedArticles.length) as Array<Record<string, string | null>>;

    return rows
      .map((row) => ({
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
      }))
      .filter((article) => !excludeIds.has(article.id))
      .slice(0, limit);
  }

  private buildClusterFromSeed(
    seed: Article,
    allArticles: Article[],
    vectors: Map<string, number[]>
  ): string[] {
    const seedVector = vectors.get(seed.id);
    if (!seedVector) {
      return [seed.id];
    }

    const neighbors = allArticles
      .filter((article) => article.id !== seed.id)
      .map((article) => ({
        article,
        score: cosineSimilarity(seedVector, vectors.get(article.id))
      }))
      .filter((entry) => entry.score >= 0.56)
      .sort((left, right) => right.score - left.score)
      .slice(0, 2)
      .map((entry) => entry.article.id);

    return [seed.id, ...neighbors];
  }
}

function dedupeArticles(articles: Article[]): Article[] {
  return Array.from(new Map(articles.map((article) => [article.id, article])).values());
}

function mergeClusters(clusters: string[][]): string[][] {
  const merged: Array<Set<string>> = [];

  for (const cluster of clusters) {
    const ids = new Set(cluster);
    const overlapping = merged.filter((existing) => cluster.some((id) => existing.has(id)));

    if (overlapping.length === 0) {
      merged.push(ids);
      continue;
    }

    for (const existing of overlapping) {
      for (const id of existing) {
        ids.add(id);
      }
      merged.splice(merged.indexOf(existing), 1);
    }

    merged.push(ids);
  }

  return merged.map((cluster) => Array.from(cluster));
}

function cosineSimilarity(left: number[], right: number[] | undefined): number {
  if (!right || left.length !== right.length || left.length === 0) {
    return -1;
  }

  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;

  for (let index = 0; index < left.length; index += 1) {
    dot += left[index] * right[index];
    leftNorm += left[index] * left[index];
    rightNorm += right[index] * right[index];
  }

  if (leftNorm === 0 || rightNorm === 0) {
    return -1;
  }

  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

function buildClusterTitle(articles: Article[]): string {
  if (articles.length === 0) {
    return '関連トピック';
  }

  if (articles.length === 1) {
    return articles[0].title;
  }

  const keyword = mostCommonKeyword(articles);
  if (keyword) {
    return `${keyword} 関連`;
  }

  return `${articles[0].title} ほか${articles.length - 1}件`;
}

function buildClusterReason(
  articles: Article[],
  seedIds: Set<string>,
  vectors: Map<string, number[]>
): string {
  if (articles.length <= 1) {
    return '近い記事候補が少なかったため、単独トピックとして扱いました。';
  }

  const seedArticles = articles.filter((article) => seedIds.has(article.id));
  const reference = seedArticles[0] ?? articles[0];
  const referenceVector = vectors.get(reference.id);
  const avgScore =
    referenceVector === undefined
      ? 0
      : articles
          .filter((article) => article.id !== reference.id)
          .map((article) => cosineSimilarity(referenceVector, vectors.get(article.id)))
          .filter((score) => score >= 0)
          .reduce((sum, score, _index, array) => sum + score / array.length, 0);

  const keyword = mostCommonKeyword(articles);
  if (keyword) {
    return `「${keyword}」を軸に、埋め込み類似度 ${avgScore.toFixed(2)} 前後の近い記事をまとめました。`;
  }

  return `埋め込み類似度 ${avgScore.toFixed(2)} 前後の近い記事をまとめました。`;
}

function mostCommonKeyword(articles: Article[]): string | null {
  const counts = new Map<string, number>();

  for (const article of articles) {
    const seen = new Set<string>();
    for (const token of extractKeywords(article.title)) {
      if (seen.has(token)) continue;
      counts.set(token, (counts.get(token) ?? 0) + 1);
      seen.add(token);
    }
  }

  const best = Array.from(counts.entries()).sort(
    (left, right) => right[1] - left[1] || right[0].length - left[0].length
  )[0];
  return best && best[1] >= 2 ? best[0] : null;
}

function extractKeywords(text: string): string[] {
  const tokens = text.match(/[A-Za-z0-9.+-]{3,}|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]{2,}/gu) ?? [];
  return tokens
    .map((token) => token.trim())
    .filter(
      (token) =>
        token.length >= 2 &&
        !(/^[a-z0-9.+-]+$/i.test(token) && token.length < 3) &&
        !looksLikeSlugFragment(token) &&
        !new Set([
          'The',
          'the',
          'to',
          'app',
          'pro',
          'max',
          'got',
          'let',
          'you',
          'your',
          'new',
          'and',
          'for',
          'with',
          'from',
          'that',
          'this',
          'いる',
          'こと',
          'ため',
          '記事',
          'まとめ',
          '関連'
        ]).has(token)
    );
}

function looksLikeSlugFragment(token: string): boolean {
  if (/^[a-z0-9]+(?:-[a-z0-9]+){2,}$/i.test(token)) {
    return true;
  }

  if (/^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(token) && token.length >= 10) {
    return true;
  }

  return false;
}
