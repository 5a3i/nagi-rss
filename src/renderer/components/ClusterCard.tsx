import { Link } from 'react-router-dom';
import type { Cluster } from '@shared/types';

type ClusterCardProps = {
  cluster: Cluster;
};

export function ClusterCard({ cluster }: ClusterCardProps): JSX.Element {
  return (
    <Link
      to={`/clusters/${cluster.id}`}
      className="block rounded-[28px] border border-leaf/10 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-leaf/25"
    >
      <div className="flex items-center justify-between gap-4">
        <span className="rounded-full bg-clay/10 px-3 py-1 text-xs text-clay">
          {cluster.articleIds.length}件の記事
        </span>
        <span className="text-xs text-ink/45">{formatDate(cluster.createdAt)}</span>
      </div>
      <h3 className="mt-4 text-xl font-semibold">{cluster.title}</h3>
      <p className="mt-3 text-[11px] uppercase tracking-[0.18em] text-ink/40">Why this now</p>
      <p className="mt-3 text-sm leading-6 text-ink/75">{cluster.recommendationReason}</p>
      <p className="mt-4 text-[11px] uppercase tracking-[0.18em] text-ink/40">Grouped because</p>
      <p className="mt-3 text-xs leading-5 text-ink/55">{cluster.summary || '関連理由の説明はありません。'}</p>
    </Link>
  );
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('ja-JP', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(value));
}
