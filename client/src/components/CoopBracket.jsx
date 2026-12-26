import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { motion } from 'motion/react';
import { sfx } from '../utils/soundEngine.js';
import { Poster } from './Poster.jsx';
import { PosterLink } from './PosterLink.jsx';
import { TypeTag } from './ui.jsx';

function roundLabel(count) {
  if (count <= 2) return 'Grand Final';
  if (count <= 4) return 'Semifinals';
  return 'Opening Round';
}

function initialBracket(picks) {
  return {
    roundPicks: picks,
    roundNum: 1,
    pairIndex: 0,
    nextRound: [],
    winner: picks.length === 1 ? picks[0] : null,
  };
}

/** 1v1 Quick Bracket tiebreaker: head-to-head poster rounds until one Tonight's Winner emerges. */
export function CoopBracket({ picks, onClose }) {
  const [state, setState] = useState(() => initialBracket(picks));
  const won = Boolean(state.winner);

  useEffect(() => {
    if (won) sfx('logSaved');
  }, [won]);

  function choose(pick) {
    setState((prev) => {
      const nextRound = [...prev.nextRound, pick];
      const nextPair = prev.pairIndex + 2;
      if (nextPair + 1 < prev.roundPicks.length) {
        return { ...prev, pairIndex: nextPair, nextRound };
      }
      // If odd number of contenders in this round, the leftover contender advances with a bye.
      const carried = nextPair < prev.roundPicks.length ? [...nextRound, prev.roundPicks[nextPair]] : nextRound;
      if (carried.length <= 1) {
        return { ...prev, nextRound: carried, winner: carried[0] ?? pick };
      }
      return { roundPicks: carried, roundNum: prev.roundNum + 1, pairIndex: 0, nextRound: [], winner: null };
    });
  }

  if (state.winner) {
    const w = state.winner;
    return (
      <motion.section
        aria-label="Tonight's Winner"
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
        className="aura-wrap relative mt-6"
      >
        <div className="aura-glow" aria-hidden="true" />
        <div className="aura">
          <div data-poster-card className="aura-stage p-5 sm:p-8">
            <div className="flex flex-col items-center gap-6 text-center sm:flex-row sm:items-start sm:text-left">
              <div className="w-36 shrink-0 overflow-hidden rounded-[12px] border border-white/15 shadow-2xl sm:w-44" data-type={w.media.type}>
                <Poster src={w.media.posterUrl} title={w.media.title} type={w.media.type} eager />
              </div>
              <div className="min-w-0 flex-1">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/15 px-3 py-1 font-mono text-xs font-medium text-gold">
                  ★ TONIGHT’S WINNER · {w.matchScore}% MATCH
                </span>
                <h2 className="mt-3 text-3xl sm:text-4xl">{w.media.title}</h2>
                <p className="mt-1.5 flex flex-wrap items-center justify-center gap-2 text-sm text-muted sm:justify-start">
                  <TypeTag type={w.media.type} />
                  {w.media.year && <span className="font-mono tabular-nums">{w.media.year}</span>}
                  {w.media.genres?.length > 0 && <span>· {w.media.genres.join(' · ')}</span>}
                </p>
                <p className="mt-4 max-w-prose text-ink-2">{w.whyBoth}</p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3 sm:justify-start">
                  {w.playSlug && (
                    <Link to={`/play/${w.playSlug}`} className="btn btn-play">
                      Play in Canon
                    </Link>
                  )}
                  <PosterLink to={`/media/${w.mediaKey}`} className="btn btn-primary">
                    Open title page
                  </PosterLink>
                  <button type="button" className="btn btn-ghost" onClick={() => setState(initialBracket(picks))}>
                    Replay bracket
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={onClose}>
                    Back to picks
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.section>
    );
  }

  const left = state.roundPicks[state.pairIndex];
  const right = state.roundPicks[state.pairIndex + 1];
  const totalMatches = Math.floor(state.roundPicks.length / 2);
  const currentMatch = Math.floor(state.pairIndex / 2) + 1;

  return (
    <section aria-label="Quick Bracket Tiebreaker" className="glass-panel mt-6 rounded-2xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-tv-hi">
            {roundLabel(state.roundPicks.length)} · Match {currentMatch} of {totalMatches}
          </p>
          <h2 className="mt-1 text-2xl">Pick the winner to advance</h2>
        </div>
        <button type="button" className="btn btn-ghost text-sm" onClick={onClose}>
          Exit bracket
        </button>
      </div>

      <motion.div
        key={`${state.roundNum}-${state.pairIndex}`}
        initial={{ opacity: 0, x: 18, scale: 0.98 }}
        animate={{ opacity: 1, x: 0, scale: 1 }}
        transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
        className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2"
      >
        {[left, right].map((contender, idx) => (
          <button
            key={contender.mediaKey}
            type="button"
            data-type={contender.media.type}
            onClick={() => choose(contender)}
            className="contender pressable group flex min-w-0 cursor-pointer flex-col rounded-xl p-4 text-left hover:border-white/35 focus-visible:outline-2"
          >
            <div className="flex items-start gap-4">
              <div className="w-24 shrink-0 overflow-hidden rounded-[8px] border border-white/10 sm:w-28">
                <Poster src={contender.media.posterUrl} title={contender.media.title} type={contender.media.type} />
              </div>
              <div className="min-w-0 flex-1">
                <span className="inline-flex items-center gap-2 font-mono text-xs text-muted">
                  <span>{idx === 0 ? 'CONTENDER A' : 'CONTENDER B'}</span>
                  <span className="rounded-full border border-white/15 bg-raised px-2 py-0.5 text-ink">{contender.matchScore}%</span>
                </span>
                <p className="mt-2 text-lg font-medium text-ink group-hover:text-white">{contender.media.title}</p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                  <TypeTag type={contender.media.type} />
                  {contender.media.year && <span className="font-mono">{contender.media.year}</span>}
                </p>
                <p className="mt-3 text-sm text-ink-2">{contender.whyBoth}</p>
              </div>
            </div>
            <span className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-[8px] border border-white/15 bg-white/[0.04] text-sm font-medium text-ink group-hover:bg-ink group-hover:text-canvas">
              Choose {contender.media.title}
            </span>
          </button>
        ))}
      </motion.div>
    </section>
  );
}
