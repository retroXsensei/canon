import { useId, useState } from 'react';
import { motion } from 'motion/react';
import { api } from '../lib/api.js';
import { sfx } from '../utils/soundEngine.js';
import { ErrorState } from './States.jsx';

const CX = 160;
const CY = 150;
const MAX_R = 88;
const RINGS = [0.25, 0.5, 0.75, 1];

function pointAt(index, count, ratio) {
  const angle = -Math.PI / 2 + (index * Math.PI * 2) / count;
  return [CX + Math.cos(angle) * MAX_R * ratio, CY + Math.sin(angle) * MAX_R * ratio];
}

function polygonPoints(ratios) {
  return ratios.map((r, i) => pointAt(i, ratios.length, r).map((n) => n.toFixed(1)).join(',')).join(' ');
}

function HexRadarChart({ radar }) {
  const gradId = useId();
  const count = radar.length || 6;
  const dataRatios = radar.map((a) => Math.max(0.06, Math.min(1, (a.score ?? 0) / 100)));

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox="0 0 320 300"
        className="mx-auto w-full max-w-[320px] overflow-visible"
        role="img"
        aria-label="Six-axis Taste DNA radar chart"
      >
        <defs>
          <radialGradient id={gradId} cx="50%" cy="50%" r="60%">
            <stop offset="0%" stopColor="#4cc8f4" stopOpacity="0.48" />
            <stop offset="65%" stopColor="#b5e04f" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#ff8a5c" stopOpacity="0.22" />
          </radialGradient>
        </defs>

        {RINGS.map((ratio, idx) => (
          <polygon
            key={ratio}
            points={polygonPoints(Array(count).fill(ratio))}
            fill="none"
            stroke={idx === RINGS.length - 1 ? 'rgba(76, 200, 244, 0.32)' : 'rgba(238, 240, 243, 0.12)'}
            strokeWidth={idx === RINGS.length - 1 ? 1.25 : 1}
          />
        ))}

        {radar.map((axis, i) => {
          const [x, y] = pointAt(i, count, 1);
          return <line key={axis.key} x1={CX} y1={CY} x2={x} y2={y} stroke="rgba(238, 240, 243, 0.1)" strokeWidth="1" />;
        })}

        <motion.g
          initial={{ scale: 0.15, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.55, ease: [0.23, 1, 0.32, 1] }}
          style={{ transformOrigin: `${CX}px ${CY}px` }}
        >
          <polygon points={polygonPoints(dataRatios)} fill={`url(#${gradId})`} stroke="#4cc8f4" strokeWidth="2" strokeLinejoin="round" />
          {dataRatios.map((r, i) => {
            const [x, y] = pointAt(i, count, r);
            return <circle key={radar[i].key} cx={x} cy={y} r="4" fill="#eef0f3" stroke="#4cc8f4" strokeWidth="1.5" />;
          })}
        </motion.g>

        {radar.map((axis, i) => {
          const [lx, ly] = pointAt(i, count, 1.24);
          const anchor = lx < CX - 12 ? 'end' : lx > CX + 12 ? 'start' : 'middle';
          const short = axis.label.split('&')[0].trim();
          return (
            <g key={axis.key}>
              <text x={lx} y={ly - 4} textAnchor={anchor} fill="#eef0f3" fontSize="11" fontWeight="500">
                {short}
              </text>
              <text x={lx} y={ly + 11} textAnchor={anchor} fill="#4cc8f4" fontSize="11" fontFamily="JetBrains Mono, monospace">
                {axis.score}
              </text>
            </g>
          );
        })}
      </svg>

      <table className="sr-only">
        <caption>Taste DNA radar scores out of 100</caption>
        <thead>
          <tr>
            <th scope="col">Dimension</th>
            <th scope="col">Score</th>
          </tr>
        </thead>
        <tbody>
          {radar.map((axis) => (
            <tr key={axis.key}>
              <td>{axis.label}</td>
              <td>{axis.score} / 100</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Glowing AI Taste DNA section on user profiles with >= 1 log. */
export function TasteDnaPanel({ username, displayName, dna, onDecoded }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function decode() {
    setBusy(true);
    setError(null);
    sfx('aiStart');
    try {
      const data = await api(`/ai/taste-dna/${encodeURIComponent(username)}`, { method: 'POST' });
      onDecoded(data);
      sfx('aiComplete');
    } catch (err) {
      sfx('error');
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="taste-dna-title" className="mt-12">
      <div className="aura-wrap relative">
        <div className="aura-glow" aria-hidden="true" />
        <div className="aura">
          <div className="aura-stage p-5 sm:p-7">
            {!dna ? (
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-4">
                  <div className="ai-core" data-thinking={busy ? 'true' : 'false'} aria-hidden="true">
                    <span className="core-ring" />
                    <span className="core-ring" />
                    <span className="core-nucleus" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-mono text-xs uppercase tracking-widest text-tv-hi">Local AI · Critic Persona</p>
                    <h2 id="taste-dna-title" className="mt-1 text-2xl">
                      Decode {displayName}’s Taste DNA
                    </h2>
                    <p className="mt-1.5 max-w-prose text-sm text-ink-2">
                      Map a 6-axis taste radar, uncover hidden cross-media patterns, get a playful backlog roast, and unlock an AI Archetype badge for the PNG Taste Card.
                    </p>
                  </div>
                </div>
                <button type="button" onClick={decode} disabled={busy} aria-busy={busy} className="btn btn-aura shrink-0">
                  <span className="aura-spark" aria-hidden="true">✦</span>
                  {busy ? 'Decoding DNA…' : 'Decode Taste DNA'}
                </button>
              </div>
            ) : (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono uppercase tracking-widest text-tv-hi">Taste DNA</span>
                    <span className="rounded-full border border-white/15 bg-raised px-2.5 py-0.5 font-mono text-ink-2">
                      {dna.source === 'ollama' ? `Local AI · ${dna.model}` : 'Smart Match'}
                    </span>
                    {dna.cached && <span className="rounded-full border border-tv/40 bg-tv/15 px-2.5 py-0.5 font-mono text-tv-hi">Cached</span>}
                    <span className="rounded-full border border-game/40 bg-game/15 px-2.5 py-0.5 font-mono text-game-hi">
                      Ready for PNG Card
                    </span>
                  </div>
                  <button type="button" onClick={decode} disabled={busy} aria-busy={busy} className="btn btn-ghost min-h-11 text-xs">
                    {busy ? 'Refreshing…' : 'Refresh DNA'}
                  </button>
                </div>

                <div className="mt-6 grid grid-cols-1 items-center gap-8 lg:grid-cols-[20rem_1fr]">
                  <HexRadarChart radar={dna.radar} />
                  <div className="min-w-0 space-y-4">
                    <div>
                      <h2 id="taste-dna-title" className="text-3xl sm:text-4xl">
                        {dna.archetype}
                      </h2>
                      <p className="mt-1.5 text-ink-2">{dna.subtitle}</p>
                    </div>

                    <div className="flex flex-wrap gap-2" aria-label="Signature traits">
                      {dna.signatureTraits.map((trait) => (
                        <span key={trait} className="rounded-full border border-tv/40 bg-tv/10 px-3 py-1 text-xs font-medium text-ink">
                          ✦ {trait}
                        </span>
                      ))}
                    </div>

                    <div className="glass-panel rounded-xl p-4">
                      <p className="font-mono text-xs uppercase tracking-wider text-muted">Hidden Pattern</p>
                      <p className="mt-1.5 text-sm leading-relaxed text-ink">{dna.hiddenPattern}</p>
                    </div>

                    <div className="rounded-xl border border-movie/40 bg-movie/10 p-4">
                      <p className="font-mono text-xs uppercase tracking-wider text-movie-hi">Backlog Roast</p>
                      <p className="mt-1.5 text-sm leading-relaxed text-ink">{dna.backlogRoast}</p>
                    </div>
                  </div>
                </div>
              </div>
            )}
            {error && (
              <div className="mt-4">
                <ErrorState error={error} onRetry={decode} />
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
