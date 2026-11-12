// Serialize writes and read the latest snapshot when a queued save starts.
// Failed writes remain retryable; equal successfully saved snapshots cost no request.
export function createDraftSaveQueue<T>(write: (snapshot: T) => Promise<unknown>) {
  let previous: string | null = null;
  let pending: Promise<void> = Promise.resolve();
  return {
    save(snapshot: () => T): Promise<void> {
      const next = pending.then(async () => {
        const current = snapshot();
        const key = JSON.stringify(current);
        if (key === previous) return;
        await write(current);
        previous = key;
      });
      pending = next.catch(() => undefined);
      return next;
    },
    flush: () => pending,
  };
}
