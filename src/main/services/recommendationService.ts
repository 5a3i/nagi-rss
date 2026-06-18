import type { Article, UserProfile } from '@shared/types';
import { OllamaService } from './ollamaService';
import type { ResolvedCluster } from './clusteringService';

const RECOMMENDATION_PROMPT = `
あなたはユーザー専属の情報推薦アシスタントです。
以下のユーザープロファイルと記事クラスタをもとに、このクラスタをユーザーにおすすめする理由を書いてください。
制約:
- 120文字以内
- 日本語
- 単なる要約ではなく、ユーザーにとっての意味を書く
- 煽らない
- 仕事や現在の関心にどう関係するかを明確にする
ユーザープロファイル:
{{userProfileJson}}
記事クラスタ:
{{clusterJson}}
`.trim();

export class RecommendationService {
  constructor(private readonly ollamaService = new OllamaService()) {}

  async buildRecommendation(
    cluster: ResolvedCluster,
    articles: Article[],
    userProfile: UserProfile
  ): Promise<string> {
    const clusterArticles = articles.filter((article) => cluster.articleIds.includes(article.id));
    const prompt = RECOMMENDATION_PROMPT.replace(
      '{{userProfileJson}}',
      JSON.stringify(userProfile, null, 2)
    ).replace(
      '{{clusterJson}}',
      JSON.stringify(
        {
          title: cluster.title,
          reason: cluster.reason,
          articles: clusterArticles.map((article) => ({
            id: article.id,
            title: article.title,
            summary: article.summary
          }))
        },
        null,
        2
      )
    );

    return (await this.ollamaService.chat(prompt)).trim().slice(0, 120);
  }
}
