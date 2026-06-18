import { useEffect, useState } from 'react';
import type { Cluster } from '@shared/types';
import { ClusterCard } from '@renderer/components/ClusterCard';
import { ErrorBanner } from '@renderer/components/ErrorBanner';
import { ipcClient } from '@renderer/lib/ipcClient';

export function ClustersPage(): JSX.Element {
  const [clusters, setClusters] = useState<Cluster[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      const result = await ipcClient.clusters.list();
      if (result.ok) {
        setClusters(result.data);
      } else {
        setError(result.error.message);
        setDetail(result.error.detail ?? null);
      }
      setLoading(false);
    })();
  }, []);

  return (
    <section className="space-y-6">
      <header className="space-y-2">
        <p className="text-sm uppercase tracking-[0.2em] text-leaf/60">Clusters</p>
        <h2 className="text-3xl font-semibold">おすすめクラスタ一覧</h2>
        <p className="text-sm text-ink/65">関連トピックごとにまとめ、なぜ今読む価値があるかを短く添えます。</p>
      </header>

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
