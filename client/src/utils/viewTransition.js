// Shared-element poster morph between a card and the media page (SPEC §5.2), on the native View Transitions API.
import { useCallback } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router';

export const MORPH_NAME = 'canon-poster-morph';
// The old page stays frozen on screen while we wait, so these are caps, not targets (a local answer takes ~50 ms).
const HERO_WAIT_MS = 700;
const CARD_WAIT_MS = 250;
const HERO = '[data-media-hero]';

export const canTransition = () => typeof document.startViewTransition === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The poster a link stands for: inside the link itself, else in the card around it. */
export const posterOf = (link) => link?.querySelector('[data-poster]') ?? link?.closest('li, aside, [data-poster-card]')?.querySelector('[data-poster]') ?? null;

/** Resolves with find()'s first truthy result as the DOM changes, or null after `ms`. */
function until(find, ms) {
  return new Promise((resolve) => {
    const found = find();
    if (found) return resolve(found);
    const done = (value) => {
      watch.disconnect();
      clearTimeout(timer);
      resolve(value);
    };
    const watch = new window.MutationObserver(() => {
      const value = find();
      if (value) done(value);
    });
    watch.observe(document.body, { childList: true, subtree: true });
    const timer = setTimeout(() => done(null), ms);
  });
}

const onScreen = (el) => {
  const b = el.getBoundingClientRect();
  return b.width > 0 && b.bottom > 0 && b.right > 0 && b.top < window.innerHeight && b.left < window.innerWidth;
};
const findCard = (href) =>
  [...document.querySelectorAll('a[href]')]
    .filter((a) => a.getAttribute('href') === href)
    .map(posterOf)
    .find((poster) => poster && onScreen(poster));

const here = () => window.location.pathname + window.location.search;
let departure = { from: '', scrollY: 0 };

/** Going back: wait for the media page to leave, put the scroll back where it was, then look for the card we came from. */
async function findReturnCard(href) {
  if (!(await until(() => !document.querySelector(HERO), HERO_WAIT_MS))) return null;
  return until(() => {
    if (departure.from === here()) window.scrollTo(0, departure.scrollY);
    return findCard(href);
  }, CARD_WAIT_MS);
}

/**
 * Runs `go` (a router navigation) inside a view transition. `canon-poster-morph` is on at most one element at any
 * moment: a duplicate makes the browser abort the transition.
 * @param {string|number} to a path, or a history delta such as -1 @param {() => void} go @param {Element|null} link the clicked card link
 */
export async function morphTo(to, go, link = null) {
  const href = window.location.pathname;
  // The media page's hero already carries the name, so a card clicked there must not take it too.
  const source = document.querySelector(HERO) ? null : posterOf(link);
  let target = null;
  const toMedia = typeof to === 'string' && to.startsWith('/media/');
  if (toMedia) departure = { from: here(), scrollY: window.scrollY };
  source?.style.setProperty('view-transition-name', MORPH_NAME);
  const transition = document.startViewTransition(async () => {
    source?.style.removeProperty('view-transition-name'); // the old state is captured by now
    flushSync(go);
    // BrowserRouter wraps its state in startTransition, which flushSync cannot force, and pages are lazy and fetch their data:
    // without waiting, the browser would capture the old page as the new one.
    if (toMedia) {
      await until(() => document.querySelector(`[data-media-hero="${window.CSS.escape(to.slice('/media/'.length))}"]`), HERO_WAIT_MS);
      window.scrollTo(0, 0); // the hero is the landing spot, and BrowserRouter keeps the old scroll position
    } else {
      target = await findReturnCard(href);
      target?.style.setProperty('view-transition-name', MORPH_NAME);
    }
  });
  await Promise.allSettled([transition.ready, transition.finished, transition.updateCallbackDone]); // a skipped transition is not an error
  target?.style.removeProperty('view-transition-name');
}

/** navigate() with the poster morph where the browser supports it; a plain navigate() everywhere else. */
export function useTransitionNavigate() {
  const navigate = useNavigate();
  return useCallback(
    /** @param {string|number} to @param {Element|null} [link] the clicked card link */
    (to, link) => {
      if (canTransition()) morphTo(to, () => navigate(to), link);
      else navigate(to);
    },
    [navigate],
  );
}
