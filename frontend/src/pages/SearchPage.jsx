import SearchForm from '../components/search/SearchForm';
import TrainList from '../components/search/TrainList';
import Spinner from '../components/ui/Spinner';
import { useSearchStore } from '../store/search.store';

export default function SearchPage() {
  const { results, isSearching } = useSearchStore();
  const trainCount = results?.count ?? results?.trains?.length ?? 0;

  return (
    <div className="page-shell">
      <div className="page-container py-9 md:py-12">
        <div className="search-page-header">
          <div>
            <span className="eyebrow">Find your next connection</span>
            <h1 className="section-heading mt-2">Discover available trains</h1>
            <p className="mt-2 text-sm text-gray-500">Choose your stations and travel date to see matching services.</p>
          </div>
          <span className="hidden rounded-full bg-sky-100 px-4 py-2 text-xs font-bold text-primary-700 sm:inline-flex">TRIVIO · Train search</span>
        </div>

        <div className="search-panel mb-8"><SearchForm /></div>

        {isSearching ? (
          <div className="flex justify-center rounded-2xl bg-white py-20 shadow-sm"><Spinner size="lg" /></div>
        ) : results ? (
          <section>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-primary-900">
                  {results.from?.resolved || 'Selected origin'} <span className="px-1 text-accent-500">→</span> {results.to?.resolved || 'Selected destination'}
                </h2>
                <p className="mt-1 text-sm text-gray-500">{trainCount} train{trainCount !== 1 ? 's' : ''} found{results.date && results.date !== 'any' ? ' · ' + results.date : ''}</p>
              </div>
            </div>
            <TrainList trains={results.trains || []} />
          </section>
        ) : (
          <div className="empty-state">
            <div className="empty-state-mark" aria-hidden="true">⌕</div>
            <h3 className="text-lg font-extrabold text-primary-900">Ready when you are</h3>
            <p className="mx-auto mt-2 max-w-md text-sm text-gray-500">Search between two stations to discover the trains available for your journey.</p>
          </div>
        )}
      </div>
    </div>
  );
}
