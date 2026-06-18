import { useEffect, useState } from 'react';
import type { UserProfile } from '@shared/types';
import { ErrorBanner } from '@renderer/components/ErrorBanner';
import { ipcClient } from '@renderer/lib/ipcClient';

export function ProfilePage(): JSX.Element {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      const result = await ipcClient.profile.get();
      if (result.ok) {
        setText(JSON.stringify(result.data, null, 2));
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
        <p className="text-sm uppercase tracking-[0.2em] text-leaf/60">Profile</p>
        <h2 className="text-3xl font-semibold">ユーザープロファイル編集</h2>
        <p className="text-sm text-ink/65">JSONで直接編集します。推薦理由生成はこの内容を参照します。</p>
      </header>

      {status ? (
        <div className="rounded-2xl border border-leaf/15 bg-leaf/5 px-4 py-3 text-sm text-leaf">{status}</div>
      ) : null}
      <ErrorBanner message={error} detail={detail} />

      {loading ? (
        <p className="text-sm text-ink/55">読み込み中...</p>
      ) : (
        <>
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="min-h-[420px] w-full rounded-[28px] border border-leaf/10 bg-[#fbfaf7] p-5 font-mono text-sm leading-6 outline-none focus:border-leaf/30"
          />
          <button
            onClick={async () => {
              try {
                const parsed = JSON.parse(text) as UserProfile;
                const result = await ipcClient.profile.save(parsed);
                if (!result.ok) {
                  setError(result.error.message);
                  setDetail(result.error.detail ?? null);
                  setStatus(null);
                  return;
                }
                setError(null);
                setDetail(null);
                setStatus('プロフィールを保存しました。');
              } catch (jsonError) {
                setError('JSONの形式が不正です。');
                setDetail(String(jsonError));
                setStatus(null);
              }
            }}
            className="rounded-2xl bg-leaf px-5 py-3 text-sm font-medium text-white transition hover:opacity-90"
          >
            保存
          </button>
        </>
      )}
    </section>
  );
}
