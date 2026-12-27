const ApiError = require('../utils/ApiError');

function createRateLimiter({ windowMs, maxRequests, keyFn, message, maxBuckets = 5000 }) {
  const buckets = new Map();

  function pruneExpired(now) {
    for (const [k, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) {
        buckets.delete(k);
      } else {
        buckets.set(k, fresh);
      }
    }
  }

  const middleware = (req, res, next) => {
    const key = keyFn(req);
    const now = Date.now();

    if (buckets.size > maxBuckets) {
      pruneExpired(now);
      // Hard bound if still above limit under attack
      if (buckets.size > maxBuckets) {
        const firstKey = buckets.keys().next().value;
        if (firstKey !== undefined) buckets.delete(firstKey);
      }
    }

    const recent = (buckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      buckets.set(key, recent);
      return next(new ApiError(429, message || 'Too many requests'));
    }
    recent.push(now);
    buckets.set(key, recent);
    return next();
  };

  middleware.reset = () => buckets.clear();
  middleware.size = () => buckets.size;
  return middleware;
}

module.exports = { createRateLimiter };
