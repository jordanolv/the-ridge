export function cachedFor<T>(ttlMs: number, load: () => Promise<T>, clock: () => number = Date.now): () => Promise<T> {
  let entry: { at: number; value: Promise<T> } | null = null;
  return () => {
    if (entry && clock() - entry.at < ttlMs) return entry.value;
    const current = { at: clock(), value: load() };
    entry = current;
    current.value.catch(() => {
      if (entry === current) entry = null;
    });
    return current.value;
  };
}

export function cachedPerKey<T>(
  ttlMs: number,
  maxKeys: number,
  load: (key: string) => Promise<T>,
  clock: () => number = Date.now,
): (key: string) => Promise<T> {
  const entries = new Map<string, () => Promise<T>>();
  return key => {
    let cached = entries.get(key);
    if (!cached) {
      if (entries.size >= maxKeys) {
        const oldest = entries.keys().next().value;
        if (oldest !== undefined) entries.delete(oldest);
      }
      cached = cachedFor(ttlMs, () => load(key), clock);
      entries.set(key, cached);
    }
    return cached();
  };
}
