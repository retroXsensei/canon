// Galaxy camera (SPEC §7.15): where the sky is viewed from. It writes view.cam, which the engine and the renderer read.

const MAX_ZOOM = 5;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Camera: damped zoom around an anchor, inertia, and eased flights that track a moving star. */
export function createCamera(galaxy, view) {
  const cam = view.cam;
  let zoomGoal = 1;
  let anchor = null;
  let flight = null;
  const inertia = { x: 0, y: 0 };
  const insets = { top: 0, right: 0, bottom: 0, left: 0 };
  const fit = () => Math.min(view.w / galaxy.halfWidth, view.h / galaxy.halfHeight) * 0.485;
  // On a phone the whole sky would be too small to read, so it opens closer and pans.
  const homeZoom = () => Math.max(fit(), 0.5);
  const minZoom = () => Math.min(fit(), 0.5) * 0.75;

  const camera = {
    atHome: true,
    insets,
    stop() {
      flight = null;
      anchor = null;
      zoomGoal = cam.z;
      inertia.x = 0;
      inertia.y = 0;
    },
    pan(dx, dy) {
      camera.atHome = false;
      cam.x -= dx / cam.z;
      cam.y -= dy / cam.z;
    },
    glide(vx, vy) {
      if (view.calm) return;
      inertia.x = vx;
      inertia.y = vy;
    },
    zoomAt(factor, x = view.w / 2, y = view.h / 2, instant = false) {
      if (flight) camera.stop();
      camera.atHome = false;
      zoomGoal = clamp(zoomGoal * factor, minZoom(), MAX_ZOOM);
      anchor = { x, y, wx: cam.x + (x - view.w / 2) / cam.z, wy: cam.y + (y - view.h / 2) / cam.z };
      if (instant) camera.settleZoom(1);
    },
    settleZoom(share) {
      cam.z *= (zoomGoal / cam.z) ** share;
      cam.x = anchor.wx - (anchor.x - view.w / 2) / cam.z;
      cam.y = anchor.wy - (anchor.y - view.h / 2) / cam.z;
    },
    flyTo(target, zoom, seconds) {
      camera.stop();
      const far = Math.hypot(target.x - cam.x, target.y - cam.y) * cam.z;
      flight = { from: { ...cam }, target, zoom, t: 0, seconds: view.calm ? 0 : (seconds ?? clamp(0.7 + far / 3500, 0.7, 1.4)), dip: Math.min(0.35, far / 4000) };
    },
    focus(node) {
      camera.atHome = false;
      const free = Math.min(view.w - insets.left - insets.right, view.h - insets.top - insets.bottom);
      camera.flyTo(node, node.kind === 'hub' ? clamp(free / (node.cluster.radius * 2.5), 0.6, 2.2) : clamp(cam.z, 1.6, 2.6));
    },
    home(seconds) {
      camera.flyTo({ x: 0, y: 0, home: true }, homeZoom(), seconds);
      camera.atHome = true;
    },
    snapHome() {
      Object.assign(cam, { x: 0, y: 0, z: homeZoom() });
      zoomGoal = cam.z;
    },
    fly(dt) {
      flight.t = flight.seconds ? Math.min(1, flight.t + dt / flight.seconds) : 1;
      const e = ease(flight.t);
      const { from, target, zoom } = flight;
      const inset = target.home ? { x: 0, y: 0 } : { x: (insets.left - insets.right) / 2 / zoom, y: (insets.top - insets.bottom) / 2 / zoom };
      cam.z = Math.exp(Math.log(from.z) + (Math.log(zoom) - Math.log(from.z)) * e - Math.sin(Math.PI * e) * flight.dip);
      cam.x = from.x + (target.x - inset.x - from.x) * e;
      cam.y = from.y + (target.y - inset.y - from.y) * e;
      zoomGoal = cam.z;
      if (flight.t >= 1) flight = null;
    },
    update(dt) {
      if (flight) camera.fly(dt);
      else if (anchor) {
        camera.settleZoom(view.calm ? 1 : 1 - Math.exp(-dt * 11));
        if (Math.abs(Math.log(zoomGoal / cam.z)) < 0.0005) anchor = null;
      } else if (inertia.x || inertia.y) {
        camera.pan(inertia.x * dt, inertia.y * dt);
        const keep = Math.exp(-dt * 4.2);
        inertia.x *= keep;
        inertia.y *= keep;
        if (Math.hypot(inertia.x, inertia.y) < 4) camera.glide(0, 0);
      }
      cam.x = clamp(cam.x, -galaxy.halfWidth * 1.15, galaxy.halfWidth * 1.15);
      cam.y = clamp(cam.y, -galaxy.halfHeight * 1.15, galaxy.halfHeight * 1.15);
    },
  };
  return camera;
}
