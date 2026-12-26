import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useApi } from '../lib/useApi.js';
import { TYPES } from '../lib/format.js';
import { Poster } from '../components/Poster.jsx';
import { ErrorState, PageSkeleton } from '../components/States.jsx';
import { ProgressBar } from '../components/ui.jsx';
import { Reveal } from '../components/Reveal.jsx';

const dominantType = (counts) => Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];

function HubCard({ hub, eager = false, index }) {
  return (
    <li className="media-tile" data-type={dominantType(hub.typeCounts)} style={{ '--i': Math.min(index, 11) }}>
      <Link to={`/franchises/${hub.slug}`} className="card media-tile-frame block overflow-hidden rounded-2xl">
        <span className="block overflow-hidden">
          <span className="media-tile-img block">
            <Poster src={hub.heroImageUrl} title={hub.name} type={dominantType(hub.typeCounts)} variant="backdrop" eager={eager} />
          </span>
        </span>
        <span className="block p-5">
          <span className="block text-xl font-medium tracking-tight">{hub.name}</span>
          <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2">
            {Object.entries(hub.typeCounts)
              .filter(([, n]) => n > 0)
              .map(([type, n]) => (
                <span key={type} className="inline-flex items-center gap-1.5 tabular-nums">
                  <span aria-hidden="true" className={`size-2 rounded-full ${TYPES[type].dot}`} />
                  {n} {n === 1 ? TYPES[type].label : TYPES[type].plural}
                </span>
              ))}
          </span>
          {hub.viewerProgress && (
            <span className="mt-4 block">
              <span className="mb-1.5 flex justify-between text-xs text-muted">
                <span>Your progress</span>
                <span className="font-mono tabular-nums text-ink">{hub.viewerProgress.percent}%</span>
              </span>
              <ProgressBar value={hub.viewerProgress.percent} max={100} label={`Your progress through ${hub.name}`} />
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

export default function FranchisesPage() {
  const { data, error, reload } = useApi('/franchises?pageSize=50');
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const hubs = data?.data ?? [];
    const q = query.trim().toLowerCase();
    return q ? hubs.filter((h) => h.name.toLowerCase().includes(q) || h.slug.includes(q)) : hubs;
  }, [data, query]);

  return (
    <div
      className="ambient"
      style={{
        '--wc': 'var(--color-movie-hi)',
        '--wx': '12%',
        '--wy': '8%',
        '--wc2': 'var(--color-tv-hi)',
        '--wx2': '88%',
        '--wy2': '30%',
      }}
    >
      <div className="wrap py-12 sm:py-16">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="max-w-2xl text-4xl sm:text-5xl">Franchise hubs</h1>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-2 sm:text-lg">Every game, film and series in a universe, gathered in release order with one completion bar.</p>
          </div>
          {data && (
            <div className="w-full sm:w-72">
              <label htmlFor="franchise-search" className="sr-only">
                Filter franchises
              </label>
              <input
                id="franchise-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Filter ${data.data.length} franchises…`}
                className="input"
              />
            </div>
          )}
        </div>
        <div className="mt-10">
          {error ? (
            <ErrorState error={error} onRetry={reload} />
          ) : !data ? (
            <PageSkeleton label="Loading franchises" />
          ) : filtered.length === 0 ? (
            <p className="text-sm text-muted">
              No franchises match “{query.trim()}”.{' '}
              <button type="button" className="link-underline text-ink" onClick={() => setQuery('')}>
                Clear filter
              </button>
            </p>
          ) : (
            <Reveal as="ul" stagger className="grid gap-5 sm:grid-cols-2">
              {filtered.map((hub, i) => (
                <HubCard key={hub.slug} hub={hub} eager={i < 2} index={i} />
              ))}
            </Reveal>
          )}
        </div>
      </div>
    </div>
  );
}
