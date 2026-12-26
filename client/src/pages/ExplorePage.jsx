import { AiDiscoverBar } from '../components/AiDiscoverBar.jsx';

export default function ExplorePage() {
  return (
    <div
      className="ambient"
      style={{
        '--wc': 'var(--color-tv-hi)',
        '--wx': '15%',
        '--wy': '20%',
        '--wc2': 'var(--color-movie-hi)',
        '--wx2': '85%',
        '--wy2': '10%',
      }}
    >
      <div className="wrap py-10 sm:py-14">
        <div className="max-w-3xl">
          <p className="text-xs font-medium text-ink-2">
            <span className="text-game-hi">Games</span> · <span className="text-movie-hi">Films</span> · <span className="text-tv-hi">TV</span>
          </p>
          <h1 className="mt-3 text-[2.25rem] leading-[1.04] tracking-[-0.035em] sm:text-6xl">Ask Canon</h1>
          <p className="mt-3 text-base leading-relaxed text-ink-2 sm:text-lg">Canon picks from its own catalog and says why each one fits.</p>
        </div>
        <div className="mt-10">
          <AiDiscoverBar />
        </div>
      </div>
    </div>
  );
}
