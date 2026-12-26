// Streaming half of the Ollama client (SPEC §7.13): capability lookup and /api/chat with live thinking, tools and JSON output.
import { TextDecoder } from 'node:util';
import { localOllamaOrigin } from './ollamaClient.js';

const SHOW_TIMEOUT_MS = 2000;
/** @type {Map<string, { thinking: boolean, tools: boolean }>} only successful lookups are kept */
const capabilities = new Map();

/**
 * What the installed model really supports, from /api/show. Never throws: unknown means "plain completion".
 * @param {import('./ollamaClient.js').OllamaConfig} cfg
 */
export async function modelCapabilities(cfg) {
  const none = { thinking: false, tools: false };
  if (!cfg?.url) return none;
  const key = `${cfg.url}|${cfg.model}`;
  if (capabilities.has(key)) return capabilities.get(key);
  try {
    const res = await fetch(`${localOllamaOrigin(cfg.url)}/api/show`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: cfg.model }),
      signal: AbortSignal.timeout(SHOW_TIMEOUT_MS),
      redirect: 'error',
    });
    if (!res.ok) return none;
    const list = (await res.json())?.capabilities;
    if (!Array.isArray(list)) return none;
    const caps = { thinking: list.includes('thinking'), tools: list.includes('tools') };
    capabilities.set(key, caps);
    return caps;
  } catch {
    return none;
  }
}

/** Splits an NDJSON body into parsed objects; a broken line is an upstream error, not something to skip. */
async function* ndjson(body) {
  const decoder = new TextDecoder(); // keeps multi-byte characters that straddle two chunks
  let buffer = '';
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) yield JSON.parse(line);
    }
  }
  if (buffer.trim()) yield JSON.parse(buffer);
}

/**
 * One streamed chat turn. Two clocks instead of one: `firstMs` covers the model load and prompt, `idleMs` the gap between
 * tokens, so a slow laptop that is still producing text is never cut off while a hung daemon always is.
 * @param {import('./ollamaClient.js').OllamaConfig} cfg
 * @param {{ messages: object[], think?: boolean, format?: object, tools?: object[], maxTokens: number, numCtx: number, keepAlive: string,
 *   firstMs?: number, idleMs?: number, signal?: AbortSignal, onThinking?: (t: string) => void, onContent?: (t: string) => void }} req
 *   think: undefined for models without the capability (Ollama answers 400 to the flag)
 * @returns {Promise<{ thinking: string, content: string, toolCalls: { name: string, args: object }[], doneReason: string, tokens: number, tokensPerSecond: number|null }>}
 */
export async function chatStream(cfg, req) {
  if (!cfg?.url) throw new Error('Ollama is disabled');
  const watchdog = new AbortController();
  let timer;
  const arm = (ms) => {
    clearTimeout(timer);
    timer = setTimeout(() => watchdog.abort(new Error('Ollama timed out')), ms);
  };
  const out = { thinking: '', content: '', toolCalls: [], doneReason: '', tokens: 0, tokensPerSecond: null };
  arm(req.firstMs ?? cfg.timeoutMs);
  try {
    const res = await fetch(`${localOllamaOrigin(cfg.url)}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: cfg.model,
        messages: req.messages,
        stream: true,
        ...(req.think !== undefined && { think: req.think }),
        ...(req.format && { format: req.format }),
        ...(req.tools && { tools: req.tools }),
        keep_alive: req.keepAlive,
        // repeat_penalty: small models otherwise paste one title's plot into the next title's reason.
        options: { temperature: 0.3, repeat_penalty: 1.12, num_ctx: req.numCtx, num_predict: req.maxTokens },
      }),
      signal: req.signal ? AbortSignal.any([watchdog.signal, req.signal]) : watchdog.signal,
      redirect: 'error',
    });
    if (!res.ok) throw new Error(`Ollama answered ${res.status}`);
    for await (const part of ndjson(res.body)) {
      arm(req.idleMs ?? 15000);
      if (part.error) throw new Error('Ollama reported an error mid-stream');
      const { thinking, content, tool_calls: calls } = part.message ?? {};
      if (thinking) {
        out.thinking += thinking;
        req.onThinking?.(thinking);
      }
      if (content) {
        out.content += content;
        req.onContent?.(content);
      }
      for (const c of calls ?? []) if (typeof c?.function?.name === 'string') out.toolCalls.push({ name: c.function.name, args: c.function.arguments ?? {} });
      if (part.done) {
        out.doneReason = part.done_reason ?? 'stop';
        out.tokens = part.eval_count ?? 0;
        if (part.eval_count > 8 && part.eval_duration > 0) out.tokensPerSecond = part.eval_count / (part.eval_duration / 1e9);
      }
    }
    if (!out.doneReason) throw new Error('Ollama closed the stream early');
    return out;
  } finally {
    clearTimeout(timer);
  }
}
