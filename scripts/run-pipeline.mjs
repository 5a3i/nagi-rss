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
  ollamaEmbeddingModel: 'nomic-embed-text',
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

function buildEmbedEndpoint(chatEndpoint) {
  try {
    const endpoint = new URL(chatEndpoint);
    endpoint.pathname = endpoint.pathname.endsWith('/api/chat')
      ? endpoint.pathname.replace(/\/api\/chat$/, '/api/embed')
      : '/api/embed';
    return endpoint.toString();
  } catch {
    return chatEndpoint.replace(/\/api\/chat$/, '/api/embed');
  }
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

async function embed(settings, texts) {
  const response = await fetch(buildEmbedEndpoint(settings.ollamaEndpoint), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: settings.ollamaEmbeddingModel,
      input: texts,
      truncate: true
    })
  });

  if (!response.ok) {
    throw new Error(`${response.status} ${await response.text()}`);
  }

  const payload = await response.json();
  if (Array.isArray(payload.embeddings)) return payload.embeddings;
  if (Array.isArray(payload.embedding)) return [payload.embedding];
  throw new Error('Embedding response is empty');
}

const RECOMMENDATION_PROMPT = `
あなたはユーザー専属の情報推薦アシスタントです。
以下のユーザープロファイルと記事クラスタをもとに、このクラスタをユーザーにおすすめする理由を書いてください。
制約:
- 120文字以内
- 日本語
- 単なる要約ではなく、ユーザーにとっての意味を書く
- 煽らない
- 仕事や現在の関心にどう関係するかを明確にする
- Markdown禁止
- 箇条書き禁止
- 強調記号禁止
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
      const sourceTexts = limitedArticles.map((article) => buildSourceText(article));
      let vectors;
      try {
        vectors = await embed(settings, sourceTexts);
      } catch {
        vectors = sourceTexts.map((text) => createLocalEmbedding(text));
      }

      const clusters = mergeClusters(
        limitedArticles.map((article, index) =>
          buildClusterFromSeed(index, limitedArticles, vectors).map((item) => limitedArticles[item])
        )
      ).map((clusterArticles) => ({
        title: buildClusterTitle(clusterArticles),
        reason: buildClusterReason(clusterArticles, vectors, limitedArticles),
        articleIds: clusterArticles.map((article) => article.id)
      }));

      const insertCluster = db.prepare(`
        INSERT INTO clusters (id, title, summary, recommendation_reason, article_ids, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);

      for (const cluster of clusters) {
        const clusterArticles = limitedArticles.filter((article) =>
          cluster.articleIds.includes(article.id)
        );
        const recommendationReason = sanitizeRecommendation(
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
                  articles: clusterArticles.slice(0, 3).map((article) => ({
                    id: article.id,
                    title: article.title,
                    summary: truncate(article.summary ?? article.contentSnippet ?? '', 140)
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
          JSON.stringify(cluster.articleIds),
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

function buildSourceText(article) {
  return [article.feedTitle ?? '', article.title, truncate(article.summary ?? article.contentSnippet ?? '', 180)]
    .filter(Boolean)
    .join('\n')
    .trim();
}

function buildClusterFromSeed(seedIndex, articles, vectors) {
  const neighbors = articles
    .map((article, index) => ({ index, article, score: cosineSimilarity(vectors[seedIndex], vectors[index]) }))
    .filter((entry) => entry.index !== seedIndex && entry.score >= 0.56)
    .sort((left, right) => right.score - left.score)
    .slice(0, 2)
    .map((entry) => entry.index);
  return [seedIndex, ...neighbors];
}

function mergeClusters(clusterArticles) {
  const merged = [];
  for (const cluster of clusterArticles) {
    const ids = new Set(cluster.map((article) => article.id));
    const overlaps = merged.filter((existing) => cluster.some((article) => existing.has(article.id)));
    if (overlaps.length === 0) {
      merged.push(ids);
      continue;
    }
    for (const existing of overlaps) {
      for (const id of existing) ids.add(id);
      merged.splice(merged.indexOf(existing), 1);
    }
    merged.push(ids);
  }

  return merged.map((clusterIds) =>
    Array.from(clusterIds).map((id) => clusterArticles.flat().find((article) => article.id === id))
  ).map((articles) => articles.filter(Boolean));
}

function buildClusterTitle(articles) {
  if (articles.length === 1) return articles[0].title;
  const keyword = mostCommonKeyword(articles);
  if (keyword) return `${keyword} 関連`;
  return `${articles[0].title} ほか${articles.length - 1}件`;
}

function buildClusterReason(articles, vectors, allArticles) {
  if (articles.length <= 1) {
    return '近い記事候補が少なかったため、単独トピックとして扱いました。';
  }
  const firstIndex = allArticles.findIndex((article) => article.id === articles[0].id);
  const scores = articles
    .slice(1)
    .map((article) => allArticles.findIndex((candidate) => candidate.id === article.id))
    .filter((index) => index >= 0)
    .map((index) => cosineSimilarity(vectors[firstIndex], vectors[index]));
  const average = scores.length > 0 ? scores.reduce((sum, value) => sum + value, 0) / scores.length : 0;
  const keyword = mostCommonKeyword(articles);
  return keyword
    ? `「${keyword}」を軸に、埋め込み類似度 ${average.toFixed(2)} 前後の近い記事をまとめました。`
    : `埋め込み類似度 ${average.toFixed(2)} 前後の近い記事をまとめました。`;
}

function cosineSimilarity(left, right) {
  if (!left || !right || left.length !== right.length) return -1;
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < left.length; index += 1) {
    dot += left[index] * right[index];
    leftNorm += left[index] * left[index];
    rightNorm += right[index] * right[index];
  }
  if (leftNorm === 0 || rightNorm === 0) return -1;
  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

function mostCommonKeyword(articles) {
  const counts = new Map();
  for (const article of articles) {
    const seen = new Set();
    for (const token of extractTokens(article.title)) {
      if (seen.has(token)) continue;
      counts.set(token, (counts.get(token) ?? 0) + 1);
      seen.add(token);
    }
  }
  const best = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0];
  return best && best[1] >= 2 ? best[0] : null;
}

function createLocalEmbedding(text, dimension = 256) {
  const vector = new Array(dimension).fill(0);
  const tokens = extractTokens(text);
  for (const token of tokens) {
    const tokenWeight = token.length >= 6 ? 1.4 : 1;
    vector[positiveHash(token) % dimension] += tokenWeight;
    for (const gram of charNgrams(token, 3)) {
      vector[positiveHash(gram) % dimension] += 0.35;
    }
  }
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return norm === 0 ? vector : vector.map((value) => value / norm);
}

function extractTokens(text) {
  return (text.toLowerCase().match(/[a-z0-9.+-]{2,}|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]{2,}/gu) ?? [])
    .filter((token) => !(/^[a-z0-9.+-]+$/i.test(token) && token.length < 3))
    .filter((token) => !looksLikeSlugFragment(token))
    .filter((token) => !new Set(['the', 'to', 'app', 'pro', 'max', 'got', 'let', 'you', 'your', 'new', 'and', 'for', 'with', 'from', 'that', 'this', 'いる', 'こと', 'ため', '記事', 'まとめ', '関連']).has(token));
}

function charNgrams(token, size) {
  if (token.length <= size) return [token];
  const grams = [];
  for (let index = 0; index <= token.length - size; index += 1) {
    grams.push(token.slice(index, index + size));
  }
  return grams;
}

function positiveHash(value) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}

function truncate(value, maxLength) {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength)}…`;
}

function sanitizeRecommendation(value) {
  return value
    .replace(/[*_`#>-]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^おすすめ理由[:：]\s*/i, '')
    .trim();
}

function looksLikeSlugFragment(token) {
  if (/^[a-z0-9]+(?:-[a-z0-9]+){2,}$/i.test(token)) return true;
  if (/^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(token) && token.length >= 10) return true;
  return false;
}
