const globalForRateLimit = globalThis;

if (!globalForRateLimit.__onekLoginAttempts) {
  globalForRateLimit.__onekLoginAttempts = new Map();
}

const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ATTEMPTS = 8;

function pruneExpired(store, now) {
  if (store.size > 500) {
    for (const [k, v] of store.entries()) {
      if (now - v.firstAttempt > WINDOW_MS) {
        store.delete(k);
      }
    }
  }
}

export function getClientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip') || 'unknown';
}

export function checkLoginRateLimit(key) {
  const store = globalForRateLimit.__onekLoginAttempts;
  const now = Date.now();
  pruneExpired(store, now);

  const entry = store.get(key);
  if (!entry) return { allowed: true, remaining: MAX_ATTEMPTS, retryAfterSec: 0 };

  if (now - entry.firstAttempt > WINDOW_MS) {
    store.delete(key);
    return { allowed: true, remaining: MAX_ATTEMPTS, retryAfterSec: 0 };
  }

  if (entry.count >= MAX_ATTEMPTS) {
    const retryAfterSec = Math.ceil((WINDOW_MS - (now - entry.firstAttempt)) / 1000);
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  return { allowed: true, remaining: MAX_ATTEMPTS - entry.count, retryAfterSec: 0 };
}

export function recordFailedLogin(key) {
  const store = globalForRateLimit.__onekLoginAttempts;
  const now = Date.now();
  const entry = store.get(key);
  if (!entry || now - entry.firstAttempt > WINDOW_MS) {
    store.set(key, { count: 1, firstAttempt: now });
  } else {
    entry.count += 1;
    store.set(key, entry);
  }
}

export function clearLoginAttempts(key) {
  globalForRateLimit.__onekLoginAttempts.delete(key);
}
