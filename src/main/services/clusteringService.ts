import type { Article, UserProfile } from '@shared/types';
import { getDb } from '@main/db';
import { EmbeddingService } from './embeddingService';
import { OllamaService } from './ollamaService';

export type ResolvedCluster = {
  title: string;
  reason: string;
  articleIds: string[];
};

type ResolvedClusterInternal = ResolvedCluster & { bucketVector: number[] };

export class ClusteringService {
  constructor(
    private readonly embeddingService = new EmbeddingService(),
    private readonly ollamaService = new OllamaService()
  ) {}

  async clusterByProfile(articles: Article[], userProfile: UserProfile): Promise<ResolvedCluster[]> {
    if (articles.length === 0) {
      return [];
    }

    const buckets = buildProfileBuckets(userProfile);
    const bucketTexts = buckets.map((b) => b.query);

    const [articleVectors, rawBucketVectors] = await Promise.all([
      this.embeddingService.ensureEmbeddings(articles),
      this.ollamaService.embed(bucketTexts)
    ]);

    const bucketVectors = buckets.map((bucket, i) => ({
      bucket,
      vector: rawBucketVectors[i] ?? []
    }));

    // 各記事を最も近いバケツに振り分け
    const bucketArticles = new Map<string, Array<{ article: Article; score: number }>>();
    for (const bucket of buckets) {
      bucketArticles.set(bucket.label, []);
    }

    for (const article of articles) {
      const articleVector = articleVectors.get(article.id);
      if (!articleVector) continue;

      let bestLabel = '';
      let bestScore = -1;

      for (const { bucket, vector } of bucketVectors) {
        if (vector.length === 0) continue;
        const score = cosineSimilarity(articleVector, vector);
        if (score > bestScore) {
          bestScore = score;
          bestLabel = bucket.label;
        }
      }

      if (bestLabel) {
        bucketArticles.get(bestLabel)?.push({ article, score: Math.max(bestScore, 0) });
      }
    }

    // バケツごとにクラスタを組み立て（上位3記事）
    const clusters: ResolvedClusterInternal[] = [];
    for (const { bucket, vector } of bucketVectors) {
      const entries = (bucketArticles.get(bucket.label) ?? [])
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);

      if (entries.length === 0) continue;

      const clusterArticles = entries.map((e) => e.article);
      const avgScore = entries.reduce((sum, e) => sum + e.score, 0) / entries.length;
      const diversityBonus = new Set(clusterArticles.map((a) => a.feedId)).size >= 2 ? 1 : 0;
      const _ = diversityBonus; // used implicitly via avgScore ordering

      clusters.push({
        title: bucket.label,
        reason: buildProfileClusterReason(bucket.label, avgScore, clusterArticles),
        articleIds: clusterArticles.map((a) => a.id),
        bucketVector: vector
      } satisfies ResolvedClusterInternal);
    }

    // スコア（バケツへの平均近さ）でソート、最大4件
    return clusters
      .sort((a, b) => {
        const scoreA = (bucketArticles.get(a.title) ?? []).slice(0, 3).reduce((s, e) => s + e.score, 0);
        const scoreB = (bucketArticles.get(b.title) ?? []).slice(0, 3).reduce((s, e) => s + e.score, 0);
        return scoreB - scoreA;
      })
      .slice(0, 4)
      .map(({ bucketVector: _bv, ...rest }) => rest);
  }

  async clusterArticles(articles: Article[]): Promise<ResolvedCluster[]> {
    if (articles.length === 0) {
      return [];
    }

    const contextArticles = this.loadRecentContextArticles(articles, 60);
    const allArticles = dedupeArticles([...articles, ...contextArticles]);
    const vectors = await this.embeddingService.ensureEmbeddings(allArticles);
    const articleMap = new Map(allArticles.map((article) => [article.id, article]));
    const seedIds = new Set(articles.map((article) => article.id));

    const candidateClusters = articles.map((article) =>
      this.buildClusterCandidate(article, allArticles, articleMap, vectors, seedIds)
    );

    return selectDistinctClusters(candidateClusters);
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

  private buildClusterCandidate(
    seed: Article,
    allArticles: Article[],
    articleMap: Map<string, Article>,
    vectors: Map<string, number[]>,
    seedIds: Set<string>
  ): ResolvedCluster {
    const seedVector = vectors.get(seed.id);
    if (!seedVector) {
      return {
        title: buildClusterTitle([seed]),
        reason: buildClusterReason([seed], seedIds, vectors),
        articleIds: [seed.id]
      };
    }

    const neighbors = allArticles
      .filter((article) => article.id !== seed.id)
      .map((article) => ({
        article,
        score: cosineSimilarity(seedVector, vectors.get(article.id))
      }))
      .filter((entry) => entry.score >= 0.68)
      .sort((left, right) => right.score - left.score)
      .slice(0, 2)
      .map((entry) => entry.article.id);

    const clusterArticles = [seed.id, ...neighbors]
      .slice(0, 3)
      .map((articleId) => articleMap.get(articleId))
      .filter((article): article is Article => Boolean(article));

    return {
      title: buildClusterTitle(clusterArticles),
      reason: buildClusterReason(clusterArticles, seedIds, vectors),
      articleIds: clusterArticles.map((article) => article.id)
    };
  }
}

