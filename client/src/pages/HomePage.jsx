import { Link } from 'react-router';
import { motion } from 'motion/react';
import { useAuth } from '../lib/AuthContext.jsx';
import { SearchBar } from '../components/SearchBar.jsx';
import { Leaderboard } from '../components/Leaderboard.jsx';

export default function HomePage() {
  const { user } = useAuth();
  return (
    <>
      <section aria-labelledby="hero-title" className="relative isolate overflow-hidden border-b border-line">
        {/* Decorative editorial backdrop; the scrim keeps text contrast whether or not the image has loaded. */}
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-canvas bg-[url('/assets/hero-backdrop.png')] bg-cover bg-center" />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-b from-canvas/30 via-canvas/40 to-canvas" />
        <motion.div
          className="wrap flex min-h-[calc(100svh-65px)] flex-col justify-center py-16 sm:py-24"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="max-w-3xl">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="size-11 rounded-lg border border-line-strong bg-raised bg-[url('/assets/logo-mark.png')] bg-cover bg-center" />
              <p className="eyebrow flex flex-wrap items-center gap-x-3 text-ink-2">
                {[
                  ['bg-game', 'Games'],
                  ['bg-movie', 'Films'],
                  ['bg-tv', 'TV'],
                ].map(([dot, label]) => (
                  <span key={label} className="inline-flex items-center gap-1.5">
                    <span aria-hidden="true" className={`size-1.5 rounded-full ${dot}`} />
                    {label}
                  </span>
                ))}
              </p>
            </div>
            <h1 id="hero-title" className="mt-6 text-[2.5rem] leading-[1.02] tracking-[-0.04em] sm:text-6xl lg:text-7xl">
              One shelf for every game, film and series you love.
            </h1>
            <p className="mt-6 max-w-2xl text-lg text-ink-2">
              Log what you play and watch, rate it from half a star to 5, follow whole franchises across media, and see how your taste lines up with your friends’.
            </p>
            <div className="mt-10 max-w-2xl">
              <SearchBar />
            </div>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to={user ? `/profile/${user.username}` : '/register'} className="btn btn-primary">
                {user ? 'Open your shelf' : 'Join Canon'}
              </Link>
              <Link to="/franchises" className="btn btn-ghost">
                Explore franchises
              </Link>
            </div>
          </div>
        </motion.div>
      </section>
      <Leaderboard />
    </>
  );
}
