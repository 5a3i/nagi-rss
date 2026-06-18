import type { Article, ClusteringModelResponse } from '@shared/types';
import { OllamaService } from './ollamaService';

const CLUSTERING_PROMPT = `
あなたはRSS記事を整理するアシスタントです。
以下の記事一覧を、意味的に関連する記事クラスタにまとめてください。
制約:
- 必ずJSONのみを返してください
- Markdownは禁止
- articleIdsには入力されたidのみを使ってください
- 関連性が弱い記事は1件だけのクラスタにして構いません
- 最大5クラスタにまとめてください
出力形式:
{
  "clusters": [
    {
      "title": "クラスタタイトル",
      "reason": "なぜ関連記事と判断したか",
      "articleIds": ["article-id"]
    }
  ]
}
記事一覧:
{{articlesJson}}
`.trim();

export type ResolvedCluster = {
  title: string;
  reason: string;
  articleIds: string[];
};

export class ClusteringService {
  constructor(private readonly ollamaService = new OllamaService()) {}

  async clusterArticles(articles: Article[]): Promise<ResolvedCluster[]> {
    if (articles.length === 0) {
      return [];
    }

    const prompt = CLUSTERING_PROMPT.replace(
      '{{articlesJson}}',
      JSON.stringify(
        articles.map((article) => ({
          id: article.id,
          title: article.title,
          summary: article.summary,
          contentSnippet: article.contentSnippet
        })),
        null,
        2
      )
    );

    const response: ClusteringModelResponse = await this.ollamaService.clustering(prompt);
    const validIds = new Set(articles.map((article) => article.id));

    return (response.clusters || [])
      .map((cluster) => ({
        title: cluster.title?.trim() || '関連トピック',
        reason: cluster.reason?.trim() || '',
        articleIds: (cluster.articleIds || []).filter((id) => validIds.has(id))
      }))
      .filter((cluster) => cluster.articleIds.length > 0);
  }
}
