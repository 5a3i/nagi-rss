import { useEffect, useState } from 'react';
import type { Article } from '@shared/types';
import { ArticleList } from '@renderer/components/ArticleList';
import { ErrorBanner } from '@renderer/components/ErrorBanner';
import { ipcClient } from '@renderer/lib/ipcClient';

export function ArticlesPage(): JSX.Element {
  const [articles, setArticles] = useState<Article[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const loadArticles = async (): Promise<void> => {
    setLoading(true);
    const result = await ipcClient.articles.list();
    if (result.ok) {
      setArticles(result.data);
      setError(null);
      setDetail(null);
    } else {
      setError(result.error.message);
      setDetail(result.error.detail ?? null);
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadArticles();
  }, []);

  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2">
          <p className="text-sm uppercase tracking-[0.2em] text-leaf/60">Articles</p>
          <h2 className="text-3xl font-semibold">新着記事一覧</h2>
          <p className="text-sm text-ink/65">手動更新でRSS取得からクラスタ生成までまとめて実行します。</p>
        </div>
        <button
          onClick={async () => {
            setRefreshing(true);
            const result = await ipcClient.articles.refresh();
            if (result.ok) {
              setStatus(
                `${result.data.fetchedFeedsCount}件のフィードを取得し、新規記事${result.data.newArticlesCount}件、クラスタ${result.data.clustersCreated}件を作成しました。`
              );
              setError(null);
              setDetail(null);
              await loadArticles();
            } else {
              setError(result.error.message);
              setDetail(result.error.detail ?? null);
              setStatus(null);
            }
            setRefreshing(false);
          }}
          disabled={refreshing}
          className="rounded-2xl bg-leaf px-5 py-3 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {refreshing ? '更新中...' : '手動更新'}
        </button>
      </header>

      {status ? (
        <div className="rounded-2xl border border-leaf/15 bg-leaf/5 px-4 py-3 text-sm text-leaf">{status}</div>
      ) : null}
      <ErrorBanner message={error} detail={detail} />

      {loading ? (
        <p className="text-sm text-ink/55">読み込み中...</p>
      ) : articles.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-leaf/20 bg-fog/60 p-8 text-sm text-ink/60">
          記事はまだありません。まずフィードを登録し、手動更新を実行してください。
        </div>
      ) : (
        <ArticleList articles={articles} onOpen={(url) => void ipcClient.shell.openExternal(url)} />
      )}
    </section>
  );
}
