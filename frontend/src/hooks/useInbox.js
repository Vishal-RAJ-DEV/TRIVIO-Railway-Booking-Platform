import { useEffect, useState } from 'react';
import { travelApi } from '../api/travel.api';

export default function useInbox(userId) {
  const [count, setCount] = useState({});
  useEffect(() => {
    if (!userId) return;
    let active = true;
    let version = 0;
    async function refresh() {
      const current = ++version;
      if (document.hidden) return;
      try {
        const result = await travelApi.alerts({ count: 1 });
        if (active && current === version) setCount({ userId, unread: result.unread });
      } catch { /* Keep the last known count while the gateway is unavailable. */ }
    }
    refresh();
    const timer = setInterval(refresh, 30000);
    window.addEventListener('inbox-changed', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('inbox-changed', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [userId]);
  return userId && count.userId === userId ? count.unread : 0;
}
