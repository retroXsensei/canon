import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { Suspense } from 'react';
import { useAuth } from '../lib/AuthContext.jsx';
import { Avatar } from './Avatar.jsx';
import { PageSkeleton } from './States.jsx';

function Brand() {
  return (
    <Link to="/" className="flex min-h-11 min-w-11 items-center justify-center gap-2.5 rounded-[8px] min-[400px]:justify-start" aria-label="Canon home">
      {/* Decorative brand mark; the word beside it carries the name. */}
      <span aria-hidden="true" className="size-8 shrink-0 rounded-md bg-raised bg-[url('/assets/logo-mark.png')] bg-cover bg-center" />
      <span className="hidden text-lg font-medium tracking-tight min-[400px]:inline">Canon</span>
    </Link>
  );
}

function SiteHeader() {
  const { ready, user, logout } = useAuth();
  const navigate = useNavigate();
  const navClass = ({ isActive }) =>
    `inline-flex min-h-11 items-center whitespace-nowrap rounded-[8px] px-2 text-sm transition-colors sm:px-2.5 duration-150 ${isActive ? 'text-ink font-medium' : 'text-ink-2 hover:text-ink'}`;

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur">
      <div className="wrap flex h-16 items-center justify-between gap-2 sm:gap-3">
        <Brand />
        <nav aria-label="Main" className="flex items-center gap-0.5 sm:gap-3">
          <NavLink to="/arcade" className={navClass}>
            Arcade
          </NavLink>
          <NavLink to="/franchises" className={navClass}>
            Franchises
          </NavLink>
          {!ready ? null : user ? (
            <>
              <Link to={`/profile/${user.username}`} className="inline-flex min-h-11 items-center gap-2 px-1 text-sm text-ink-2 hover:text-ink">
                <Avatar user={user} size={28} />
                <span className="hidden sm:inline">{user.displayName}</span>
                <span className="sr-only sm:hidden">Your profile</span>
              </Link>
              <button
                type="button"
                className="pressable inline-flex min-h-11 cursor-pointer items-center whitespace-nowrap rounded-[8px] px-2.5 text-sm text-ink-2 hover:text-ink"
                onClick={async () => {
                  await logout();
                  navigate('/');
                }}
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" className={navClass}>
                Log in
              </NavLink>
              <Link to="/register" className="btn btn-primary min-h-11 whitespace-nowrap px-2.5 text-sm sm:px-3">
                Join Canon
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

/** CONSTRAINTS R7: on every route, including auth pages and 404. */
function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="wrap flex flex-col gap-3 py-8 text-[13px] leading-relaxed text-muted md:flex-row md:items-center md:justify-between">
        <p data-attribution="tmdb" className="flex flex-wrap items-center gap-x-3">
          {/* CONSTRAINTS R7: official logo, self-hosted, 12 px tall so it stays below the 32 px Canon mark. */}
          <a href="https://www.themoviedb.org" target="_blank" rel="noopener noreferrer" aria-label="The Movie Database (TMDB)" className="inline-flex min-h-11 shrink-0 items-center rounded">
            <span aria-hidden="true" className="block h-3 w-[166px] bg-[url('/attribution/tmdb.svg')] bg-contain bg-left bg-no-repeat" />
          </a>
          <span>This product uses the TMDB API but is not endorsed or certified by TMDB.</span>
        </p>
        <p>
          <a data-attribution="rawg" href="https://rawg.io" target="_blank" rel="noopener noreferrer" className="link-underline tap-target text-ink-2">
            Game data from RAWG
          </a>
          <span aria-hidden="true"> · </span>
          Critic excerpts link to their sources.
        </p>
      </div>
    </footer>
  );
}

export function Layout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only z-50 rounded bg-ink px-3 py-2 text-canvas focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" className="flex-1">
        <Suspense fallback={<PageSkeleton />}>
          <Outlet />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}
