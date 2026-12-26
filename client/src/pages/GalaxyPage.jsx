import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence } from 'motion/react';
import { useAuth } from '../lib/AuthContext.jsx';
import { useApi } from '../lib/useApi.js';
import { buildGalaxy, matchNodes } from '../utils/galaxyLayout.js';
import { createGalaxyEngine } from '../utils/galaxyEngine.js';
import { GalaxyHud } from '../components/GalaxyHud.jsx';
import { GalaxyInspector } from '../components/GalaxyInspector.jsx';
import { ErrorState } from '../components/States.jsx';

const SHEET = '(max-width: 768px)';
const HEADER_PX = 64;
const watchSheet = (notify) => {
  const query = window.matchMedia(SHEET);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
};
const isSheet = () => window.matchMedia(SHEET).matches;
const screenAspect = () => Math.min(2, Math.max(0.6, window.innerWidth / Math.max(1, window.innerHeight - HEADER_PX)));

function StarMap({ graph }) {
  const { user } = useAuth();
  const [view, setView] = useState({ filter: 'ALL', query: '' });
  const [target, setTarget] = useState({ id: /** @type {string|null} */ (null), visit: 0 }); // `visit` lets the same star be flown to again
  const sheet = useSyncExternalStore(watchSheet, isSheet);
  const canvas = useRef(/** @type {HTMLCanvasElement|null} */ (null));
  const engine = useRef(/** @type {ReturnType<typeof createGalaxyEngine>|null} */ (null));
  const card = useRef(/** @type {HTMLElement|null} */ (null));
  const heading = useRef(/** @type {HTMLElement|null} */ (null));
  const galaxy = useMemo(() => buildGalaxy(graph, screenAspect()), [graph]);
  const matches = useMemo(() => matchNodes(galaxy, view), [galaxy, view]);
  const selected = galaxy.byId.get(target.id) ?? null;

  const goTo = useCallback((id) => setTarget((t) => ({ id, visit: t.visit + 1 })), []);
  // Picked from a list or a chip: the reader follows the camera into the card.
  const goToAndRead = (id) => {
    goTo(id);
    window.requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  };
  const close = useCallback(() => {
    const hadFocus = card.current?.contains(document.activeElement);
    goTo(null);
    if (hadFocus) document.querySelector('[role="combobox"]')?.focus();
  }, [goTo]);

  useEffect(() => {
    engine.current = createGalaxyEngine(canvas.current, galaxy, { onPick: goTo });
    return () => engine.current.destroy();
  }, [galaxy, goTo]);

  useEffect(() => engine.current.setMatches(matches), [matches]);

  useEffect(() => {
    const box = target.id ? card.current?.getBoundingClientRect() : null;
    engine.current.setInsets({ right: box && !sheet ? box.width + 20 : 0, bottom: box && sheet ? box.height : 0, top: !box ? 0 : sheet ? 120 : 100 });
    engine.current.select(target.id);
    if (target.id) engine.current.flyTo(target.id);
  }, [target, sheet, galaxy]);

  useEffect(() => {
    if (!target.id) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[role="dialog"][aria-modal="true"]')) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target.id, close]);

  return (
    <>
      <canvas
        ref={canvas}
        role="img"
        aria-label={`Star map of ${galaxy.stars.length} titles around ${galaxy.suns.length} franchise suns. Use the galaxy search to pick a star with the keyboard.`}
        className="absolute inset-0 size-full touch-none cursor-grab"
      />
      <GalaxyHud
        view={view}
        onView={setView}
        matches={matches}
        total={galaxy.nodes.length}
        signedIn={Boolean(user)}
        cardOpen={Boolean(selected)}
        onPick={goToAndRead}
        onZoom={(factor) => engine.current.zoomBy(factor)}
        onReset={() => {
          goTo(null);
          engine.current.reset();
        }}
      />
      <AnimatePresence>{selected && <GalaxyInspector key="card" node={selected} sheet={sheet} cardRef={card} headingRef={heading} onPick={goToAndRead} onClose={close} />}</AnimatePresence>
    </>
  );
}

export default function GalaxyPage() {
  const { data, error, reload } = useApi('/galaxy');
  return (
    <section aria-labelledby="galaxy-title" className="galaxy-sky relative overflow-hidden">
      <h1 id="galaxy-title" className="sr-only">
        Canon Constellation
      </h1>
      {error ? (
        <div className="wrap py-12">
          <ErrorState error={error} onRetry={reload} />
        </div>
      ) : data ? (
        <StarMap graph={data} />
      ) : (
        <p role="status" className="grid h-full place-items-center text-ink-2">
          Charting the sky…
        </p>
      )}
    </section>
  );
}
