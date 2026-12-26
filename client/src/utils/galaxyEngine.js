// Galaxy engine (SPEC §7.15): spring physics and pointer input for the /galaxy canvas. The camera lives in galaxyCamera.js, drawing in galaxyRender.js.
import { createCamera } from './galaxyCamera.js';
import { hash01 } from './galaxyLayout.js';
import { createRenderer, screenRadius } from './galaxyRender.js';

const SPRING = { item: { k: 70, c: 6.5 }, hub: { k: 42, c: 6 } };
const CELL = 40; // collision grid; larger than any sun + star contact distance
const PENTATONIC = [0, 3, 5, 7, 10];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Hz for the canon:sfx event: suns ring low, arcade titles in the middle, the other stars high. */
export function pitchOf(node) {
  const [base, span] = node.kind === 'hub' ? [0, 5] : node.playable ? [5, 5] : [10, 11];
  const step = base + Math.floor(hash01(node.id) * span);
  return Math.round(110 * 2 ** (Math.floor(step / 5) + PENTATONIC[step % 5] / 12));
}

/** Pushes touching nodes apart. A spatial grid keeps it O(n) instead of all pairs. */
function collide(nodes, held) {
  const grid = new Map();
  for (const n of nodes) {
    const cx = Math.floor(n.x / CELL);
    const cy = Math.floor(n.y / CELL);
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gy = cy - 1; gy <= cy + 1; gy++) {
        for (const o of grid.get(gx * 73856 + gy) ?? []) {
          const dx = n.x - o.x || 0.01;
          const dy = n.y - o.y;
          const min = n.r + o.r + 5;
          const d2 = dx * dx + dy * dy;
          if (d2 >= min * min) continue;
          const d = Math.sqrt(d2);
          const push = ((min - d) / d) * 0.5;
          if (n !== held) {
            n.x += dx * push;
            n.y += dy * push;
          }
          if (o !== held) {
            o.x -= dx * push;
            o.y -= dy * push;
          }
        }
      }
    }
    const key = cx * 73856 + cy;
    const cell = grid.get(key);
    if (cell) cell.push(n);
    else grid.set(key, [n]);
  }
}

/** Where a node wants to be right now: its orbit slot, turned and stretched by its cluster's slow breathing. */
function restPoint(n, time, calm, out) {
  const c = n.cluster;
  const size = calm ? 0.3 : 1;
  const t = calm ? time * 0.4 : time;
  if (n.kind === 'hub') {
    out.x = c.x + Math.sin(t * 0.3 + n.phase) * 4 * size;
    out.y = c.y + Math.cos(t * 0.24 + n.phase) * 4 * size;
    return;
  }
  const turn = Math.sin(t * 0.11 + c.phase) * 0.07 * size;
  const breath = 1 + Math.sin(t * 0.42 + c.phase) * 0.02 * size;
  const cos = Math.cos(turn) * breath;
  const sin = Math.sin(turn) * breath;
  out.x = (c.hub ? c.hub.x : c.x) + n.ox * cos - n.oy * sin + Math.sin(t * 0.7 + n.phase) * 1.6 * size;
  out.y = (c.hub ? c.hub.y : c.y) + n.ox * sin + n.oy * cos + Math.cos(t * 0.6 + n.phase) * 1.6 * size;
}

/**
 * One physics step. Every star springs to its orbit slot; a held star follows the pointer, tugs its sun and leans its neighbours.
 * @param {{ nodes: any[] }} galaxy @param {number} dt seconds, at most 1/30
 * @param {{ time: number, calm?: boolean, drag?: { node: any, x: number, y: number }|null, cursor?: { x: number, y: number, reach: number }|null }} forces
 */
export function stepPhysics(galaxy, dt, { time, calm = false, drag = null, cursor = null }) {
  const rest = { x: 0, y: 0 };
  const pull = { x: 0, y: 0 };
  const held = drag?.node ?? null;
  if (held) {
    const follow = 1 - Math.exp(-dt * 24);
    const dx = (drag.x - held.x) * follow;
    const dy = (drag.y - held.y) * follow;
    held.x += dx;
    held.y += dy;
    held.vx = clamp(dx / dt, -900, 900);
    held.vy = clamp(dy / dt, -900, 900);
    restPoint(held, time, calm, rest);
    pull.x = held.x - rest.x;
    pull.y = held.y - rest.y;
  }
  for (const n of galaxy.nodes) {
    if (n === held) continue;
    restPoint(n, time, calm, rest);
    const flex = !held || held.kind === 'hub' ? 0 : held.cluster.hub === n ? 0.28 : held.kin.includes(n) ? 0.14 : 0;
    rest.x += pull.x * flex;
    rest.y += pull.y * flex;
    if (cursor && n.kind === 'item') {
      const dx = cursor.x - n.x;
      const dy = cursor.y - n.y;
      const d = Math.hypot(dx, dy);
      if (d < cursor.reach && d > 1) {
        const lean = ((1 - d / cursor.reach) * Math.min(d, cursor.reach * 0.12)) / d;
        rest.x += dx * lean;
        rest.y += dy * lean;
      }
    }
    const { k, c } = SPRING[n.kind];
    n.vx += ((rest.x - n.x) * k - n.vx * c) * dt;
    n.vy += ((rest.y - n.y) * k - n.vy * c) * dt;
    n.x += n.vx * dt;
    n.y += n.vy * dt;
  }
  collide(galaxy.nodes, held);
}

