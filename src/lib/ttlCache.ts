/**
 * Lightweight bounded in-memory TTL cache for frequently read tenant config,
 * control point limits, and role metadata. Avoids unbounded memory growth.
 */
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const MAX_KEYS = 500;
const store = new Map<string, CacheEntry<unknown>>();

export async function getOrSetCache<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const now = Date.now();
  const hit = store.get(key) as CacheEntry<T> | undefined;
  if (hit && hit.expiresAt > now) {
    return hit.value;
  }

  const value = await loader();
  if (store.size >= MAX_KEYS) {
    const firstKey = store.keys().next().value;
    if (firstKey !== undefined) store.delete(firstKey);
  }
  store.set(key, { value, expiresAt: now + ttlMs });
  return value;
}

export function invalidateCachePrefix(prefix: string): void {
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
}
