import { useState } from 'react';

/**
 * The only component that renders user images (CONSTRAINTS R3); falls back to initials.
 * @param {{ user: { username: string, displayName?: string, avatarUrl?: string|null }, size?: number }} props
 */
export function Avatar({ user, size = 40 }) {
  const [broken, setBroken] = useState(/** @type {string|null} */ (null));
  const name = user.displayName || user.username;
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) };
  if (user.avatarUrl && broken !== user.avatarUrl) {
    return (
      <img
        src={user.avatarUrl}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        onError={() => setBroken(user.avatarUrl)}
        className="shrink-0 rounded-full object-cover"
        style={style}
      />
    );
  }
  return (
    <span aria-hidden="true" className="inline-grid shrink-0 place-items-center rounded-full border border-line-strong bg-raised font-medium text-ink-2" style={style}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