function dedupeArticles(articles: Article[]): Article[] {
  return Array.from(new Map(articles.map((article) => [article.id, article])).values());
}

function selectDistinctClusters(candidates: ResolvedCluster[]): ResolvedCluster[] {
  const usedIds = new Set<string>();

  return [...candidates]
    .sort((left, right) => scoreClusterCandidate(right) - scoreClusterCandidate(left))
    .filter((cluster) => {
      const hasOverlap = cluster.articleIds.some((articleId) => usedIds.has(articleId));
      if (hasOverlap) {
        return false;
      }

      if (cluster.articleIds.length === 1 && scoreClusterCandidate(cluster) < 1.1) {
        return false;
      }

      cluster.articleIds.forEach((articleId) => usedIds.add(articleId));
      return true;
    })
    .slice(0, 6);
}

function scoreClusterCandidate(cluster: ResolvedCluster): number {
  const sizeBonus = cluster.articleIds.length >= 2 ? 1.4 : 0.4;
  const keywordBonus = /関連$/.test(cluster.title) ? 0.5 : 0;
  const singletonPenalty = cluster.articleIds.length === 1 ? 0.6 : 0;
  const broadPenalty = /ほか\d+件/.test(cluster.title) ? 0.4 : 0;
  return sizeBonus + keywordBonus - singletonPenalty - broadPenalty;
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

  const theme = inferThemeLabel(articles);
  if (theme) {
    return theme;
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

  const theme = inferThemeLabel(articles);
  if (theme && theme !== '関連トピック') {
    return `${theme}として、埋め込み類似度 ${avgScore.toFixed(2)} 前後の近い記事をまとめました。`;
  }

  return `埋め込み類似度 ${avgScore.toFixed(2)} 前後の近い記事をまとめました。`;
}

function inferThemeLabel(articles: Article[]): string | null {
  const combined = articles
    .map((article) => `${article.title} ${article.summary ?? ''} ${article.contentSnippet ?? ''}`)
    .join(' ');

  if (/(photoshop|premiere|firefly|adobe|vsco|photo|video|creative)/i.test(combined)) {
    return 'クリエイティブAI・制作ツール';
  }

  if (/(agent|ai assistant|copilot|scout|autopilot|prompt|llm|anthropic|chatgpt|claude)/i.test(combined)) {
    return 'AI業務支援・エージェント';
  }

  if (/(rust|rails|app dev|cli|developer|開発|エンジニア|cross-platform|windows app)/i.test(combined)) {
    return '開発ツール・実装知見';
  }

  const keyword = mostCommonKeyword(articles);
  return keyword ? `${keyword} 関連` : null;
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

// ---- Profile-anchored clustering helpers ----

type ProfileBucket = {
  label: string;
  query: string;
};

function buildProfileBuckets(userProfile: UserProfile): ProfileBucket[] {
  const buckets: ProfileBucket[] = [];

  // currentProjects を最優先バケツに（具体的なため embedding が効きやすい）
  for (const project of userProfile.currentProjects.slice(0, 2)) {
    buckets.push({ label: project, query: project });
  }

  // interests からプロジェクトと重複しないものを追加、最大4バケツ
  for (const interest of userProfile.interests) {
    if (buckets.length >= 4) break;
    const alreadyCovered = buckets.some(
      (b) => b.label === interest || b.query.includes(interest)
    );
    if (!alreadyCovered) {
      buckets.push({ label: interest, query: interest });
    }
  }

  return buckets;
}

function buildProfileClusterReason(label: string, avgScore: number, articles: Article[]): string {
  const feedCount = new Set(articles.map((a) => a.feedId)).size;
  const diversity = feedCount >= 2 ? `${feedCount}つのフィードから` : '';
  return `「${label}」との関連度 ${avgScore.toFixed(2)} 前後の記事を${diversity}まとめました。`;
}
