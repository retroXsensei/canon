import { useState } from 'react';

const FALLBACK = { GAME: '/assets/fallback-game.png', MOVIE: '/assets/fallback-movie.png', TV: '/assets/fallback-tv.png' };
const TINT = { GAME: '#3d5216', MOVIE: '#5c2414', TV: '#16465d' };
const SIZE = { poster: { width: 300, height: 450, aspect: 'aspect-[2/3]' }, backdrop: { width: 1280, height: 720, aspect: 'aspect-video' } };

const initials = (title = '') =>
  title
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

/**
 * The only component that renders media art (CONSTRAINTS R3). Never a broken slot:
 * remote art → the type's local fallback (/assets/fallback-*.png) → an inline SVG with initials (no network at all).
 * @param {{ src?: string|null, title: string, type: 'GAME'|'MOVIE'|'TV', variant?: 'poster'|'backdrop', eager?: boolean, className?: string, decorative?: boolean }} props
 */
export function Poster({ src, title, type, variant = 'poster', eager = false, className = '', decorative = variant === 'backdrop' }) {
  const [failed, setFailed] = useState({ remote: /** @type {string|null} */ (null), local: false });
  const size = SIZE[variant];
  const useRemote = Boolean(src) && failed.remote !== src;
  const url = useRemote ? src : failed.local ? null : (FALLBACK[type] ?? FALLBACK.MOVIE);
  const alt = decorative ? '' : `${title} ${variant}`;
  const box = `relative block overflow-hidden bg-raised ${size.aspect} ${className}`;

  if (!url) {
    return (
      <span data-poster className={box} role={decorative ? undefined : 'img'} aria-label={decorative ? undefined : alt} aria-hidden={decorative || undefined}>
        <svg viewBox="0 0 200 300" preserveAspectRatio="xMidYMid slice" className="size-full" aria-hidden="true">
          <rect width="200" height="300" fill={TINT[type] ?? '#1d222b'} />
          <text x="100" y="165" textAnchor="middle" fill="#eef0f3" fontSize="64" fontFamily="Host Grotesk, sans-serif" fontWeight="500">
            {initials(title)}
          </text>
        </svg>
      </span>
    );
  }

  return (
    <span data-poster className={box}>
      <img
        src={url}
        alt={alt}
        width={size.width}
        height={size.height}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={eager ? 'high' : undefined}
        onError={() => setFailed((f) => (useRemote ? { ...f, remote: src } : { ...f, local: true }))}
        className="size-full object-cover"
      />
      {!useRemote && !decorative && (
        // The generic fallback art says nothing about the title, so name it on top.
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-2 pt-8 text-xs font-medium leading-tight text-ink">
          {title}
        </span>
      )}
    </span>
  );
}
