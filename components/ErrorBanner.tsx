type ErrorBannerProps = {
  message: string;
  onDismiss?: () => void;
};

export function ErrorBanner({ message, onDismiss }: ErrorBannerProps) {
  return (
    <div
      role="alert"
      aria-live="assertive"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-danger"
    >
      <p className="min-w-0 flex-1 break-words leading-relaxed">{message}</p>
      {onDismiss ? <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 rounded px-2 py-1 text-danger underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
        aria-label="Dismiss error"
      >
        Dismiss
      </button> : null}
    </div>
  );
}
