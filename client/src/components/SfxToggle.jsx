import { useEffect, useRef, useSyncExternalStore } from 'react';
import { isSfxEnabled, onSfxPlayed, onSfxSetting, setSfxEnabled } from '../utils/soundEngine.js';

const BARS = [0.45, 0.8, 0.6];

/** Navbar speaker: one click mutes or unmutes, and its equalizer bars bounce with every sound that plays. */
export function SfxToggle() {
  const on = useSyncExternalStore(onSfxSetting, isSfxEnabled);
  const bars = useRef(/** @type {SVGGElement|null} */ (null));
  const label = on ? 'Mute sound effects' : 'Enable sound effects';

  useEffect(
    () =>
      onSfxPlayed(() => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        [...(bars.current?.children ?? [])].forEach((bar, i) => {
          const rest = `scaleY(${BARS[i]})`;
          bar.animate([{ transform: rest }, { transform: `scaleY(${1.5 - i * 0.15})` }, { transform: rest }], { duration: 220 + i * 70, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
        });
      }),
    [],
  );

  return (
    <button
      type="button"
      data-sfx="self"
      aria-label={label}
      title={label}
      onClick={() => setSfxEnabled(!on)}
      className={`pressable inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full hover:text-ink ${on ? 'text-ink-2' : 'text-muted'}`}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3.5 9.5v5H7l4.5 3.75V5.75L7 9.5z" fill={on ? 'currentColor' : 'none'} />
        <g ref={bars} opacity={on ? 1 : 0.35}>
          {BARS.map((rest, i) => (
            <path key={rest} d={`M${15 + i * 3} 8v8`} style={{ transform: `scaleY(${rest})`, transformBox: 'fill-box', transformOrigin: 'center' }} />
          ))}
        </g>
        {!on && <path d="M4 4l16 16" />}
      </svg>
    </button>
  );
}
