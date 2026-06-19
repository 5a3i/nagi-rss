import log from 'electron-log/main';
import type { Article } from '@shared/types';
import { getDb } from '@main/db';
import { OllamaService } from './ollamaService';

type StoredEmbedding = {
  articleId: string;
  vector: number[];
  sourceText: string;
};

export class EmbeddingService {
  constructor(private readonly ollamaService = new OllamaService()) {}

  async ensureEmbeddings(articles: Article[]): Promise<Map<string, number[]>> {
    if (articles.length === 0) {
      return new Map();
    }

    const db = getDb();
    const placeholders = articles.map(() => '?').join(', ');
    const rows = db
      .prepare(`
        SELECT article_id, vector, source_text
        FROM article_embeddings
        WHERE article_id IN (${placeholders})
      `)
      .all(...articles.map((article) => article.id)) as Array<{
      article_id: string;
      vector: string;
      source_text: string;
    }>;

    const storedById = new Map(
      rows.map((row) => [
        row.article_id,
        {
          articleId: row.article_id,
          vector: JSON.parse(row.vector) as number[],
          sourceText: row.source_text
        } satisfies StoredEmbedding
      ])
    );

    const staleArticles = articles.filter((article) => {
      const current = storedById.get(article.id);
      return !current || current.sourceText !== this.buildSourceText(article);
    });

    if (staleArticles.length > 0) {
      const sourceTexts = staleArticles.map((article) => this.buildSourceText(article));
      let vectors: number[][];
      try {
        vectors = await this.ollamaService.embed(sourceTexts);
      } catch (error) {
        log.warn('Falling back to local hashed embeddings', error);
        vectors = sourceTexts.map((text) => createLocalEmbedding(text));
      }
      const now = new Date().toISOString();
      const upsert = db.prepare(`
        INSERT INTO article_embeddings (article_id, vector, source_text, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(article_id) DO UPDATE SET
          vector = excluded.vector,
          source_text = excluded.source_text,
          updated_at = excluded.updated_at
      `);

      db.exec('BEGIN');
      try {
        staleArticles.forEach((article, index) => {
          const sourceText = this.buildSourceText(article);
          const vector = vectors[index];
          if (!vector) {
            throw new Error(`埋め込みベクトルの件数が不足しています: ${article.id}`);
          }

          upsert.run(article.id, JSON.stringify(vector), sourceText, now, now);
          storedById.set(article.id, {
            articleId: article.id,
            vector,
            sourceText
          });
        });
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }

    return new Map(
      articles
        .map((article) => {
          const stored = storedById.get(article.id);
          return stored ? [article.id, stored.vector] : null;
        })
        .filter((entry): entry is [string, number[]] => Boolean(entry))
    );
  }

  private buildSourceText(article: Article): string {
    const body = article.fullContent
      ?? article.summary
      ?? article.contentSnippet
      ?? '';
    return [article.title, truncate(body, 400)]
      .filter(Boolean)
      .join('\n')
      .trim();
  }
}

function truncate(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength)}…`;
}

function createLocalEmbedding(text: string, dimension = 256): number[] {
  const vector = new Array<number>(dimension).fill(0);
  const tokens = extractTokens(text);

  for (const token of tokens) {
    const tokenWeight = token.length >= 6 ? 1.4 : 1;
    const tokenIndex = positiveHash(token) % dimension;
    vector[tokenIndex] += tokenWeight;

    for (const gram of charNgrams(token, 3)) {
      vector[positiveHash(gram) % dimension] += 0.35;
    }
  }

  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (norm === 0) {
    return vector;
  }

  return vector.map((value) => value / norm);
}

function extractTokens(text: string): string[] {
  return text
    .toLowerCase()
    .match(/[a-z0-9.+-]{2,}|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]{2,}/gu) ?? [];
}

function charNgrams(token: string, size: number): string[] {
  if (token.length <= size) {
    return [token];
  }

  const grams: string[] = [];
  for (let index = 0; index <= token.length - size; index += 1) {
    grams.push(token.slice(index, index + size));
  }
  return grams;
}

function positiveHash(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}
