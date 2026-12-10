import { Link } from 'react-router';
import { motion } from 'motion/react';
import { useAuth } from '../lib/AuthContext.jsx';
import { SearchBar } from '../components/SearchBar.jsx';
import { Leaderboard } from '../components/Leaderboard.jsx';
import { ArcadeStrip } from '../components/ArcadeStrip.jsx';

export default function HomePage() {
  const { user } = useAuth();
  return (
    <>
      <section aria-labelledby="hero-title" className="relative isolate overflow-hidden border-b border-line">
        {/* Decorative editorial backdrop; the scrim keeps text contrast whether or not the image has loaded. */}
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-canvas bg-[url('/assets/hero-backdrop.png')] bg-cover bg-center" />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-b from-canvas/30 via-canvas/40 to-canvas" />
        <motion.div
          className="wrap py-12 sm:py-16 lg:py-20"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: [0.23, 1, 0.32, 1] }}
        >
          <div className="max-w-3xl">
            <p className="flex flex-wrap items-center gap-x-4 text-xs font-medium text-ink-2">
              {[
                ['bg-game', 'Games'],
                ['bg-movie', 'Films'],
                ['bg-tv', 'TV'],
              ].map(([dot, label]) => (
                <span key={label} className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />
                  {label}
                </span>
              ))}
            </p>
            <h1 id="hero-title" className="mt-4 text-[2.25rem] leading-[1.04] tracking-[-0.035em] sm:text-5xl lg:text-[3.5rem]">
              One shelf for every game, film and series
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-2 sm:text-lg">
              Log what you play and watch, rate it in half-stars, track whole franchises across media, and compare taste with friends.
            </p>
            <div className="mt-8 max-w-2xl">
              <SearchBar />
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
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
      <ArcadeStrip />
      <Leaderboard />
    </>
  );
}
