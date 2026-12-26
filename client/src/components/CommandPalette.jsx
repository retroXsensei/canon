import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { motion } from 'motion/react';
import { AI_QUERY } from '@shared/validation.js';
import { api } from '../lib/api.js';
import { useApi } from '../lib/useApi.js';
import { sfx } from '../utils/soundEngine.js';
import { TypeTag } from './ui.jsx';

const NAV = [
  { label: 'Home', to: '/' },
  { label: 'Explore', to: '/explore' },
  { label: 'Co-Op Matcher', to: '/coop' },
  { label: 'Canon Constellation (Galaxy)', to: '/galaxy' },
  { label: 'Canon Arcade', to: '/arcade' },
  { label: 'Franchises', to: '/franchises' },
  { label: 'System Status', to: '/status' },
];
const MAX_TITLES = 10;
const TITLE_SEARCH_MAX = 100; // what /media/search accepts; the box itself holds a whole Ask Canon prompt
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent);
export const SHORTCUT_LABEL = isMac ? '⌘ K' : 'Ctrl K';

/** Debounced local catalog search (no TMDB/RAWG calls), keyed so a stale answer never shows for a new term. */
function useTitleSearch(term) {
  const [result, setResult] = useState({ key: /** @type {string|null} */ (null), media: [], error: null });
  const key = term.length >= 2 ? term : null;
  useEffect(() => {
    if (!key) return undefined;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      api(`/media/search?q=${encodeURIComponent(key)}&source=local&pageSize=8`, { signal: ctrl.signal }).then(
        (data) => setResult({ key, media: data.data.media, error: null }),
        (error) => {
          if (!ctrl.signal.aborted) setResult({ key, media: [], error });
        },
      );
    }, 250);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [key]);
  const current = key && result.key === key ? result : null;
  return { media: current?.media ?? [], error: current?.error ?? null, searching: Boolean(key) && !current };
}

/** Titles (arcade games open their player), then the Ask Canon hand-off, then quick navigation. */
function buildItems(term, media, playable) {
  const lower = term.toLowerCase();
  const slugByKey = new Map(playable.map((g) => [g.mediaKey, g.playable.slug]));
  const extraGames = lower.length >= 2 ? playable.filter((g) => g.title.toLowerCase().includes(lower) && !media.some((m) => m.mediaKey === g.mediaKey)) : [];
  const titles = [...media, ...extraGames].slice(0, MAX_TITLES).map((m) => {
    const slug = slugByKey.get(m.mediaKey);
    return { id: `title-${m.mediaKey}`, group: 'Titles', label: m.title, media: m, play: Boolean(slug), to: slug ? `/play/${slug}` : `/media/${m.mediaKey}` };
  });
  const ask = term.length >= AI_QUERY.min ? [{ id: 'ask', group: 'Ask Canon', label: `Ask Canon AI: '${term}'`, to: `/explore?ask=${encodeURIComponent(term.slice(0, AI_QUERY.max))}` }] : [];
  const nav = NAV.filter((n) => !lower || n.label.toLowerCase().includes(lower)).map((n) => ({ id: `nav-${n.to}`, group: 'Go to', label: n.label, to: n.to }));
  return [...titles, ...ask, ...nav];
}

