// Rate limiting.
//   checkSharedRateLimit  counts in the database, so ALL server instances share
//                         one limit. Used by the chat.
//   checkRateLimit        in-memory, per server instance. Used as a fallback if
//                         the database function is not available.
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

export async function checkSharedRateLimit(admin, key, { limit, windowSeconds }) {
  try {
    const { data, error } = await admin.rpc('rate_limit_hit', {
      p_key: key,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row.is_allowed !== 'boolean') throw new Error('unexpected response from rate_limit_hit');
    return { allowed: row.is_allowed, retryAfterSeconds: Number(row.retry_after) || 1 };
  } catch (err) {
    console.error(
      'Shared rate limit unavailable (has database/006_rate_limits.sql been run?). Using the in-memory limit:',
      err?.code ?? '',
      err?.message ?? err,
    );
    return checkRateLimit(key, { limit, windowMs: windowSeconds * 1000 });
  }
}