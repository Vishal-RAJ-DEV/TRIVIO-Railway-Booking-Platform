import { useState, useEffect, useCallback } from 'react';
import { bookingApi } from '../api/booking.api';
import { needsUpdate } from '../utils/checkout.mjs';

export function useBookingPolling(bookingId) {
  const [result, setResult] = useState({});
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion(value => value + 1), []);

  useEffect(() => {
    let active = true;
    let timer;
    let count = 0;
    async function poll() {
      try {
        const { data } = await bookingApi.getById(bookingId);
        if (!active) return;
        const pending = needsUpdate(data);
        const paused = pending && ++count >= 20;
        setResult({ booking: data, bookingId, receivedAt: Date.now(), paused });
        if (pending && !paused) timer = setTimeout(poll, 3000);
      } catch (err) {
        if (active) setResult(previous => ({
          ...(previous.bookingId === bookingId ? previous : {}),
          bookingId, error: err.message, paused: true,
        }));
      }
    }
    poll();
    return () => { active = false; clearTimeout(timer); };
  }, [bookingId, version]);

  return result.bookingId === bookingId ? { ...result, refresh } : { loading: true, refresh };
}
