import { app } from 'electron';
import Parser from 'rss-parser';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';

const DEFAULT_SETTINGS = {
  ollamaEndpoint: 'http://localhost:11434/api/chat',
  ollamaModel: 'gemma:e4b',
  notificationsEnabled: true,
  maxArticlesPerRun: 20
};

function getDb() {
  const userDataPath = join(homedir(), 'Library/Application Support/nagi-rss');
  mkdirSync(userDataPath, { recursive: true });
  return new DatabaseSync(join(userDataPath, 'nagi-rss.sqlite'));
}

function getSettings(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const settings = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    if (row.key === 'userProfile') continue;
    if (row.key in settings) {
      settings[row.key] = JSON.parse(row.value);
    }
  }
  return settings;
}

function getProfile(db) {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'userProfile'").get();
  return row ? JSON.parse(row.value) : null;
}

function extractJson(raw) {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('JSON body not found');
  }
  return raw.slice(start, end + 1);
}

async function chat(settings, prompt) {
  const response = await fetch(settings.ollamaEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: settings.ollamaModel,
      stream: false,
      think: false,
      messages: [{ role: 'user', content: prompt }]
    })
  });

  if (!response.ok) {
    throw new Error(`${response.status} ${await response.text()}`);
  }

  const payload = await response.json();
  return payload.message?.content?.trim() || '';
}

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

async function main() {
  await app.whenReady();
  const db = getDb();
  const parser = new Parser();
  const settings = getSettings(db);
  const overrideLimit = Number.parseInt(process.argv[2] ?? '', 10);
  const articleLimit =
    Number.isFinite(overrideLimit) && overrideLimit > 0
      ? overrideLimit
      : settings.maxArticlesPerRun;
  const profile = getProfile(db);
  const feeds = db.prepare('SELECT id, title, url FROM feeds').all();

  const insertArticle = db.prepare(`
    INSERT INTO articles (
      id, feed_id, title, url, published_at, summary, content_snippet, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(url) DO UPDATE SET
      title = excluded.title,
      summary = excluded.summary,
      content_snippet = excluded.content_snippet,
      published_at = excluded.published_at,
      updated_at = excluded.updated_at
  `);
  const existingUrl = db.prepare('SELECT id FROM articles WHERE url = ?');

  const createdArticles = [];
  for (const feed of feeds) {
    const parsed = await parser.parseURL(feed.url);
    for (const item of parsed.items ?? []) {
      const url = item.link?.trim();
      if (!url) continue;
      const row = existingUrl.get(url);
      const now = new Date().toISOString();
      const article = {
        id: row?.id ?? randomUUID(),
        feedId: feed.id,
        title: item.title?.trim() || '(no title)',
        url,
        publishedAt: item.isoDate ?? item.pubDate ?? null,
        summary: item.content?.trim() || item.contentSnippet?.trim() || null,
        contentSnippet: item.contentSnippet?.trim() || null,
        createdAt: now,
        updatedAt: now
      };
      insertArticle.run(
        article.id,
        article.feedId,
        article.title,
        article.url,
        article.publishedAt,
        article.summary,
        article.contentSnippet,
        article.createdAt,
        article.updatedAt
      );
      if (!row) createdArticles.push(article);
    }
  }

  const fallbackRecentArticles =
    createdArticles.length === 0
      ? db
          .prepare(`
            SELECT
              id,
              feed_id AS feedId,
              title,
              url,
              published_at AS publishedAt,
              summary,
              content_snippet AS contentSnippet,
              created_at AS createdAt,
              updated_at AS updatedAt
            FROM articles
            ORDER BY COALESCE(published_at, created_at) DESC
            LIMIT ?
          `)
          .all(articleLimit)
      : [];

  const limitedArticles =
    createdArticles.length > 0
      ? createdArticles.slice(0, articleLimit)
      : fallbackRecentArticles;
  const result = {
    feeds: feeds.length,
    createdArticles: createdArticles.length,
    sourceArticles: limitedArticles.length,
    createdClusters: 0,
    clusterTitles: [],
    ollamaError: null
  };

  if (limitedArticles.length > 0 && profile) {
    try {
      const rawClusters = await chat(
        settings,
        CLUSTERING_PROMPT.replace(
          '{{articlesJson}}',
          JSON.stringify(
            limitedArticles.map((article) => ({
              id: article.id,
              title: article.title,
              summary: article.summary,
              contentSnippet: article.contentSnippet
            })),
            null,
            2
          )
        )
      );
      const parsed = JSON.parse(extractJson(rawClusters));
      const validIds = new Set(limitedArticles.map((article) => article.id));
      const clusters = (parsed.clusters || []).filter(
        (cluster) =>
          Array.isArray(cluster.articleIds) &&
          cluster.articleIds.filter((id) => validIds.has(id)).length > 0
      );

      const insertCluster = db.prepare(`
        INSERT INTO clusters (id, title, summary, recommendation_reason, article_ids, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      for (const cluster of clusters) {
        const articleIds = cluster.articleIds.filter((id) => validIds.has(id));
        const clusterArticles = limitedArticles.filter((article) => articleIds.includes(article.id));
        const recommendationReason = (
          await chat(
            settings,
            RECOMMENDATION_PROMPT.replace(
              '{{userProfileJson}}',
              JSON.stringify(profile, null, 2)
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
            )
          )
        ).slice(0, 120);

        insertCluster.run(
          randomUUID(),
          cluster.title?.trim() || '関連トピック',
          cluster.reason?.trim() || '',
          recommendationReason,
          JSON.stringify(articleIds),
          new Date().toISOString()
        );
        result.createdClusters += 1;
        result.clusterTitles.push(cluster.title?.trim() || '関連トピック');
      }
    } catch (error) {
      result.ollamaError = String(error);
    }
  }

  console.log(JSON.stringify(result, null, 2));
  app.quit();
}

main().catch((error) => {
  console.error(error);
  app.quit();
  process.exit(1);
});
