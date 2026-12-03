// Small in-memory rate limiter. It is per server instance (serverless instances
// do not share memory), so it is a safety net against loops and accidents, not
// a hard guarantee. A shared, database-backed limit comes with Milestone 7.
const buckets = new Map();
const MAX_KEYS = 5000;

export function checkRateLimit(key, { limit, windowMs, now = Date.now() }) {
  const cutoff = now - windowMs;
  const hits = (buckets.get(key) ?? []).filter((time) => time > cutoff);
  if (hits.length >= limit) {
    buckets.set(key, hits);
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000)) };
  }
  hits.push(now);
  buckets.set(key, hits);

  if (buckets.size > MAX_KEYS) {
    for (const [bucketKey, times] of buckets) {
      if (times.every((time) => time <= cutoff)) buckets.delete(bucketKey);
    }
  }
  return { allowed: true, retryAfterSeconds: 0 };
}