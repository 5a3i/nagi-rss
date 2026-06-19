import log from 'electron-log/main';
import { getDb } from '@main/db';

const FETCH_TIMEOUT_MS = 8000;
const MAX_CONTENT_LENGTH = 2000;

export class ContentFetchService {
  async enrichArticles(articleIds: string[]): Promise<void> {
    const db = getDb();
    const rows = db
      .prepare(`SELECT id, url FROM articles WHERE id IN (${articleIds.map(() => '?').join(',')}) AND full_content IS NULL`)
      .all(...articleIds) as Array<{ id: string; url: string }>;

    for (const row of rows) {
      try {
        const content = await fetchTextContent(row.url);
        if (content) {
          db.prepare('UPDATE articles SET full_content = ? WHERE id = ?').run(content, row.id);
        }
      } catch (error) {
        log.warn(`Failed to fetch content for ${row.url}:`, error);
      }
    }
  }
}

async function fetchTextContent(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; nagi-rss/1.0)' }
    });

    if (!res.ok) return null;

    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('html')) return null;

    const html = await res.text();
    return extractText(html);
  } finally {
    clearTimeout(timer);
  }
}

function extractText(html: string): string | null {
  // Remove script, style, and other non-content tags
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<header[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#\d+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (stripped.length < 50) return null;

  return stripped.slice(0, MAX_CONTENT_LENGTH);
}
