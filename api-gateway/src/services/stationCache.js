const { createHash } = require('node:crypto');
const { BadRequestError } = require('../utils/error');

function stationCache(redis) {
     const pending = new Map();
     const counts = { hits: 0, misses: 0, joined: 0, failures: 0 };

     async function load(key, fetchStations) {
          try {
               const raw = await redis.get(key);
               if (raw) {
                    const cached = JSON.parse(raw);
                    if (cached.success && Array.isArray(cached.data)) {
                         counts.hits++;
                         return { status: 200, data: cached, headers: {} };
                    }
               }
          } catch { counts.failures++; }
          counts.misses++;
          const result = await fetchStations();
          if (result.status === 200 && result.data?.success && Array.isArray(result.data.data)) {
               try {
                    await redis.set(key, JSON.stringify(result.data), 'EX', 60);
               } catch { counts.failures++; }
          }
          // No upstream cookies or per-request headers are shared with other callers.
          return { status: result.status, data: result.data, headers: {} };
     }

     function lookup(query, fetchStations) {
          if (typeof query !== 'string' || query.trim().length < 2 || query.length > 80) {
               throw new BadRequestError('Enter a station prefix between 2 and 80 characters');
          }
          const prefix = query.trim().toLowerCase();
          const key = 'stations:v1:' + createHash('sha256').update(prefix).digest('hex');
          if (pending.has(key)) {
               counts.joined++;
               return pending.get(key);
          }
          const result = load(key, () => fetchStations(prefix)).finally(() => pending.delete(key));
          pending.set(key, result);
          return result;
     }
     return { lookup, stats: () => ({ ...counts }) };
}

module.exports = { stationCache };
