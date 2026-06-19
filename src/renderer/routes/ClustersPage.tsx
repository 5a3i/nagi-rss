import { useEffect, useState } from 'react';
import type { Cluster } from '@shared/types';
import { ClusterCard } from '@renderer/components/ClusterCard';
import { ErrorBanner } from '@renderer/components/ErrorBanner';
import { ipcClient } from '@renderer/lib/ipcClient';

export function ClustersPage(): JSX.Element {
  const [clusters, setClusters] = useState<Cluster[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);

  const loadClusters = async (): Promise<void> => {
    const result = await ipcClient.clusters.list();
    if (result.ok) {
      setClusters(result.data);
      setError(null);
      setDetail(null);
    } else {
      setError(result.error.message);
      setDetail(result.error.detail ?? null);
    }
  };

  useEffect(() => {
    void (async () => {
      await loadClusters();
      setLoading(false);
    })();
  }, []);

  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2">
          <p className="text-sm uppercase tracking-[0.2em] text-leaf/60">Clusters</p>
          <h2 className="text-3xl font-semibold">おすすめクラスタ一覧</h2>
          <p className="text-sm text-ink/65">関連トピックごとにまとめ、なぜ今読む価値があるかを短く添えます。</p>
        </div>
        <button
          onClick={async () => {
            setRegenerating(true);
            const result = await ipcClient.clusters.regenerate();
            if (result.ok) {
              setStatus(
                `保存済み最新記事 ${result.data.sourceArticlesCount} 件から、おすすめ ${result.data.clustersCreated} 件を再生成しました。`
              );
              setError(null);
              setDetail(null);
              await loadClusters();
            } else {
              setError(result.error.message);
              setDetail(result.error.detail ?? null);
              setStatus(null);
            }
            setRegenerating(false);
          }}
          disabled={regenerating}
          className="rounded-2xl bg-leaf px-5 py-3 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {regenerating ? '再生成中...' : 'おすすめを再生成'}
        </button>
      </header>

      {status ? (
        <div className="rounded-2xl border border-leaf/15 bg-leaf/5 px-4 py-3 text-sm text-leaf">{status}</div>
      ) : null}
      <ErrorBanner message={error} detail={detail} />

      {loading ? (
        <p className="text-sm text-ink/55">読み込み中...</p>
      ) : clusters.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-leaf/20 bg-fog/60 p-8 text-sm text-ink/60">
          まだおすすめはありません。記事更新後にクラスタが生成されます。
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {clusters.map((cluster) => (
            <ClusterCard key={cluster.id} cluster={cluster} />
          ))}
        </div>
      )}
    </section>
  );
}
