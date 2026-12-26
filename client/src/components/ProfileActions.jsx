import { useState } from 'react';
import { Link } from 'react-router';
import { api, downloadFile } from '../lib/api.js';
import { downloadTasteCard } from '../utils/tasteCardCanvas.js';

/** Compact action bar for the Profile header: Taste Card PNG (any logged profile), Co-Op Match (other users), and JSON/CSV (owner only). */
export function ProfileActions({ profile, stats, isMe, archetype = null }) {
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState(null);
  const totalLogged = Object.values(profile.counts ?? {}).reduce((n, c) => n + (c.logged ?? 0), 0);

  if (totalLogged < 1 && isMe === false) {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link to={`/coop?partner=${encodeURIComponent(profile.username)}`} className="btn btn-ghost text-sm">
          Co-Op Match
        </Link>
      </div>
    );
  }

  async function handleTasteCard() {
    setBusy('card');
    setNotice(null);
    try {
      const [logsRes, statsRes] = await Promise.all([
        api(`/users/${encodeURIComponent(profile.username)}/logs?pageSize=50&sort=rating`),
        stats ? Promise.resolve(stats) : api(`/users/${encodeURIComponent(profile.username)}/stats`),
      ]);
      const { filename } = await downloadTasteCard({ profile, stats: statsRes, logs: logsRes.data ?? [], archetype });
      setNotice({ tone: 'ok', text: `Saved ${filename}` });
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'Could not generate taste card.' });
    } finally {
      setBusy(null);
    }
  }

  async function handleExport(format) {
    setBusy(format);
    setNotice(null);
    try {
      const filename = `canon-logs.${format}`;
      await downloadFile(`/logs/export?format=${format}`, filename);
      setNotice({ tone: 'ok', text: `Downloaded ${filename}` });
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || `Could not export ${format.toUpperCase()}.` });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Profile export actions">
        {totalLogged >= 1 && (
          <button
            type="button"
            className="btn btn-primary text-sm"
            disabled={busy !== null}
            aria-busy={busy === 'card'}
            onClick={handleTasteCard}
          >
            {busy === 'card' ? 'Generating card…' : 'Download Taste Card (PNG)'}
          </button>
        )}
        {!isMe && (
          <Link to={`/coop?partner=${encodeURIComponent(profile.username)}`} className="btn btn-ghost text-sm">
            Co-Op Match
          </Link>
        )}
        {isMe && (
          <>
            <button
              type="button"
              className="btn btn-ghost text-sm"
              disabled={busy !== null}
              aria-busy={busy === 'json'}
              onClick={() => handleExport('json')}
            >
              {busy === 'json' ? 'Exporting…' : 'Export JSON'}
            </button>
            <button
              type="button"
              className="btn btn-ghost text-sm"
              disabled={busy !== null}
              aria-busy={busy === 'csv'}
              onClick={() => handleExport('csv')}
            >
              {busy === 'csv' ? 'Exporting…' : 'Export CSV'}
            </button>
          </>
        )}
      </div>
      {notice && (
        <p role={notice.tone === 'error' ? 'alert' : 'status'} className={`text-sm ${notice.tone === 'error' ? 'text-danger' : 'text-ok'}`}>
          {notice.text}
        </p>
      )}
    </div>
  );
}
