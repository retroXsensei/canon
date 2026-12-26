import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { rankMatches } from '../utils/galaxyLayout.js';
import { TYPES } from '../lib/format.js';
import { Pills } from './ui.jsx';

const FILTERS = [
  { value: 'ALL', label: 'All' },
  { value: 'GAME', label: 'Games' },
  { value: 'MOVIE', label: 'Movies' },
  { value: 'TV', label: 'TV' },
  { value: 'ARCADE', label: 'Playable Arcade' },
];
const LEGEND = [
  { key: 'hub', label: 'Franchise Hub', dot: 'rounded-full bg-ink ring-2 ring-ink/30 ring-offset-2 ring-offset-canvas', is: (n) => n.kind === 'hub' },
  { key: 'GAME', label: 'Game', dot: 'rounded-full bg-game-hi', is: (n) => n.type === 'GAME' && !n.playable },
  { key: 'MOVIE', label: 'Movie', dot: 'rounded-full bg-movie-hi', is: (n) => n.type === 'MOVIE' },
  { key: 'TV', label: 'TV', dot: 'rounded-full bg-tv-hi', is: (n) => n.type === 'TV' },
  { key: 'arcade', label: 'Playable', dot: 'rotate-45 bg-gold', is: (n) => n.playable },
];
const kindLabel = (n) => (n.kind === 'hub' ? 'Franchise' : n.playable ? 'Playable' : TYPES[n.type].label);

/**
 * Search over every star (ARIA combobox). It is also the keyboard way into the map: with no text, the list holds the whole filtered catalog.
 * @param {{ query: string, onQuery: (q: string) => void, matches: Set<any>, onPick: (id: string) => void }} props
 */
