// One-time setup for Ask Canon's local models (SPEC §7.13). Safe to run again: it only adds what is missing.
// The community qwen3-abliterated build ships without a chat template, so Ollama reports it as "completion" only and refuses
// `think` and `tools`. canon-qwen3:8b is the same weights (no download) with Qwen3's prompt format and parser declared.
import { localOllamaOrigin } from '../server/services/ollamaClient.js';

const BASE = 'huihui_ai/qwen3-abliterated:8b';
const MAIN = 'canon-qwen3:8b';
const ECO = process.env.OLLAMA_ECO_MODEL || 'qwen3:1.7b';
const origin = localOllamaOrigin(process.env.OLLAMA_URL || 'http://127.0.0.1:11434');

const post = (path, body) => fetch(origin + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const say = (line) => process.stdout.write(`${line}\n`);

let names;
try {
  names = (await (await fetch(`${origin}/api/tags`, { signal: AbortSignal.timeout(3000) })).json()).models.map((m) => m.name);
} catch {
  say('Ollama is not running. Start the Ollama app (or `ollama serve`) and run this again.');
  process.exit(1);
}

if (!names.includes(MAIN) && names.includes(BASE)) {
  const res = await post('/api/create', { model: MAIN, from: BASE, renderer: 'qwen3-vl-thinking', parser: 'qwen3-thinking', parameters: { temperature: 0.3, num_ctx: 8192 }, stream: false });
  say(res.ok ? `Built ${MAIN} from ${BASE}` : `Could not build ${MAIN}: ${await res.text()}`);
  if (res.ok) names.push(MAIN);
}
for (const model of [MAIN, ECO]) {
  if (!names.includes(model)) {
    say(`${model}: missing. ${model === ECO ? `Run: ollama pull ${ECO}` : `Run: ollama pull ${BASE}, then this script again`}`);
    continue;
  }
  const { capabilities = [] } = await (await post('/api/show', { model })).json();
  say(`${model}: ${capabilities.join(', ')}`);
}
