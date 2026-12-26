import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { motion } from 'motion/react';
import { api } from '../lib/api.js';
import { useApi } from '../lib/useApi.js';
import { useAuth } from '../lib/AuthContext.jsx';
import { sfx } from '../utils/soundEngine.js';
import { Avatar } from '../components/Avatar.jsx';
import { CoopBracket } from '../components/CoopBracket.jsx';
import { Poster } from '../components/Poster.jsx';
import { PosterLink } from '../components/PosterLink.jsx';
import { EmptyState, ErrorState, RowsSkeleton } from '../components/States.jsx';
import { Pills, TypeTag } from '../components/ui.jsx';

const MEDIUM_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'game', label: 'Games' },
  { value: 'movie', label: 'Movies' },
  { value: 'tv', label: 'TV' },
  { value: 'playable', label: 'Playable Arcade' },
];

const MOOD_CHIPS = ['chaotic late-night movie', 'cozy weekend adventure', 'mind-bending sci-fi', 'short arcade rival session'];

function PlayerPicker({ id, label, accent, value, otherValue, users, onChange }) {
  const selected = users.find((u) => u.username === value) ?? null;
  return (
    <div className="glass-panel min-w-0 rounded-xl p-4">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="font-mono text-xs uppercase tracking-wider text-muted">
          {label}
        </label>
        <span aria-hidden="true" className={`size-2 rounded-full ${accent}`} />
      </div>
      <div className="mt-3 flex items-center gap-3">
        {selected && <Avatar user={selected} size={44} />}
        <div className="min-w-0 flex-1">
          <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="input">
            {users.map((u) => (
              <option key={u.username} value={u.username} disabled={u.username === otherValue}>
                {u.displayName} (@{u.username} · {u.logCount} logs)
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}

export default function CoopPage() {
  const [params] = useSearchParams();
  const partnerParam = params.get('partner')?.trim().toLowerCase() ?? '';
  const { user } = useAuth();
  const directory = useApi('/users/directory');
  const users = useMemo(() => directory.data?.data ?? [], [directory.data]);

  const [pickedA, setPickedA] = useState('');
  const [pickedB, setPickedB] = useState('');
  const [medium, setMedium] = useState('all');
  const [mood, setMood] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [bracketOpen, setBracketOpen] = useState(false);

  const userA = useMemo(() => {
    if (pickedA && users.some((u) => u.username === pickedA)) return pickedA;
    if (user?.username && users.some((u) => u.username === user.username)) return user.username;
    if (users.some((u) => u.username === 'demo')) return 'demo';
    return users[0]?.username ?? '';
  }, [pickedA, users, user]);

  const userB = useMemo(() => {
    if (pickedB && pickedB !== userA && users.some((u) => u.username === pickedB)) return pickedB;
    if (partnerParam && partnerParam !== userA && users.some((u) => u.username === partnerParam)) return partnerParam;
    return users.find((u) => u.username !== userA)?.username ?? '';
  }, [pickedB, partnerParam, users, userA]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!userA || !userB || userA === userB) return;
    setBusy(true);
    setError(null);
    setBracketOpen(false);
    sfx('aiStart');
    try {
      const data = await api('/ai/coop-match', {
        method: 'POST',
        body: { userA, userB, medium, mood: mood.trim() },
      });
      setResult(data);
      sfx('aiComplete');
    } catch (err) {
      sfx('error');
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  function swapPlayers() {
    if (!userA || !userB) return;
    setPickedA(userB);
    setPickedB(userA);
  }

  return (
    <div className="wrap py-10 sm:py-16">
      <header className="max-w-2xl">
        <p className="font-mono text-xs uppercase tracking-widest text-tv-hi">Co-Op Matcher · Local AI</p>
        <h1 className="mt-2 text-4xl sm:text-5xl">What should we watch or play?</h1>
        <p className="mt-3 text-ink-2">
          Pair any two Canon shelves. We filter out every title either of you has already finished, score genre overlap, and surface fresh compromise picks — with a 1v1 Quick Bracket if you still can’t decide.
        </p>
      </header>

      <section aria-label="Co-Op match setup" className="aura-wrap relative mt-8">
        <div className="aura-glow" aria-hidden="true" />
        <div className="aura">
          <form onSubmit={handleSubmit} className="aura-stage space-y-6 p-5 sm:p-7">
            {directory.error ? (
              <ErrorState error={directory.error} onRetry={directory.reload} />
            ) : !directory.data ? (
              <RowsSkeleton rows={2} label="Loading Canon members" />
            ) : users.length < 2 ? (
              <EmptyState title="Need two Canon members">Create or seed at least two accounts to run a Co-Op Match.</EmptyState>
            ) : (
              <>
                <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-[1fr_auto_1fr]">
                  <PlayerPicker id="coop-player-a" label="Player 1" accent="bg-game-hi" value={userA} otherValue={userB} users={users} onChange={setPickedA} />
                  <div className="flex justify-center">
                    <button type="button" onClick={swapPlayers} aria-label="Swap Player 1 and Player 2" className="btn btn-ghost min-w-11 px-3 font-mono text-sm">
                      ⇄
                    </button>
                  </div>
                  <PlayerPicker id="coop-player-b" label="Player 2" accent="bg-tv-hi" value={userB} otherValue={userA} users={users} onChange={setPickedB} />
                </div>

                <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                  <div className="min-w-0">
                    <p className="mb-2 font-mono text-xs uppercase tracking-wider text-muted">Medium</p>
                    <Pills id="coop-medium" label="Filter by medium" options={MEDIUM_OPTIONS} value={medium} onChange={setMedium} />
                  </div>
                  <div className="min-w-0 flex-1 lg:max-w-md">
                    <label htmlFor="coop-mood" className="mb-2 block font-mono text-xs uppercase tracking-wider text-muted">
                      Optional mood or vibe
                    </label>
                    <input
                      id="coop-mood"
                      type="text"
                      maxLength={200}
                      value={mood}
                      onChange={(e) => setMood(e.target.value)}
                      placeholder="e.g. chaotic late-night movie"
                      className="input"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                  <div className="flex flex-wrap items-center gap-2" aria-label="Quick mood suggestions">
                    {MOOD_CHIPS.map((chip) => (
                      <button key={chip} type="button" onClick={() => setMood(chip)} className="chip-glow min-h-11 cursor-pointer rounded-full px-3 text-xs">
                        {chip}
                      </button>
                    ))}
                  </div>
                  <button type="submit" disabled={busy || !userA || !userB || userA === userB} aria-busy={busy} className="btn btn-aura w-full sm:w-auto sm:px-6">
                    <span className="aura-spark" aria-hidden="true">✦</span>
                    {busy ? 'Matching shelves…' : 'Find Compromise Picks'}
                    <span className="aura-arrow" aria-hidden="true">→</span>
                  </button>
                </div>
              </>
            )}
          </form>
        </div>
      </section>

      {error && (
        <div className="mt-6">
          <ErrorState error={error} />
        </div>
      )}

      {busy && (
        <div className="mt-8">
          <RowsSkeleton rows={3} label="Scoring dual-overlap picks" />
        </div>
      )}

      {result && !busy && (
        <motion.section
          aria-labelledby="coop-results-title"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.26, ease: [0.23, 1, 0.32, 1] }}
          className="mt-10"
        >
          <div className="glass-panel flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full border border-white/15 bg-raised px-2.5 py-0.5 font-mono text-ink-2">
                  {result.source === 'ollama' ? `Local AI · ${result.model}` : 'Smart Match'}
                </span>
                {result.cached && <span className="rounded-full border border-tv/40 bg-tv/15 px-2.5 py-0.5 font-mono text-tv-hi">Cached</span>}
                {result.sharedGenres.map((g) => (
                  <span key={g} className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-ink-2">
                    {g}
                  </span>
                ))}
              </div>
              <h2 id="coop-results-title" className="mt-2.5 text-2xl">
                {result.userA.displayName} + {result.userB.displayName}
              </h2>
              <p className="mt-1 max-w-prose text-sm text-ink-2">{result.compatibilityNote}</p>
            </div>
            {result.picks.length >= 2 && (
              <button type="button" onClick={() => setBracketOpen((o) => !o)} className="btn btn-primary shrink-0">
                {bracketOpen ? 'Show all picks' : "Can't decide? Run Quick Bracket"}
              </button>
            )}
          </div>

          {!result.picks.length ? (
            <div className="mt-6">
              <EmptyState title="No unfinished compromise picks">Try switching the medium filter to All or clearing the mood.</EmptyState>
            </div>
          ) : bracketOpen ? (
            <CoopBracket picks={result.picks} onClose={() => setBracketOpen(false)} />
          ) : (
            <ul className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
              {result.picks.map((pick) => (
                <li key={pick.mediaKey} data-type={pick.media.type} className="card flex min-w-0 flex-col justify-between p-4 sm:p-5">
                  <div className="flex items-start gap-4">
                    <PosterLink to={`/media/${pick.mediaKey}`} className="w-24 shrink-0 overflow-hidden rounded-[8px] border border-white/10 sm:w-28">
                      <Poster src={pick.media.posterUrl} title={pick.media.title} type={pick.media.type} />
                    </PosterLink>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <TypeTag type={pick.media.type} />
                        <span className="rounded-full border border-game/45 bg-game/15 px-2.5 py-0.5 font-mono text-xs font-medium text-game-hi">
                          {pick.matchScore}% match
                        </span>
                      </div>
                      <PosterLink to={`/media/${pick.mediaKey}`} className="link-underline mt-2 inline-block max-w-full text-lg font-medium text-ink">
                        {pick.media.title}
                      </PosterLink>
                      <p className="mt-0.5 text-xs text-muted">
                        {[pick.media.year, ...(pick.media.genres ?? [])].filter(Boolean).join(' · ')}
                      </p>
                      <p className="mt-2.5 text-sm text-ink-2">{pick.whyBoth}</p>
                      {pick.playSlug && (
                        <div className="mt-3">
                          <Link to={`/play/${pick.playSlug}`} className="btn btn-play min-h-11 px-3.5 text-xs">
                            Play in Canon
                          </Link>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-1 gap-2.5 border-t border-line pt-3.5 sm:grid-cols-2">
                    <div className="min-w-0 rounded-lg bg-canvas/60 p-3">
                      <div className="flex items-center gap-2 text-xs font-medium text-ink">
                        <Avatar user={result.userA} size={20} />
                        <span className="truncate">For {result.userA.displayName}</span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-ink-2">{pick.forUserA}</p>
                    </div>
                    <div className="min-w-0 rounded-lg bg-canvas/60 p-3">
                      <div className="flex items-center gap-2 text-xs font-medium text-ink">
                        <Avatar user={result.userB} size={20} />
                        <span className="truncate">For {result.userB.displayName}</span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-ink-2">{pick.forUserB}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </motion.section>
      )}
    </div>
  );
}
