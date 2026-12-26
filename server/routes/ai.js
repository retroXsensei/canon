// Ask Canon (SPEC §7.13): local-AI status and grounded discovery.
import { Router } from 'express';
import { validateAiAsk, validateAiCompare, validateAiCoop, validateAiDiscover, validateFranchiseGuide } from '../../shared/validation.js';
import { ApiError } from '../lib/errors.js';
import { warmOllama } from '../services/ollamaClient.js';
import { modelCapabilities } from '../services/ollamaStream.js';
import { resolveProfile } from '../services/aiProfile.js';
import { ask } from '../services/aiAgent.js';
import { compare } from '../services/aiCompare.js';
import { coopMatch } from '../services/aiCoop.js';
import { discover } from '../services/aiDiscover.js';
import { franchiseGuide } from '../services/aiFranchiseGuide.js';
import { tasteDna } from '../services/aiTasteDna.js';

/** Aborts when the client goes away, so a closed tab or a new question stops the Ollama job instead of finishing it for nobody. */
function goneSignal(req, res) {
  const gone = new AbortController();
  // The client may already be gone (StrictMode's first request dies during the session lookup): `close` has fired.
  if (req.socket.destroyed) gone.abort();
  else res.on('close', () => !res.writableFinished && gone.abort());
  return gone.signal;
}

/** Runs a service that reports through `emit` and writes each event as an SSE frame. Headers go out with the first event. */
async function streamEvents(req, res, run) {
  const signal = goneSignal(req, res);
  const emit = (event, data) => {
    if (signal.aborted) return;
    if (!res.headersSent) res.set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  try {
    await run({ signal, emit });
  } catch (err) {
    if (!res.headersSent) throw err; // nothing sent yet: the normal JSON error shape
    console.error(err);
    emit('error', { code: 'INTERNAL', message: 'Something went wrong' });
  }
  res.end();
}

const valid = ({ value, errors }, message) => {
  if (errors) throw new ApiError(400, 'BAD_REQUEST', message, { fields: errors });
  return value;
};

export function aiRouter({ aiLimiter }) {
  const router = Router();

  router.get('/status', async (req, res) => {
    const { ollama } = req.app.locals.config;
    const { available, profile, reason, ollama: chosen } = await resolveProfile(ollama);
    const canThink = available && (await modelCapabilities(chosen)).thinking;
    // /explore asks for status on load: start loading the model so the first question doesn't wait on it.
    if (available) void warmOllama(chosen, profile.keepAlive);
    res.json({ available, provider: available ? 'ollama' : 'fallback', model: chosen.url ? chosen.model : null, canThink, profile: profile.name, profileReason: reason });
  });

  router.post('/discover', aiLimiter, async (req, res) => {
    const value = valid(validateAiDiscover(req.body), 'Describe what you want in 3–240 characters');
    const { ollama, offlineMode } = req.app.locals.config;
    // Taste mode needs a session; logged out it is simply ignored.
    res.json(await discover({ ...value, userId: req.session.userId ?? null }, { ollama, offlineMode, signal: goneSignal(req, res) }));
  });

  router.post('/ask', aiLimiter, async (req, res) => {
    const value = valid(validateAiAsk(req.body), 'Describe what you want in 3–240 characters');
    const { ollama } = req.app.locals.config;
    await streamEvents(req, res, (ctx) => ask({ ...value, userId: req.session.userId ?? null }, { ollama, ...ctx }));
  });

  router.post('/franchise-guide/:slug', aiLimiter, async (req, res) => {
    const { focus } = valid(validateFranchiseGuide(req.body), 'Pick all, game, movie or tv');
    const { ollama } = req.app.locals.config;
    res.json(await franchiseGuide({ slug: String(req.params.slug), focus }, { ollama, signal: goneSignal(req, res) }));
  });

  router.post('/compare', aiLimiter, async (req, res) => {
    const value = valid(validateAiCompare(req.body), 'Pick two or three different titles to compare');
    const { ollama } = req.app.locals.config;
    await streamEvents(req, res, (ctx) => compare({ ...value, userId: req.session.userId ?? null }, { ollama, ...ctx }));
  });

  router.post('/coop-match', aiLimiter, async (req, res) => {
    const value = valid(validateAiCoop(req.body), 'Pick two different Canon users to match');
    const { ollama } = req.app.locals.config;
    res.json(await coopMatch(value, { ollama, signal: goneSignal(req, res) }));
  });

  router.post('/taste-dna/:username', aiLimiter, async (req, res) => {
    const { ollama } = req.app.locals.config;
    res.json(await tasteDna({ username: String(req.params.username) }, { ollama, signal: goneSignal(req, res) }));
  });

  return router;
}
