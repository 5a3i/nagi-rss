import { useState } from 'react';

type FeedFormProps = {
  onSubmit: (url: string) => Promise<void>;
  loading: boolean;
};

export function FeedForm({ onSubmit, loading }: FeedFormProps): JSX.Element {
  const [url, setUrl] = useState('');

  return (
    <form
      className="flex flex-col gap-3 rounded-3xl border border-leaf/10 bg-fog/70 p-5 md:flex-row"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!url.trim()) return;
        await onSubmit(url.trim());
        setUrl('');
      }}
    >
      <input
        value={url}
        onChange={(event) => setUrl(event.target.value)}
        placeholder="https://example.com/feed.xml"
        className="flex-1 rounded-2xl border border-leaf/15 bg-white px-4 py-3 text-sm outline-none ring-0 transition focus:border-leaf/40"
      />
      <button
        type="submit"
        disabled={loading}
        className="rounded-2xl bg-clay px-5 py-3 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? '登録中...' : 'フィードを追加'}
      </button>
    </form>
  );
}