function StarSearch({ query, onQuery, matches, onPick }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const input = useRef(/** @type {HTMLInputElement|null} */ (null));
  const results = useMemo(() => rankMatches(matches, query), [matches, query]);
  const index = Math.min(active, results.length - 1);
  const optionId = (i) => `${listId}-${i}`;
  const show = open && results.length > 0;

  useEffect(() => {
    if (show) document.getElementById(`${listId}-${index}`)?.scrollIntoView({ block: 'nearest' });
  }, [show, index, listId]);

  const pick = (node) => {
    setOpen(false);
    onPick(node.id);
  };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!show) setOpen(true);
      else setActive((index + (e.key === 'ArrowDown' ? 1 : results.length - 1)) % results.length);
    } else if (e.key === 'Enter' && results.length && (query.trim() || show)) {
      e.preventDefault();
      pick(results[index]);
    } else if (e.key === 'Escape' && (show || query)) {
      e.preventDefault();
      if (show) setOpen(false);
      else onQuery('');
    }
  };

  return (
    <div className="relative min-w-0 flex-1" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <input
        ref={input}
        type="text"
        role="combobox"
        aria-label="Search the galaxy"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={show ? optionId(index) : undefined}
        autoComplete="off"
        spellCheck={false}
        maxLength={80}
        placeholder="Find a star"
        value={query}
        onChange={(e) => {
          onQuery(e.target.value);
          setActive(0);
          setOpen(Boolean(e.target.value.trim()));
        }}
        onKeyDown={onKeyDown}
        className="min-h-11 w-full bg-transparent pl-3.5 pr-11 text-base text-ink placeholder:text-ink-2 rounded-l-[11px] focus-visible:-outline-offset-2"
      />
      <button
        type="button"
        aria-label={show ? 'Close the star list' : 'Browse the star list'}
        aria-expanded={show}
        aria-controls={listId}
        onClick={() => {
          setOpen(!show);
          input.current?.focus();
        }}
        className="absolute right-0 top-0 grid size-11 cursor-pointer place-items-center text-ink-2 hover:text-ink"
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" className={`size-4 transition-transform duration-150 ${show ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="m5 8 5 5 5-5" />
        </svg>
      </button>
      <div id={listId} role="listbox" aria-label="Stars" hidden={!show} className="absolute inset-x-0 top-full z-10 mt-2 max-h-72 overflow-y-auto overscroll-contain rounded-[12px] border border-line-strong bg-surface p-1.5 shadow-2xl">
        {show &&
          results.map((n, i) => (
            <div
              key={n.id}
              id={optionId(i)}
              role="option"
              aria-selected={i === index}
              onMouseDown={(e) => e.preventDefault()} // keep focus in the input
              onMouseMove={() => i !== index && setActive(i)}
              onClick={() => pick(n)}
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-[8px] px-3 text-sm ${i === index ? 'bg-raised text-ink' : 'text-ink-2'}`}
            >
              <span className="min-w-0 flex-1 truncate">{n.label}</span>
              <span className="shrink-0 text-ink-2">
                {kindLabel(n)} {n.data.year}
              </span>
            </div>
          ))}
      </div>
    </div>
  );
}

function ControlButton({ label, onClick, children }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="pressable grid size-11 shrink-0 cursor-pointer place-items-center border-l border-white/10 text-ink-2 hover:bg-white/5 hover:text-ink focus-visible:-outline-offset-2">
      <svg aria-hidden="true" viewBox="0 0 20 20" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </button>
  );
}

/** Live count of lit stars per kind, so the pills and the search read as numbers too. */
function Legend({ matches, className }) {
  const nodes = [...matches];
  return (
    <ul aria-label="Legend, with the number of lit stars" className={`glass-panel flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[12px] px-3.5 py-2 text-sm text-ink-2 ${className}`}>
      {LEGEND.map((l) => (
        <li key={l.key} className="inline-flex items-center gap-2 whitespace-nowrap">
          <span aria-hidden="true" className={`size-2 shrink-0 ${l.dot}`} />
          {l.label} <span className="text-ink">{nodes.filter(l.is).length}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Floating controls over the star map. The wrapper lets the pointer through; only the controls take it.
 * @param {{ view: { filter: string, query: string }, onView: (v: any) => void, matches: Set<any>, total: number, signedIn: boolean, cardOpen: boolean, onPick: (id: string) => void, onZoom: (factor: number) => void, onReset: () => void }} props
 */
export function GalaxyHud({ view, onView, matches, total, signedIn, cardOpen, onPick, onZoom, onReset }) {
  const options = signedIn ? [...FILTERS, { value: 'MINE', label: 'My Stars' }] : FILTERS;
  const empty = view.query.trim() ? `No stars match “${view.query.trim()}” here.` : 'You haven’t logged a title yet. Open one and log it to light your first star.';
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-start gap-2.5 p-3 sm:p-5 *:pointer-events-auto">
      <div role="group" aria-label="Star map controls" className="glass-panel relative z-10 flex w-full rounded-[12px] sm:w-[27rem]">
        <StarSearch query={view.query} onQuery={(query) => onView({ ...view, query })} matches={matches} onPick={onPick} />
        <ControlButton label="Zoom in" onClick={() => onZoom(1.5)}>
          <path d="M10 4v12M4 10h12" />
        </ControlButton>
        <ControlButton label="Zoom out" onClick={() => onZoom(1 / 1.5)}>
          <path d="M4 10h12" />
        </ControlButton>
        <ControlButton label="Reset view" onClick={onReset}>
          <path d="M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4" />
        </ControlButton>
      </div>
      {/* One scrolling row on a phone, so the filters never eat the sky. */}
      <div className="max-w-full overflow-x-auto rounded-[12px] [scrollbar-width:none] [&>div]:flex-nowrap [&_button]:shrink-0 [&_button]:whitespace-nowrap">
        <Pills id="galaxy" label="Filter stars" options={options} value={view.filter} onChange={(filter) => onView({ ...view, filter })} />
      </div>
      {matches.size === 0 && <p className="glass-panel rounded-[12px] px-3.5 py-2.5 text-sm text-ink">{empty}</p>}
      <p role="status" className="sr-only">
        {matches.size === total ? `All ${total} stars lit` : `${matches.size} of ${total} stars lit`}
      </p>
      <Legend matches={matches} className={`pointer-events-none! max-sm:mt-auto ${cardOpen ? 'max-md:hidden' : ''}`} />
    </div>
  );
}
