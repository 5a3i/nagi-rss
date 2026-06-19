import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { ClusterDetail } from '@shared/types';
import { ArticleList } from '@renderer/components/ArticleList';
import { ErrorBanner } from '@renderer/components/ErrorBanner';
import { ipcClient } from '@renderer/lib/ipcClient';

export function ClusterDetailPage(): JSX.Element {
  const { clusterId } = useParams();
  const [detail, setDetail] = useState<ClusterDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!clusterId) return;

    void (async () => {
      const result = await ipcClient.clusters.get(clusterId);
      if (result.ok) {
        setDetail(result.data);
      } else {
        setError(result.error.message);
        setErrorDetail(result.error.detail ?? null);
      }
      setLoading(false);
    })();
  }, [clusterId]);

  if (loading) {
    return <p className="text-sm text-ink/55">読み込み中...</p>;
  }

  return (
    <section className="space-y-6">
      <Link to="/" className="text-sm text-leaf underline-offset-4 hover:underline">
        ← 一覧に戻る
      </Link>

      <ErrorBanner message={error} detail={errorDetail} />

      {detail ? (
        <>
          <header className="rounded-[32px] border border-leaf/10 bg-fog/80 p-6">
            <p className="text-xs uppercase tracking-[0.2em] text-leaf/55">Cluster Detail</p>
            <h2 className="mt-3 text-3xl font-semibold">{detail.cluster.title}</h2>
            <p className="mt-4 text-[11px] uppercase tracking-[0.18em] text-ink/40">Why this now</p>
            <p className="mt-4 text-sm leading-7 text-ink/80">{detail.cluster.recommendationReason}</p>
            <p className="mt-4 text-[11px] uppercase tracking-[0.18em] text-ink/40">Grouped because</p>
            <p className="mt-4 text-sm leading-6 text-ink/60">{detail.cluster.summary || '関連理由の説明はありません。'}</p>
          </header>
          <ArticleList articles={detail.articles} onOpen={(url) => void ipcClient.shell.openExternal(url)} />
        </>
      ) : null}
    </section>
  );
}
