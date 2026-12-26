import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useAuth } from '../lib/AuthContext.jsx';
import { sfx, startSoundEngine } from '../utils/soundEngine.js';
import { Avatar } from './Avatar.jsx';
import { SfxToggle } from './SfxToggle.jsx';
import { PageSkeleton } from './States.jsx';
import { CommandPalette, SHORTCUT_LABEL } from './CommandPalette.jsx';

function Brand() {
  return (
    <Link to="/" className="flex min-h-11 min-w-11 items-center justify-center gap-2.5 rounded-[8px] min-[400px]:justify-start" aria-label="Canon home">
      {/* Decorative brand mark; the word beside it carries the name. */}
      <span aria-hidden="true" className="size-8 shrink-0 rounded-md bg-raised bg-[url('/assets/logo-mark.png')] bg-cover bg-center" />
      <span className="hidden text-lg font-medium tracking-tight min-[400px]:inline">Canon</span>
    </Link>
  );
}

/** Opens the command palette. Icon-only below 640 px so the 375 px navbar never overflows. */
function SearchTrigger({ onClick }) {
  return (
    <button
      type="button"
      data-sfx="self"
      onClick={onClick}
      aria-label={`Search Canon (${SHORTCUT_LABEL})`}
      aria-keyshortcuts="Control+K Meta+K"
      className="pressable inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2.5 rounded-full text-sm text-ink-2 hover:text-ink sm:min-w-0 sm:border sm:border-white/10 sm:bg-white/[0.04] sm:py-1.5 sm:pl-3.5 sm:pr-1.5 sm:shadow-[inset_0_1px_0_rgb(255_255_255/0.05)] sm:hover:border-white/25 sm:hover:bg-white/[0.07]"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" className="size-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <circle cx="8.5" cy="8.5" r="5.5" />
        <path d="m13 13 4 4" />
      </svg>
      <span className="hidden items-center gap-3 whitespace-nowrap sm:inline-flex">
        Search
        <kbd className="rounded-full border border-white/10 bg-canvas/70 px-2 py-0.5 font-mono text-[11px] leading-5 tracking-wide text-ink-2">{SHORTCUT_LABEL}</kbd>
      </span>
    </button>
  );
}

function SiteHeader({ onSearch }) {
  const { ready, user, logout } = useAuth();
  const navigate = useNavigate();
  const navClass = ({ isActive }) =>
    `inline-flex min-h-11 items-center whitespace-nowrap rounded-[8px] px-2 text-sm transition-colors max-[400px]:px-1.5 sm:px-2.5 duration-150 ${isActive ? 'text-ink font-medium' : 'text-ink-2 hover:text-ink'}`;

  return (
    <header className="sticky top-0 z-30 bg-canvas/60 shadow-[0_1px_0_rgb(255_255_255/0.05),0_10px_30px_-20px_rgb(0_0_0/0.9)] backdrop-blur-xl backdrop-saturate-150">
      <div className="wrap flex h-16 items-center justify-between gap-2 max-[400px]:px-3 sm:gap-3">
        <Brand />
        <nav aria-label="Main" className="flex items-center gap-0.5 max-[400px]:gap-0 sm:gap-3">
          <SearchTrigger onClick={onSearch} />
          <SfxToggle />
          <NavLink to="/arcade" className={navClass}>
            Arcade
          </NavLink>
          {/* Hidden below 700 px to make room for search and the speaker; the palette and Home still link to Franchises. */}
          <NavLink to="/franchises" className={(state) => `${navClass(state)} max-[700px]:hidden`}>
            Franchises
          </NavLink>
          {/* From 768 px up (at 640 px it would overflow the bar); below that the palette opens it. */}
          <NavLink to="/galaxy" className={(state) => `${navClass(state)} max-md:hidden`}>
            Galaxy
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
              <Link to="/register" className="btn btn-primary min-h-11 whitespace-nowrap px-2.5 text-sm max-[400px]:px-2 sm:px-3">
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
    <footer className="mt-24 bg-[radial-gradient(50rem_10rem_at_50%_0%,rgb(255_255_255/0.035),transparent_70%)]">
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
          <span aria-hidden="true"> · </span>
          <Link to="/status" className="link-underline tap-target text-ink-2">
            System status
          </Link>
        </p>
      </div>
    </footer>
  );
}

export function Layout() {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const openPalette = useCallback(() => {
    setPaletteOpen(true);
    sfx('paletteOpen');
  }, []);
  const closePalette = useCallback(() => {
    setPaletteOpen(false);
    sfx('paletteClose');
  }, []);
  useEffect(() => startSoundEngine(), []);
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only z-50 rounded bg-ink px-3 py-2 text-canvas focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to content
      </a>
      <SiteHeader onSearch={openPalette} />
      <main id="main" className="flex-1">
        <Suspense fallback={<PageSkeleton />}>
          <Outlet />
        </Suspense>
      </main>
      <SiteFooter />
      <CommandPalette open={paletteOpen} onOpen={openPalette} onClose={closePalette} />
    </div>
  );
}
