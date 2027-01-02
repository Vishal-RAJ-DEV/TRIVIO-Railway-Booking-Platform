import { useState, useEffect } from 'react';
import { searchApi } from '../api/search.api';

export function useDepartures({ from, to, date }) {
  const [result, setResult] = useState({});
  const [revision, setRevision] = useState(0);
  const key = JSON.stringify([from, to, date, revision]);
  const ready = !!(from && to && date);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    searchApi.departures({ from, to, date }, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ key, data });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ key, error: error.status === 400
        ? 'Check the station codes and boarding date.' : 'Train search is temporarily unavailable.' });
    });
    return () => controller.abort();
  }, [key, ready, from, to, date]);

  return {
    ...(key === result.key ? result : { loading: ready }),
    retry: () => setRevision(value => value + 1),
  };
}
