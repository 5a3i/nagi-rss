type ErrorBannerProps = {
  message?: string | null;
  detail?: string | null;
};

export function ErrorBanner({ message, detail }: ErrorBannerProps): JSX.Element | null {
  if (!message) return null;

  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
      <p className="font-medium">{message}</p>
      {detail ? <p className="mt-1 whitespace-pre-wrap text-red-700">{detail}</p> : null}
    </div>
  );
}
