import type { Article, UserProfile } from '@shared/types';
import { OllamaService } from './ollamaService';
import type { ResolvedCluster } from './clusteringService';

const RECOMMENDATION_PROMPT = `
あなたはユーザー専属の情報推薦アシスタントです。
以下のユーザープロファイルと記事クラスタをもとに、JSON形式で回答してください。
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
- 単なる要約ではなく、ユーザーにとっての意味を書く
- 煽らない
- 仕事や現在の関心にどう関係するかを明確にする
- Markdown禁止・箇条書き禁止・強調記号禁止
- 抽象語だけで終わらせず、記事タイトル中の具体語を1つ以上入れる
- 「なぜ今このユーザー向けなのか」を1文目で示す
- 可能なら「まず読むなら『記事タイトル』」の形で1本すすめる
- 次の型に近づける:
  「{関心テーマ}に関係します。{具体的に役立つ理由}。まず読むなら『{記事タイトル}』です。」

ユーザープロファイル:
{{userProfileJson}}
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
    articles: Article[],
    userProfile: UserProfile
  ): Promise<RecommendationResult> {
    const clusterArticles = articles
      .filter((article) => cluster.articleIds.includes(article.id))
      .slice(0, 3);
    const leadArticle = pickLeadArticle(clusterArticles);
    const prompt = RECOMMENDATION_PROMPT.replace(
      '{{userProfileJson}}',
      JSON.stringify(buildPromptProfile(userProfile), null, 2)
    ).replace(
      '{{clusterJson}}',
      JSON.stringify(
        {
          leadArticleTitle: leadArticle ? normalizeTitle(leadArticle.title) : null,
          recommendedAngle: inferRecommendedAngle(clusterArticles, userProfile),
          whyNow: inferWhyNow(clusterArticles, userProfile),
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
    .replace(/[“”]/g, '”')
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

function buildPromptProfile(userProfile: UserProfile) {
  return {
    interests: userProfile.interests.slice(0, 5),
    currentProjects: userProfile.currentProjects.slice(0, 3),
    preferredNotificationStyle: userProfile.preferredNotificationStyle,
    avoid: userProfile.avoid,
    strongestThemes: inferProfileThemes(userProfile)
  };
}

function inferProfileThemes(userProfile: UserProfile): string[] {
  const joined = [...userProfile.interests, ...userProfile.currentProjects].join(' / ');
  const themes: string[] = [];

  if (/(llm|ai|agent|ローカルllm)/i.test(joined)) themes.push('ローカルLLM活用');
  if (/(mac|ios|apple|アプリ)/i.test(joined)) themes.push('Macアプリ開発');
  if (/(pdm|プロダクト|saas|nagi)/i.test(joined)) themes.push('プロダクト設計');
  if (/(効率|滑らか|ツール|workflow|仕事)/i.test(joined)) themes.push('業務効率化');

  return themes.length > 0 ? themes : userProfile.interests.slice(0, 3);
}

function inferRecommendedAngle(articles: Article[], userProfile: UserProfile): string {
  const text = articles.map((article) => `${article.title} ${article.summary ?? ''}`).join(' ');
  const profileThemes = inferProfileThemes(userProfile);

  if (/(photoshop|premiere|firefly|adobe|vsco|photo|video)/i.test(text)) {
    return `${profileThemes[0] ?? '制作支援'}に関係するクリエイティブAIの実務変化`;
  }

  if (/(apple|mac|ram|studio pro|app)/i.test(text)) {
    return `${profileThemes[0] ?? '開発'}に関係するプロダクト・プラットフォーム動向`;
  }

  if (/(scout|autopilot|anthropic|export|ai|agent|llm|chatgpt|claude|prompt)/i.test(text)) {
    return `${profileThemes[0] ?? 'ローカルLLM活用'}に関係する業務導入と運用のヒント`;
  }

  if (/(fortnite|game|subscription|studio)/i.test(text)) {
    return `${profileThemes.at(1) ?? 'プロダクト設計'}に関係する収益モデルやUX設計`;
  }

  if (/(rust|rails|developer|cli|開発|実装|エンジニア)/i.test(text)) {
    return `${profileThemes.at(1) ?? '開発'}に関係する実装ノウハウ`;
  }

  return `${profileThemes[0] ?? '現在の関心'}に関係する実務ヒント`;
}

function pickLeadArticle(articles: Article[]): Article | null {
  if (articles.length === 0) {
    return null;
  }

  return [...articles].sort((left, right) => {
    const score = scoreArticleTitle(right.title) - scoreArticleTitle(left.title);
    if (score !== 0) {
      return score;
    }

    return new Date(right.publishedAt ?? right.createdAt).getTime() -
      new Date(left.publishedAt ?? left.createdAt).getTime();
  })[0];
}

function scoreArticleTitle(title: string): number {
  const normalized = normalizeTitle(title).toLowerCase();
  let score = 0;
  if (/(apple|mac|ram|ai|llm|agent|anthropic|tool|studio|subscription)/i.test(normalized)) score += 3;
  if (normalized.length <= 90) score += 1;
  return score;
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


function inferWhyNow(articles: Article[], userProfile: UserProfile): string {
  const text = articles.map((article) => `${article.title} ${article.summary ?? ''}`).join(' ');
  const themes = inferProfileThemes(userProfile);

  if (/(scout|autopilot|agent|prompt|chatgpt|claude|llm)/i.test(text)) {
    return `${themes[0] ?? '現在の関心'}に近く、日々の情報整理や作業自動化の判断材料になります。`;
  }

  if (/(photoshop|premiere|firefly|adobe|vsco)/i.test(text)) {
    return `${themes.at(1) ?? 'プロダクト設計'}の観点で、制作フローにAIがどう入り込むか把握できます。`;
  }

  if (/(rust|rails|developer|cli|開発|実装|エンジニア)/i.test(text)) {
    return `${themes.at(1) ?? '開発'}の観点で、実装や運用の手触りに直結しやすい話題です。`;
  }

  return `${themes[0] ?? '現在の関心'}との接続が見えやすい話題です。`;
}
