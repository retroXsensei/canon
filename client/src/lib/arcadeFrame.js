// Canon Arcade theater helpers: keep game input inside the game frame and fit each game on a black stage.

const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Spacebar', 'PageUp', 'PageDown']);
const EDITABLE = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/** A plain scroll key (no Ctrl/Alt/Meta shortcut). */
export const isScrollKey = (e) => (SCROLL_KEYS.has(e.key) || e.code === 'Space') && !e.ctrlKey && !e.altKey && !e.metaKey;
const isSpace = (e) => e.key === ' ' || e.key === 'Spacebar' || e.code === 'Space';
const isEditable = (el) => Boolean(el && (EDITABLE.has(el.tagName) || el.isContentEditable));

/**
 * Per-game framing. Default: the iframe fills the stage (the game handles resize itself).
 * - aspect: the iframe keeps this ratio, centred, so a game that assumes its canvas starts at (0,0) keeps exact mouse math.
 * - box: the iframe keeps the game's native CSS size and is scaled as a whole; pointer coordinates stay exact inside it.
 * - css: injected into the game document.
 * - forms: adds allow-forms to the iframe sandbox (no other game gets it).
 */
export const FRAME_QUIRKS = {
  // Its title screen starts a run from a <form> (onSubmit + preventDefault); without allow-forms Chrome never fires submit.
  stackbreaker: { forms: true },
  // 16:9 canvas at width:100%, mouse = clientX / clientWidth: a 16:9 frame removes the overflow and the top-left pinning.
  underrun: { aspect: 16 / 9 },
  // Light full-window board drawn around the centre: a 4:3 frame keeps it a centred panel with black side bars.
  hextris: { aspect: 4 / 3 },
  // Fixed 800×600 playfield + 10 px frame, centred by the game; scaled up to fill the limiting dimension.
  'radius-raid': { box: [820, 620] },
  // Renderer and HUD canvases are sized once at race start with no resize handler: letterbox them to the frame instead.
  hexgl: { css: '#step-4{position:fixed;inset:0}#overlay,#main{position:absolute;inset:0}#step-4 canvas{position:absolute!important;inset:0!important;margin:auto!important;width:100%!important;height:100%!important;object-fit:contain}' },
};

/** Iframe style for a fit quirk inside a W×H stage, or undefined to fill. */
export function fitFrame(quirk, W, H) {
  if (quirk?.aspect) {
    const width = Math.min(W, H * quirk.aspect);
    return { width, height: width / quirk.aspect };
  }
  if (quirk?.box) {
    const [w, h] = quirk.box;
    return { width: w, height: h, transform: `scale(${Math.min(W / w, H / h)})` };
  }
  return undefined;
}

const BLANK = new Set(['rgba(0, 0, 0, 0)', 'transparent', 'rgb(255, 255, 255)']);

/**
 * Prepares a loaded (same-origin) game document: no page scroll or scroll chaining, black instead of a default
 * white page, plus the game's css quirk. Then guards scroll keys in the capture phase: preventDefault only, never
 * stopPropagation, so the game still receives every key. Returns the cleanup.
 * @param {Window} win the iframe's contentWindow
 * @param {{ css?: string } | undefined} quirk
 * @param {() => void} onInput called on any key or pointer press inside the game
 */
export function prepareFrame(win, quirk, onInput) {
  const doc = win.document;
  const style = doc.createElement('style');
  const plain = BLANK.has(win.getComputedStyle(doc.documentElement).backgroundColor) && BLANK.has(win.getComputedStyle(doc.body).backgroundColor);
  // Games that paint their own page colour (Hextris's light board) keep it; only a blank page turns black.
  style.textContent = `html,body{overflow:hidden;overscroll-behavior:none}${plain ? 'html,body{background-color:#000}' : ''}${quirk?.css ?? ''}`;
  doc.head.append(style);

  const onKey = (e) => {
    onInput();
    if (!isScrollKey(e) || isEditable(e.target)) return;
    if (isSpace(e) && e.target?.tagName === 'BUTTON') return; // Space activates an in-game button; it doesn't scroll
    e.preventDefault();
  };
  win.addEventListener('keydown', onKey, { capture: true });
  win.addEventListener('pointerdown', onInput, { capture: true });
  return () => {
    win.removeEventListener('keydown', onKey, { capture: true });
    win.removeEventListener('pointerdown', onInput, { capture: true });
  };
}
