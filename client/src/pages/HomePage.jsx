import { Link } from 'react-router';
import { motion } from 'motion/react';
import { useAuth } from '../lib/AuthContext.jsx';
import { useApi } from '../lib/useApi.js';
import { SearchBar } from '../components/SearchBar.jsx';
import { Leaderboard } from '../components/Leaderboard.jsx';
import { ArcadeStrip } from '../components/ArcadeStrip.jsx';
import { AiDiscoverBar } from '../components/AiDiscoverBar.jsx';
import { LiveActivity } from '../components/LiveActivity.jsx';
import { PosterStrip, PosterWall, mixPosters } from '../components/PosterWall.jsx';
import { Reveal } from '../components/Reveal.jsx';

const EASE = [0.23, 1, 0.32, 1];

export default function HomePage() {
  const { user } = useAuth();
  const art = useApi('/leaderboards?mode=ranked&type=ALL&limit=30');
  const posters = mixPosters(art.data?.data);
  return (
    <>
      <section aria-labelledby="hero-title" className="relative isolate overflow-hidden">
        {/* Decorative editorial backdrop; the scrim keeps text contrast whether or not the image has loaded. */}
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-canvas bg-[url('/assets/hero-backdrop.png')] bg-cover bg-center opacity-70" />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[radial-gradient(40rem_26rem_at_8%_20%,rgb(181_224_79/0.10),transparent_70%),radial-gradient(38rem_28rem_at_70%_30%,rgb(255_138_92/0.10),transparent_70%),radial-gradient(40rem_26rem_at_95%_85%,rgb(76_200_244/0.10),transparent_70%)]"
        />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-b from-canvas/20 via-canvas/50 to-canvas" />
        <div className="wrap grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:gap-6 lg:py-16 xl:grid-cols-[minmax(0,1fr)_minmax(0,34rem)]">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }} className="min-w-0">
            <p className="flex flex-wrap items-center gap-x-4 text-xs font-medium text-ink-2">
              {[
                ['bg-game', 'Games'],
                ['bg-movie', 'Films'],
                ['bg-tv', 'TV'],
              ].map(([dot, label]) => (
                <span key={label} className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className={`size-2 rounded-full ${dot} shadow-[0_0_10px_currentColor]`} />
                  {label}
                </span>
              ))}
            </p>
            <h1 id="hero-title" className="mt-4 text-[2.5rem] leading-[1.02] tracking-[-0.04em] sm:text-6xl lg:text-[4rem]">
              One shelf for every <span className="text-game-hi">game</span>, <span className="text-movie-hi">film</span> and <span className="text-tv-hi">series</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-2 sm:text-lg">
              Log what you play and watch, rate it in half-stars, track whole franchises across media, and compare taste with friends.
            </p>
            <div className="mt-8 max-w-xl">
              <SearchBar />
            </div>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to={user ? `/profile/${user.username}` : '/register'} className="btn btn-primary px-5">
                {user ? 'Open your shelf' : 'Join Canon'}
              </Link>
              <Link to="/franchises" className="btn btn-ghost px-5">
                Explore franchises
              </Link>
            </div>
          </motion.div>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.9, delay: 0.15, ease: EASE }} className="min-w-0">
            <PosterWall items={posters} />
          </motion.div>
        </div>
        <PosterStrip items={posters} />
      </section>

      <section
        aria-labelledby="ask-title"
        className="ambient py-14 sm:py-20"
        style={{
          '--wc': 'var(--color-tv-hi)',
          '--wx': '20%',
          '--wc2': 'var(--color-movie-hi)',
          '--wx2': '80%',
        }}
      >
        <Reveal className="wrap">
          <div className="mx-auto max-w-4xl">
            <AiDiscoverBar compact />
          </div>
        </Reveal>
      </section>
      <LiveActivity />
      <ArcadeStrip />
      <Leaderboard />
    </>
  );
}
