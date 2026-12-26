import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { api } from '../lib/api.js';
import { TYPE_FILTERS, plural } from '../lib/format.js';
import { Pills, TypeTag } from './ui.jsx';
import { Poster } from './Poster.jsx';
import { PosterLink } from './PosterLink.jsx';

/** Live cross-media search (SPEC F3): debounced 300 ms, JSON from /api/media/search, filter pills by type. */
export function SearchBar() {
  const [q, setQ] = useState('');
  const [type, setType] = useState('ALL');
  const [result, setResult] = useState({ key: /** @type {string|null} */ (null), data: null, error: null });
  const inputId = useId();
  const term = q.trim();
  const key = term.length >= 2 ? `${type}|${term}` : null;

  useEffect(() => {
    if (!key) return undefined;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      api(`/media/search?q=${encodeURIComponent(term)}&type=${type}&pageSize=8`, { signal: ctrl.signal }).then(
        (data) => setResult({ key, data, error: null }),
        (error) => {
          if (!ctrl.signal.aborted) setResult({ key, data: null, error });
        },
      );
    }, 300);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [key, term, type]);

  const current = key && result.key === key ? result : null;
  const searching = Boolean(key) && !current;
  const media = current?.data?.data.media ?? [];
  const hubs = current?.data?.data.franchises ?? [];
  const meta = current?.data?.meta;
  const localCount = meta ? media.length - meta.externalCount : media.length;

  return (
    <div className="w-full">
      <form role="search" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor={inputId} className="mb-2 block text-sm font-medium text-ink-2">
          Search games, films and TV
        </label>
        <div className="relative">
          <input
            id={inputId}
            type="search"
            autoComplete="off"
            maxLength={100}
            placeholder="Search titles or franchises"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="input min-h-14 rounded-[10px] border-line-strong bg-surface/90 pl-4 pr-28 text-base backdrop-blur"
          />
          <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-mono text-xs text-muted" aria-hidden="true">
            {searching ? 'searching…' : term.length === 1 ? '2+ letters' : ''}
          </span>
        </div>
      </form>
      <div className="mt-3">
        <Pills id="search-type" label="Filter search by type" options={TYPE_FILTERS} value={type} onChange={setType} />
      </div>

      <p className="sr-only" aria-live="polite">
        {current?.data ? `${plural(media.length, 'result')} for ${term}` : ''}
      </p>

      <AnimatePresence>
        {key && (current || searching) && (
          <motion.div
            key="results"
            initial={{ opacity: 0, y: -4, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.18, ease: [0.23, 1, 0.32, 1] } }}
            exit={{ opacity: 0, y: -4, scale: 0.985, transition: { duration: 0.13, ease: [0.23, 1, 0.32, 1] } }}
            className={`card mt-3 origin-top overflow-hidden text-left transition-opacity duration-150 ${searching ? 'opacity-60' : ''}`}
          >
            {current?.error ? (
              <p role="alert" className="p-4 text-sm text-danger">
                {current.error.message}
              </p>
            ) : (
              <>
                {hubs.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
                    <span className="mr-1 text-xs font-medium text-muted">Franchises</span>
                    {hubs.map((h) => (
                      <Link key={h.slug} to={`/franchises/${h.slug}`} className="pressable inline-flex min-h-11 items-center rounded-[8px] border border-line-strong px-3 text-sm hover:border-ink-2 hover:bg-raised">
                        {h.name} <span className="ml-1.5 font-mono text-xs tabular-nums text-muted">{h.itemCount}</span>
                      </Link>
                    ))}
                  </div>
                )}
                {media.length === 0 && !searching && <p className="p-4 text-sm text-ink-2">No titles match “{term}”.</p>}
                <ul className="max-h-[26rem] divide-y divide-line overflow-y-auto">
                  {media.map((m, i) => (
                    <li key={m.mediaKey}>
                      <PosterLink to={`/media/${m.mediaKey}`} className="flex min-h-16 items-center gap-3 px-3 py-2 transition-colors duration-150 hover:bg-raised">
                        <span className="w-10 shrink-0 overflow-hidden rounded-md">
                          <Poster src={m.posterUrl} title={m.title} type={m.type} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{m.title}</span>
                          <span className="flex items-center gap-2 text-xs text-muted">
                            <TypeTag type={m.type} />
                            {m.year && <span className="tabular-nums">{m.year}</span>}
                          </span>
                        </span>
                        {i >= localCount && <span className="shrink-0 font-mono text-xs text-muted">{m.type === 'GAME' ? 'RAWG' : 'TMDB'}</span>}
                      </PosterLink>
                    </li>
                  ))}
                </ul>
                {meta?.externalSkipped && <p className="border-t border-line p-3 text-sm text-muted">External search unavailable offline. Showing titles already on Canon.</p>}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
