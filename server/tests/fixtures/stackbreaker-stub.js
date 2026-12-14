// Stands in for the STACKBREAKER C++ server in tests, so the real .exe is never launched.
// `crash`: print to stderr and exit at once. `mute`: listen but never answer. Otherwise answer every request with { ok: true }.
import http from 'node:http';

const mode = process.argv[2];
if (mode === 'crash') {
  process.stderr.write('boom: engine data missing\n');
  process.exit(3);
}
http
  .createServer((req, res) => {
    if (mode === 'mute') return;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: true, url: req.url }));
  })
  .listen(Number(process.env.STACKBREAKER_PORT), '127.0.0.1');
