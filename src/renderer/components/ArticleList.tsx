import type { Article } from '@shared/types';

type ArticleListProps = {
  articles: Article[];
  onOpen: (url: string) => void;
};

export function ArticleList({ articles, onOpen }: ArticleListProps): JSX.Element {
  return (
    <div className="space-y-4">
      {articles.map((article) => (
        <article
          key={article.id}
          className="rounded-3xl border border-leaf/10 bg-white p-5 shadow-sm transition hover:border-leaf/20"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink/50">
            <span className="rounded-full bg-leaf/10 px-2.5 py-1 text-leaf">{article.feedTitle}</span>
            <span>{formatDate(article.publishedAt ?? article.createdAt)}</span>
          </div>
          <h3 className="mt-3 text-lg font-semibold leading-7">{article.title}</h3>
          <p className="mt-3 line-clamp-3 text-sm leading-6 text-ink/72">
            {article.summary || article.contentSnippet || '要約はありません。'}
          </p>
          <button
            onClick={() => onOpen(article.url)}
            className="mt-4 text-sm font-medium text-leaf underline-offset-4 hover:underline"
          >
            記事を開く
          </button>
        </article>
      ))}
    </div>
  );
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('ja-JP', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(value));
}
