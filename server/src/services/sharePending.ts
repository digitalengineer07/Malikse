// Coalesce overlapping reads for the same page. Drop the result on settlement
// so the next request observes listing, wishlist and publication changes.
export function sharePending<T>() {
  const pending = new Map<string, Promise<T>>();
  return (key: string, read: () => Promise<T>): Promise<T> => {
    const existing = pending.get(key);
    if (existing) return existing;
    const result = read().finally(() => pending.delete(key));
    pending.set(key, result);
    return result;
  };
}