/** How brightly each node connected to `focus` stays lit. */
function relatives(focus) {
  const lit = new Map();
  if (focus.kind === 'hub') focus.members.forEach((n) => lit.set(n, 1));
  else {
    focus.hubs.forEach((h) => h.members.forEach((n) => lit.set(n, 0.55)));
    focus.kin.forEach((n) => lit.set(n, 1));
    focus.hubs.forEach((h) => lit.set(h, 1));
  }
  return lit.set(focus, 1);
}

/** Mouse, touch and pen: hover, click, drag a star, pan with inertia, pinch and wheel zoom. */
function bindPointer(canvas, { view, camera, hitTest, setHover, onPick, signal }) {
  const pointers = new Map();
  let press = null;
  const at = (e) => {
    const box = canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  };
  const on = (type, fn, options) => canvas.addEventListener(type, fn, { signal, ...options });

  on('pointerdown', (e) => {
    if (e.button) return;
    canvas.setPointerCapture(e.pointerId);
    const p = at(e);
    pointers.set(e.pointerId, p);
    camera.stop();
    view.drag = null;
    press = pointers.size === 1 ? { ...p, node: hitTest(p, e.pointerType), moved: false, vx: 0, vy: 0, at: e.timeStamp } : null;
  });
  on('pointermove', (e) => {
    const p = at(e);
    const last = pointers.get(e.pointerId);
    if (!last) {
      view.pointer = e.pointerType === 'touch' ? null : p;
      if (view.pointer) setHover(hitTest(p, e.pointerType));
      return;
    }
    if (pointers.size === 2) {
      const before = spread();
      pointers.set(e.pointerId, p);
      const now = spread();
      camera.pan(now.x - before.x, now.y - before.y);
      camera.zoomAt(now.d / before.d, now.x, now.y, true);
      return;
    }
    pointers.set(e.pointerId, p);
    if (!press) return;
    if (!press.moved && Math.hypot(p.x - press.x, p.y - press.y) < (e.pointerType === 'touch' ? 9 : 5)) return;
    press.moved = true;
    canvas.style.cursor = 'grabbing';
    if (press.node) view.drag = { node: press.node, sx: p.x, sy: p.y };
    else {
      camera.pan(p.x - last.x, p.y - last.y);
      const dt = Math.max(1, e.timeStamp - press.at) / 1000;
      press.vx = press.vx * 0.6 + ((p.x - last.x) / dt) * 0.4;
      press.vy = press.vy * 0.6 + ((p.y - last.y) / dt) * 0.4;
    }
    press.at = e.timeStamp;
  });
  const release = (e) => {
    if (!pointers.delete(e.pointerId)) return;
    if (press && e.type === 'pointerup') {
      if (!press.moved) onPick(press.node);
      else if (!press.node && e.timeStamp - press.at < 60) camera.glide(clamp(press.vx, -2600, 2600), clamp(press.vy, -2600, 2600));
    }
    press = null;
    view.drag = null;
    canvas.style.cursor = view.hover ? 'pointer' : 'grab';
  };
  on('pointerup', release);
  on('pointercancel', release);
  on('pointerleave', () => {
    if (pointers.size) return;
    view.pointer = null;
    setHover(null);
  });
  on(
    'wheel',
    (e) => {
      e.preventDefault();
      const p = at(e);
      const pixels = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? view.h : 1);
      camera.zoomAt(Math.exp(-clamp(pixels, -240, 240) * (e.ctrlKey ? 0.01 : 0.0018)), p.x, p.y);
    },
    { passive: false },
  );
}

/**
 * Runs the galaxy on a canvas until destroy().
 * @param {HTMLCanvasElement} canvas @param {ReturnType<import('./galaxyLayout.js').buildGalaxy>} galaxy
 * @param {{ onPick: (id: string|null) => void }} handlers called when a star, a sun or empty sky is clicked
 */
