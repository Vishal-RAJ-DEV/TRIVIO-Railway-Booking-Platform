// Check the environment itself so local development defaults cannot be used in production.
function requireProductionSecrets(env, extra = []) {
     if (env.NODE_ENV !== 'production') return;
     const keys = ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'INTERNAL_SERVICE_KEY', ...extra];
     for (const key of keys) {
          if (!env[key]?.trim()) throw new Error(key + ' is required in production');
     }
     if (new Set(keys.map(key => env[key].trim())).size !== keys.length) {
          throw new Error('Production credentials must use separate secrets');
     }
}

module.exports = { requireProductionSecrets };
