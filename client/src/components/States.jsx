import { Link } from 'react-router';

/** Loading placeholder: blocks the size of real content so nothing jumps (no spinner for content). */
export function PageSkeleton({ label = 'Loading' }) {
  return (
    <div className="wrap py-12" role="status" aria-busy="true" aria-label={label}>
      <div className="skeleton h-9 w-2/3 max-w-md rounded-lg" />
      <div className="skeleton mt-4 h-4 w-1/2 max-w-sm rounded" />
      <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="skeleton aspect-[2/3] rounded-[10px]" />
        ))}
      </div>
    </div>
  );
}

export function RowsSkeleton({ rows = 5, label = 'Loading' }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="space-y-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="card flex items-center gap-3 p-3 sm:gap-4 sm:px-4">
          <div className="skeleton h-4 w-6 shrink-0 rounded" />
          <div className="skeleton h-14 w-10 shrink-0 rounded-md sm:w-12" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="skeleton h-4 w-2/5 max-w-xs rounded" />
            <div className="skeleton h-3 w-24 rounded" />
          </div>
          <div className="skeleton h-5 w-11 shrink-0 rounded" />
        </div>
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
      <p className="font-mono text-sm tabular-nums text-muted">404</p>
      <h1 className="mt-3 text-4xl">This shelf is empty</h1>
      <p className="mt-3 text-ink-2">The page you asked for doesn’t exist, or it’s a private list.</p>
      <Link to="/" className="btn btn-primary mt-8">
        Back to the leaderboard
      </Link>
    </div>
  );
}
