import { Link } from 'react-router';
import { motion } from 'motion/react';
import { useApi } from '../lib/useApi.js';
import { TYPES } from '../lib/format.js';
import { Poster } from '../components/Poster.jsx';
import { ErrorState, PageSkeleton } from '../components/States.jsx';
import { ProgressBar } from '../components/ui.jsx';

const dominantType = (counts) => Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];

function HubCard({ hub }) {
  return (
    <motion.li whileHover={{ y: -2 }} transition={{ type: 'spring', stiffness: 400, damping: 30 }} className="group">
      <Link to={`/franchises/${hub.slug}`} className="card block overflow-hidden hover:border-line-strong">
        <span className="block overflow-hidden">
          <span className="block transition-transform duration-300 group-hover:scale-[1.03]">
            <Poster src={hub.heroImageUrl} title={hub.name} type={dominantType(hub.typeCounts)} variant="backdrop" />
          </span>
        </span>
        <span className="block p-5">
          <span className="block text-xl font-medium tracking-tight">{hub.name}</span>
          <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2">
            {Object.entries(hub.typeCounts)
              .filter(([, n]) => n > 0)
              .map(([type, n]) => (
                <span key={type} className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className={`size-2 rounded-full ${TYPES[type].dot}`} />
                  {n} {n === 1 ? TYPES[type].label : TYPES[type].plural}
                </span>
              ))}
          </span>
          {hub.viewerProgress && (
            <span className="mt-4 block">
              <span className="mb-1.5 flex justify-between text-xs text-muted">
                <span>Your progress</span>
                <span className="font-mono text-ink">{hub.viewerProgress.percent}%</span>
              </span>
              <ProgressBar value={hub.viewerProgress.percent} max={100} label={`Your progress through ${hub.name}`} />
            </span>
          )}
        </span>
      </Link>
    </motion.li>
  );
}

export default function FranchisesPage() {
  const { data, error, reload } = useApi('/franchises?pageSize=50');
  return (
    <div className="wrap py-12 sm:py-16">
      <p className="eyebrow">Franchise hubs</p>
      <h1 className="mt-3 max-w-2xl text-4xl sm:text-5xl">Whole worlds, across every medium</h1>
      <p className="mt-4 max-w-2xl text-lg text-ink-2">Each hub gathers a franchise’s games, films and series in order. Log them as you go and watch your completion fill.</p>
      <div className="mt-10">
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : !data ? (
          <PageSkeleton label="Loading franchises" />
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2">
            {data.data.map((hub) => (
              <HubCard key={hub.slug} hub={hub} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
