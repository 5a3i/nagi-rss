import type { Article } from '@shared/types';
import { OllamaService } from './ollamaService';
import type { ResolvedCluster } from './clusteringService';

const RECOMMENDATION_PROMPT = `
あなたは情報整理アシスタントです。
以下の記事クラスタをもとに、JSON形式で回答してください。
出力形式（必ずこの形式のみ、他のテキスト不要）:
{"title":"クラスタタイトル","recommendation":"推薦文"}

title の制約:
- 20文字以内
- 記事の実際の内容を反映したテーマ名
- 抽象的すぎない（「AI関連」ではなく「ローカルLLM実践」など）
- Markdown・記号禁止

recommendation の制約:
- 120文字以内
- 日本語
- 記事群の共通テーマや注目ポイントを簡潔に説明する
- Markdown禁止・箇条書き禁止・強調記号禁止
- 抽象語だけで終わらせず、記事タイトル中の具体語を1つ以上入れる
- 可能なら「まず読むなら『記事タイトル』」の形で1本すすめる

記事クラスタ:
{{clusterJson}}
`.trim();

export type RecommendationResult = {
  title: string;
  recommendation: string;
};

export class RecommendationService {
  constructor(private readonly ollamaService = new OllamaService()) {}

  async buildRecommendation(
    cluster: ResolvedCluster,
    articles: Article[]
  ): Promise<RecommendationResult> {
    const clusterArticles = articles
      .filter((article) => cluster.articleIds.includes(article.id))
      .slice(0, 3);
    const leadArticle = pickLeadArticle(clusterArticles);
    const prompt = RECOMMENDATION_PROMPT.replace(
      '{{clusterJson}}',
      JSON.stringify(
        {
          leadArticleTitle: leadArticle ? normalizeTitle(leadArticle.title) : null,
          articles: clusterArticles.map((article) => ({
            title: normalizeTitle(article.title),
            feedTitle: article.feedTitle,
            summary: truncate(article.summary ?? article.contentSnippet ?? '', 140)
          }))
        },
        null,
        2
      )
    );

    const raw = await this.ollamaService.chat(prompt);
    return parseRecommendationResponse(raw, cluster.title);
  }
}

function truncate(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength)}…`;
}

function sanitizeText(value: string): string {
  return value
    .replace(/[*_`#>]/g, ' ')
    .replace(/[""]/g, '"')
    .replace(/\s+/g, ' ')
    .replace(/^おすすめ理由[:：]\s*/i, '')
    .trim();
}

function parseRecommendationResponse(raw: string, fallbackTitle: string): RecommendationResult {
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
      const title = typeof parsed.title === 'string' && parsed.title.trim()
        ? sanitizeText(parsed.title).slice(0, 20)
        : fallbackTitle;
      const recommendation = typeof parsed.recommendation === 'string' && parsed.recommendation.trim()
        ? sanitizeText(parsed.recommendation).slice(0, 120)
        : sanitizeText(raw).slice(0, 120);
      return { title, recommendation };
    } catch {
      // fall through
    }
  }
  return {
    title: fallbackTitle,
    recommendation: sanitizeText(raw).slice(0, 120)
  };
}

function pickLeadArticle(articles: Article[]): Article | null {
  if (articles.length === 0) {
    return null;
  }

  return [...articles].sort((left, right) => {
    return new Date(right.publishedAt ?? right.createdAt).getTime() -
      new Date(left.publishedAt ?? left.createdAt).getTime();
  })[0];
}

function normalizeTitle(value: string): string {
  return value
    .replace(/&#8216;|&#8217;/g, "'")
    .replace(/&#8220;|&#8221;/g, '"')
    .replace(/&#8230;/g, '…')
    .replace(/&amp;/g, '&')
    .replace(/&#8211;/g, '–')
    .trim();
}
