import { useEffect, useState } from 'react';
import type { Feed } from '@shared/types';
import { FeedForm } from '@renderer/components/FeedForm';
import { ErrorBanner } from '@renderer/components/ErrorBanner';
import { ipcClient } from '@renderer/lib/ipcClient';

export function FeedsPage(): JSX.Element {
  const [feeds, setFeeds] = useState<Feed[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadFeeds = async (): Promise<void> => {
    setLoading(true);
    const result = await ipcClient.feeds.list();
    if (result.ok) {
      setFeeds(result.data);
      setError(null);
      setDetail(null);
    } else {
      setError(result.error.message);
      setDetail(result.error.detail ?? null);
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadFeeds();
  }, []);

  return (
    <section className="space-y-6">
      <header className="space-y-2">
        <p className="text-sm uppercase tracking-[0.2em] text-leaf/60">Feeds</p>
        <h2 className="text-3xl font-semibold">RSSフィード管理</h2>
        <p className="text-sm text-ink/65">登録時にタイトル取得を試み、失敗内容はここに表示します。</p>
      </header>

      <ErrorBanner message={error} detail={detail} />

      <FeedForm
        loading={saving}
        onSubmit={async (url) => {
          setSaving(true);
          const result = await ipcClient.feeds.add(url);
          if (!result.ok) {
            setError(result.error.message);
            setDetail(result.error.detail ?? null);
          } else {
            setError(null);
            setDetail(null);
            await loadFeeds();
          }
          setSaving(false);
        }}
      />

      <div className="space-y-3">
        {loading ? (
          <p className="text-sm text-ink/55">読み込み中...</p>
        ) : feeds.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-leaf/20 bg-fog/60 p-8 text-sm text-ink/60">
            まだフィードが登録されていません。
          </div>
        ) : (
          feeds.map((feed) => (
            <div
              key={feed.id}
              className="flex flex-col gap-4 rounded-3xl border border-leaf/10 bg-white p-5 md:flex-row md:items-center md:justify-between"
            >
              <div>
                <h3 className="text-lg font-semibold">{feed.title}</h3>
                <p className="mt-1 break-all text-sm text-ink/55">{feed.url}</p>
              </div>
              <button
                onClick={async () => {
                  const result = await ipcClient.feeds.remove(feed.id);
                  if (!result.ok) {
                    setError(result.error.message);
                    setDetail(result.error.detail ?? null);
                    return;
                  }
                  await loadFeeds();
                }}
                className="rounded-2xl border border-red-200 px-4 py-2 text-sm text-red-700 transition hover:bg-red-50"
              >
                削除
              </button>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