export function createGalaxyEngine(canvas, galaxy, { onPick }) {
  const stop = new AbortController();
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const view = { w: 1, h: 1, dpr: 1, cam: { x: 0, y: 0, z: 1 }, time: 0, calm: motion.matches, hover: null, selected: null, drag: null, pointer: null, haze: 1, hazeGoal: 1 };
  const camera = createCamera(galaxy, view);
  const draw = createRenderer(canvas);
  let matches = new Set(galaxy.nodes);
  let raf = 0;
  let last = 0;

  const pluck = (source, node) => window.dispatchEvent(new window.CustomEvent('canon:sfx', { detail: { type: 'starPluck', pitch: pitchOf(node), source } }));
  const toWorld = (p) => ({ x: view.cam.x + (p.x - view.w / 2) / view.cam.z, y: view.cam.y + (p.y - view.h / 2) / view.cam.z });

  function relight() {
    const focus = view.selected ?? view.hover;
    const near = focus && relatives(focus);
    if (near && view.hover) relatives(view.hover).forEach((v, n) => near.set(n, Math.max(v, near.get(n) ?? 0)));
    for (const n of galaxy.nodes) {
      const base = matches.has(n) ? 1 : 0.12;
      n.litTarget = !near ? base : Math.max(near.get(n) ?? 0, base * (view.selected ? 0.3 : 0.6));
    }
    view.hazeGoal = near || matches.size < galaxy.nodes.length ? 0.25 : 1;
  }
  function setHover(node) {
    if (node === view.hover) return;
    view.hover = node;
    canvas.style.cursor = node ? 'pointer' : 'grab';
    if (node) pluck('hover', node);
    relight();
  }
  function hitTest(p, pointerType) {
    const w = toWorld(p);
    const slack = pointerType === 'touch' ? 20 : 9;
    let best = null;
    let bestGap = Infinity;
    for (const n of galaxy.nodes) {
      const gap = Math.hypot(n.x - w.x, n.y - w.y) * view.cam.z - screenRadius(n, view.cam.z);
      if (gap < slack && gap < bestGap) [best, bestGap] = [n, gap];
    }
    return best;
  }
  function resize() {
    view.dpr = window.devicePixelRatio || 1;
    view.w = Math.max(1, canvas.clientWidth);
    view.h = Math.max(1, canvas.clientHeight);
    canvas.width = Math.round(view.w * view.dpr);
    canvas.height = Math.round(view.h * view.dpr);
    if (camera.atHome) camera.snapHome();
  }
  function frame(now) {
    raf = window.requestAnimationFrame(frame);
    const dt = clamp((now - last) / 1000, 0.001, 1 / 30);
    last = now;
    view.time += dt;
    if (view.dpr !== (window.devicePixelRatio || 1)) resize();
    camera.update(dt);
    const cursor = view.pointer && !view.drag && !view.calm ? { ...toWorld(view.pointer), reach: 110 / view.cam.z } : null;
    const drag = view.drag && { node: view.drag.node, ...toWorld({ x: view.drag.sx, y: view.drag.sy }) };
    stepPhysics(galaxy, dt, { time: view.time, calm: view.calm, drag, cursor });
    const fade = 1 - Math.exp(-dt * 8);
    for (const n of galaxy.nodes) n.lit += (n.litTarget - n.lit) * fade;
    view.haze += (view.hazeGoal - view.haze) * fade;
    draw(galaxy, view);
  }

  const sizes = new window.ResizeObserver(resize);
  sizes.observe(canvas);
  motion.addEventListener('change', () => (view.calm = motion.matches), { signal: stop.signal });
  bindPointer(canvas, {
    view,
    camera,
    hitTest,
    setHover,
    signal: stop.signal,
    onPick(node) {
      if (node) pluck('click', node);
      onPick(node?.id ?? null);
    },
  });
  resize();
  if (!view.calm) {
    // Arrival: the sky opens from a small, bright knot while the camera moves in.
    for (const n of galaxy.nodes) {
      n.x = n.cluster.x + n.ox * 0.4;
      n.y = n.cluster.y + n.oy * 0.4;
    }
    view.cam.z *= 0.6;
    camera.home(1.6);
  }
  raf = window.requestAnimationFrame(frame);

  return {
    /** Lights these nodes and dims the rest. */
    setMatches(set) {
      matches = set;
      relight();
    },
    /** Marks a node as selected (or clears it with null) without moving the camera. */
    select(id) {
      view.selected = galaxy.byId.get(id) ?? null;
      relight();
    },
    flyTo(id) {
      const node = galaxy.byId.get(id);
      if (!node) return;
      pluck('warp', node);
      camera.focus(node);
    },
    /** Screen edges covered by panels, so a flight lands in the open part of the sky. */
    setInsets: (insets) => void Object.assign(camera.insets, insets),
    zoomBy: (factor) => camera.zoomAt(factor),
    reset: () => camera.home(),
    destroy() {
      window.cancelAnimationFrame(raf);
      sizes.disconnect();
      stop.abort();
    },
  };
}
