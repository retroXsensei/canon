import { motion } from 'motion/react';
import { Poster } from './Poster.jsx';
import { PosterLink } from './PosterLink.jsx';
import { TYPES, starsLabel, toStars } from '../lib/format.js';

/**
 * Single-choice filter as a radio group of pills; the active pill's ground slides between options.
 * @param {{ id: string, label: string, options: {value: string, label: string}[], value: string, onChange: (v: string) => void }} props
 */
export function Pills({ id, label, options, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={label} className="pill-track inline-flex flex-wrap gap-1 rounded-[12px] p-1">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              const i = options.findIndex((x) => x.value === value);
              const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
              if (!step) return;
              e.preventDefault();
              const next = options[(i + step + options.length) % options.length];
              onChange(next.value);
              e.currentTarget.parentElement?.querySelector(`[data-value="${next.value}"]`)?.focus();
            }}
            tabIndex={active ? 0 : -1}
            data-value={o.value}
            className={`pressable relative min-h-11 min-w-11 cursor-pointer rounded-[8px] px-3.5 text-sm font-medium ${active ? 'text-canvas' : 'text-ink-2 hover:bg-white/5 hover:text-ink'}`}
          >
            {active && <motion.span layoutId={`pill-${id}`} className="pill-active absolute inset-0 rounded-[8px]" transition={{ type: 'spring', duration: 0.28, bounce: 0.04 }} />}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Animated fill; reads as text too (never colour alone). */
export function ProgressBar({ value, max, label, color = 'bg-ink', height = 'h-2' }) {
  const pct = max ? Math.round((100 * value) / max) : 0;
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-valuetext={`${value} of ${max} (${pct}%)`}>
      <div className={`${height} overflow-hidden rounded-full bg-raised`}>
        <motion.div
          className={`h-full origin-left rounded-full ${color}`}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: max ? value / max : 0 }}
          transition={{ duration: 0.45, ease: [0.23, 1, 0.32, 1] }}
        />
      </div>
    </div>
  );
}

/** Read-only half stars for a 1–10 rating. */
export function Stars({ rating, size = 'text-sm' }) {
  const stars = toStars(rating) ?? 0;
  return (
    <span role="img" aria-label={starsLabel(rating)} className={`inline-flex ${size} leading-none tracking-[0.1em]`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} aria-hidden="true" className="relative text-line-strong">
          ★
          <span
            className="absolute inset-0 overflow-hidden text-star"
            style={{
              width: `${Math.max(0, Math.min(1, stars - n + 1)) * 100}%`,
            }}
          >
            ★
          </span>
        </span>
      ))}
    </span>
  );
}

export function TypeTag({ type }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ink-2">
      <span aria-hidden="true" className={`size-2 rounded-full ${TYPES[type].dot}`} />
      {TYPES[type].label}
    </span>
  );
}

/** Labelled field with its error wired by id (CONSTRAINTS R1.3). */
export function Field({ label, name, error, hint, children, className = '' }) {
  return (
    <div className={className}>
      <label htmlFor={name} className="mb-1.5 block text-sm font-medium text-ink-2">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${name}-error`} className="mt-1.5 text-sm text-danger">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1.5 text-sm text-muted">{hint}</p>
      )}
    </div>
  );
}

/**
 * Poster card: lifts with a medium-tinted glow and a light sheen on hover, presses cleanly, links to the media page.
 * `badge` (e.g. a rating) shows in the hover pill beside the year.
 */
export function MediaTile({ media, children, eager = false, showType = true, badge = null, style }) {
  const pill = [badge, media.year].filter(Boolean);
  return (
    <div className="media-tile min-w-0" data-type={media.type} style={style}>
      <PosterLink to={`/media/${media.mediaKey}`} className="block rounded-[10px] focus-visible:outline-offset-4">
        <span className="media-tile-frame block overflow-hidden rounded-[10px] border border-white/10">
          <span className="media-tile-img block">
            <Poster src={media.posterUrl} title={media.title} type={media.type} eager={eager} />
          </span>
          {pill.length > 0 && (
            <span aria-hidden="true" className="tile-badge absolute right-2 top-2 z-[3] rounded-full bg-canvas/85 px-2 py-0.5 font-mono text-[11px] tabular-nums text-ink backdrop-blur">
              {pill.join(' · ')}
            </span>
          )}
        </span>
        <span className="mt-2 block truncate text-sm font-medium">{media.title}</span>
      </PosterLink>
      {(showType || media.year) && (
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
          {showType && <TypeTag type={media.type} />}
          {media.year && <span className="tabular-nums">{media.year}</span>}
        </span>
      )}
      {children}
    </div>
  );
}
