import { NavLink } from 'react-router-dom';
import type { PropsWithChildren } from 'react';

const links = [
  { to: '/', label: 'おすすめ' },
  { to: '/articles', label: '新着記事' },
  { to: '/feeds', label: 'フィード' },
  { to: '/profile', label: 'プロフィール' },
  { to: '/settings', label: '設定' }
];

export function Layout({ children }: PropsWithChildren): JSX.Element {
  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(196,110,73,0.18),_transparent_32%),linear-gradient(180deg,#f8f4ed_0%,#f1ecdf_100%)] text-ink">
      <div className="mx-auto flex min-h-screen max-w-7xl gap-6 px-5 py-6">
        <aside className="flex w-72 shrink-0 flex-col rounded-[28px] border border-white/50 bg-white/65 p-6 shadow-soft backdrop-blur">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-leaf/70">nagi RSS</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight">自分向けのニュース通知</h1>
            <p className="mt-3 text-sm leading-6 text-ink/70">
              RSSを収集し、関連トピックごとに整理して、今の関心に引き寄せて知らせます。
            </p>
          </div>
          <nav className="mt-10 space-y-2">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `block rounded-2xl px-4 py-3 text-sm transition ${
                    isActive
                      ? 'bg-leaf text-white shadow-lg'
                      : 'bg-transparent text-ink/80 hover:bg-leaf/10'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
        </aside>
        <main className="flex-1 rounded-[32px] border border-white/50 bg-white/80 p-7 shadow-soft backdrop-blur">
          {children}
        </main>
      </div>
    </div>
  );
}
