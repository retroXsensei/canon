import { Link } from 'react-router';

/** Loading placeholder: blocks the size of real content so nothing jumps (no spinner for content). */
export function PageSkeleton({ label = 'Loading' }) {
  return (
    <div className="wrap py-12" role="status" aria-busy="true" aria-label={label}>
      <div className="h-9 w-2/3 max-w-md animate-pulse rounded bg-raised" />
      <div className="mt-4 h-4 w-1/2 max-w-sm animate-pulse rounded bg-raised" />
      <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="aspect-[2/3] animate-pulse rounded-[10px] bg-raised" />
        ))}
      </div>
    </div>
  );
}

export function RowsSkeleton({ rows = 5, label = 'Loading' }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="space-y-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-[10px] bg-surface" />
      ))}
    </div>
  );
}

/** @param {{ error: { status?: number, message: string }, onRetry?: () => void }} props */
export function ErrorState({ error, onRetry }) {
  return (
    <div role="alert" className="card px-5 py-6">
      <p className="font-medium">{error.status === 404 ? 'Not found' : 'Couldn’t load this'}</p>
      <p className="mt-1 text-sm text-ink-2">{error.message}</p>
      {onRetry && error.status !== 404 && (
        <button type="button" className="btn btn-ghost mt-4" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, children }) {
  return (
    <div className="rounded-[10px] border border-dashed border-line-strong px-5 py-8 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1 text-sm text-ink-2">{children}</div>}
    </div>
  );
}

/** Inline prompt for features that need a session; returns the visitor to where they were. */
export function LoginPrompt({ next, children }) {
  return (
    <p className="text-sm text-ink-2">
      <Link to={`/login?next=${encodeURIComponent(next)}`} className="link-underline tap-target font-medium text-ink">
        Log in
      </Link>{' '}
      {children}
    </p>
  );
}

export function NotFoundPage() {
  return (
    <div className="wrap py-24">
      <p className="eyebrow">404</p>
      <h1 className="mt-3 text-4xl">This shelf is empty</h1>
      <p className="mt-3 text-ink-2">The page you asked for doesn’t exist, or it’s a private list.</p>
      <Link to="/" className="btn btn-primary mt-8">
        Back to the leaderboard
      </Link>
    </div>
  );
}