function Option({ item, id, selected, onPick, onHover }) {
  return (
    <div
      id={id}
      role="option"
      data-sfx="self"
      aria-selected={selected}
      onMouseDown={(e) => e.preventDefault()} // keep focus in the input
      onClick={onPick}
      onMouseMove={onHover}
      className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-[8px] px-3 py-2 text-sm ${selected ? 'bg-raised text-ink' : 'text-ink-2'}`}
    >
      <span className="min-w-0 flex-1 truncate">
        {item.label}
        {item.media?.year && <span className="ml-2 font-mono text-xs tabular-nums text-muted">{item.media.year}</span>}
      </span>
      {item.media && <TypeTag type={item.media.type} />}
      {item.play && <span className="shrink-0 rounded-full bg-game px-2 py-0.5 text-xs font-medium text-canvas">Play</span>}
      {item.id === 'ask' && <span className="shrink-0 font-mono text-xs text-muted">AI</span>}
    </div>
  );
}

/** The open dialog. Mounted only while open, so every opening starts from an empty query. */
function PaletteDialog({ onClose }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const panel = useRef(/** @type {HTMLDivElement|null} */ (null));
  const input = useRef(/** @type {HTMLInputElement|null} */ (null));
  const listId = useId();
  const term = q.trim();
  const search = useTitleSearch(term.slice(0, TITLE_SEARCH_MAX));
  const playable = useApi('/media/playable');
  const items = useMemo(() => buildItems(term, search.media, playable.data?.data ?? []), [term, search.media, playable.data]);
  const activeIndex = Math.min(active, items.length - 1);
  const optionId = (i) => `${listId}-opt-${i}`;

  useEffect(() => {
    const opener = document.activeElement;
    const root = document.documentElement;
    const prevOverflow = root.style.overflow;
    root.style.overflow = 'hidden';
    input.current?.focus();
    return () => {
      root.style.overflow = prevOverflow;
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  useEffect(() => {
    if (activeIndex >= 0) document.getElementById(optionId(activeIndex))?.scrollIntoView({ block: 'nearest' });
  });

  const pick = (item) => {
    onClose();
    if (item.play) sfx('arcadeLaunch');
    navigate(item.to);
  };

  const onKeyDown = (e) => {
    const n = items.length;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) {
      e.preventDefault();
      setActive((activeIndex + (e.key === 'ArrowDown' ? 1 : n - 1)) % n);
    } else if (e.key === 'Enter' && n && activeIndex >= 0) {
      e.preventDefault();
      pick(items[activeIndex]);
    } else if (e.key === 'Tab') {
      // Focus trap: the input and the close button are the only stops.
      const stops = [...panel.current.querySelectorAll('input, button')];
      const i = stops.indexOf(document.activeElement);
      e.preventDefault();
      stops[(i + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus();
    }
  };

  const groups = [...new Set(items.map((it) => it.group))];
  const status = search.error ? search.error.message : search.searching ? 'Searching…' : term.length < 2 ? 'Type 2+ letters to search titles' : `${search.media.length ? search.media.length : 'No'} matching titles`;

  return (
    <div className="fixed inset-0 z-50 flex justify-center px-4 pt-[10vh] sm:pt-[14vh]">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label="Search and jump"
        onKeyDown={onKeyDown}
        className="relative flex h-fit max-h-[76dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-2xl"
        initial={{ y: -8, scale: 0.98, opacity: 0 }}
        animate={{ y: 0, scale: 1, opacity: 1, transition: { duration: 0.18, ease: [0.23, 1, 0.32, 1] } }}
      >
        {/* No padding on the row: every point left of the button is the input, so a click or right-click there can paste. */}
        <div className="flex items-center border-b border-line pr-3">
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-label="Search titles or jump to a page"
            aria-expanded={items.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined}
            autoComplete="off"
            spellCheck={false}
            maxLength={AI_QUERY.max}
            placeholder="Search titles, ask Canon, or jump to…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            className="min-h-14 min-w-0 flex-1 bg-transparent px-4 text-base text-ink placeholder:text-muted focus:outline-none"
          />
          <button type="button" data-sfx="self" onClick={onClose} className="pressable shrink-0 rounded-[6px] border border-line px-2 py-1 font-mono text-xs text-muted hover:text-ink min-h-11 min-w-11" aria-label="Close search">
            Esc
          </button>
        </div>
        <p className="border-b border-line px-4 py-2 text-xs text-muted" aria-live="polite">
          {status}
        </p>
        <div id={listId} role="listbox" aria-label="Results" className="flex-1 overflow-y-auto p-2">
          {groups.map((g) => (
            <div key={g} role="group" aria-labelledby={`${listId}-${g.replace(/\s/g, '')}`} className="mb-2 last:mb-0">
              <div id={`${listId}-${g.replace(/\s/g, '')}`} role="presentation" className="px-3 pb-1 pt-2 text-xs font-medium text-muted">
                {g}
              </div>
              {items.map((it, i) =>
                it.group === g ? <Option key={it.id} item={it} id={optionId(i)} selected={i === activeIndex} onPick={() => pick(it)} onHover={() => setActive(i)} /> : null,
              )}
            </div>
          ))}
        </div>
      </motion.div>
    </div>
  );
}

/**
 * Global Ctrl+K / Cmd+K palette (SPEC §5). The shortcut is ignored while a game iframe has focus or another modal is open.
 * @param {{ open: boolean, onOpen: () => void, onClose: () => void }} props
 */
export function CommandPalette({ open, onOpen, onClose }) {
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return;
      if (document.activeElement instanceof HTMLIFrameElement) return;
      if (!open && document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      e.preventDefault();
      if (open) onClose();
      else onOpen();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpen, onClose]);

  return open ? <PaletteDialog onClose={onClose} /> : null;
}
