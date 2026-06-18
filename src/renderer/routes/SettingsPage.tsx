import { useEffect, useState } from 'react';
import type { AppSettings } from '@shared/types';
import { ErrorBanner } from '@renderer/components/ErrorBanner';
import { ipcClient } from '@renderer/lib/ipcClient';

export function SettingsPage(): JSX.Element {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      const result = await ipcClient.settings.get();
      if (result.ok) {
        setSettings(result.data);
      } else {
        setError(result.error.message);
        setDetail(result.error.detail ?? null);
      }
      setLoading(false);
    })();
  }, []);

  if (loading) {
    return <p className="text-sm text-ink/55">読み込み中...</p>;
  }

  if (!settings) {
    return <ErrorBanner message={error} detail={detail} />;
  }

  return (
    <section className="space-y-6">
      <header className="space-y-2">
        <p className="text-sm uppercase tracking-[0.2em] text-leaf/60">Settings</p>
        <h2 className="text-3xl font-semibold">設定</h2>
        <p className="text-sm text-ink/65">Ollama接続先、生成モデル、埋め込みモデル、通知、1回あたりの記事数を設定します。</p>
      </header>

      {status ? (
        <div className="rounded-2xl border border-leaf/15 bg-leaf/5 px-4 py-3 text-sm text-leaf">{status}</div>
      ) : null}
      <ErrorBanner message={error} detail={detail} />

      <div className="grid gap-5 md:grid-cols-2">
        <label className="space-y-2">
          <span className="text-sm font-medium">Ollama endpoint</span>
          <input
            value={settings.ollamaEndpoint}
            onChange={(event) => setSettings({ ...settings, ollamaEndpoint: event.target.value })}
            className="w-full rounded-2xl border border-leaf/10 bg-white px-4 py-3 text-sm outline-none focus:border-leaf/30"
          />
        </label>
        <label className="space-y-2">
          <span className="text-sm font-medium">Ollama model</span>
          <input
            value={settings.ollamaModel}
            onChange={(event) => setSettings({ ...settings, ollamaModel: event.target.value })}
            className="w-full rounded-2xl border border-leaf/10 bg-white px-4 py-3 text-sm outline-none focus:border-leaf/30"
          />
        </label>
        <label className="space-y-2">
          <span className="text-sm font-medium">Embedding model</span>
          <input
            value={settings.ollamaEmbeddingModel}
            onChange={(event) =>
              setSettings({ ...settings, ollamaEmbeddingModel: event.target.value })
            }
            className="w-full rounded-2xl border border-leaf/10 bg-white px-4 py-3 text-sm outline-none focus:border-leaf/30"
          />
        </label>
        <label className="space-y-2">
          <span className="text-sm font-medium">最大記事数</span>
          <input
            type="number"
            min={1}
            max={100}
            value={settings.maxArticlesPerRun}
            onChange={(event) =>
              setSettings({ ...settings, maxArticlesPerRun: Number(event.target.value) || 1 })
            }
            className="w-full rounded-2xl border border-leaf/10 bg-white px-4 py-3 text-sm outline-none focus:border-leaf/30"
          />
        </label>
        <label className="flex items-center gap-3 rounded-3xl border border-leaf/10 bg-fog/70 px-5 py-4">
          <input
            type="checkbox"
            checked={settings.notificationsEnabled}
            onChange={(event) =>
              setSettings({ ...settings, notificationsEnabled: event.target.checked })
            }
            className="h-4 w-4 accent-leaf"
          />
          <span className="text-sm font-medium">通知を有効にする</span>
        </label>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          onClick={async () => {
            const result = await ipcClient.settings.save(settings);
            if (!result.ok) {
              setError(result.error.message);
              setDetail(result.error.detail ?? null);
              setStatus(null);
              return;
            }
            setError(null);
            setDetail(null);
            setStatus('設定を保存しました。');
          }}
          className="rounded-2xl bg-leaf px-5 py-3 text-sm font-medium text-white transition hover:opacity-90"
        >
          保存
        </button>
        <button
          onClick={async () => {
            const result = await ipcClient.settings.testConnection();
            if (!result.ok) {
              setError(result.error.message);
              setDetail(result.error.detail ?? null);
              setStatus(null);
              return;
            }
            setError(null);
            setDetail(null);
            setStatus(result.data.message);
          }}
          className="rounded-2xl border border-leaf/15 px-5 py-3 text-sm font-medium text-leaf transition hover:bg-leaf/5"
        >
          接続確認
        </button>
      </div>
    </section>
  );
}
