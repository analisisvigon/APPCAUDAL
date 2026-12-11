export const createAuthenticatedDataLoadCoordinator = (now = Date.now) => {
  let generation = 0;
  let activeKey = '';
  let activePromise = null;
  let inProgress = false;
  let completedAt = 0;

  return {
    start(key, load) {
      const normalizedKey = String(key || '').trim();
      if (!normalizedKey) return { started: false, promise: Promise.resolve(null) };
      if (activeKey === normalizedKey && activePromise) {
        return { started: false, promise: activePromise };
      }

      const loadGeneration = ++generation;
      activeKey = normalizedKey;
      const context = {
        isCurrent: () => generation === loadGeneration && activeKey === normalizedKey,
      };
      inProgress = true;
      activePromise = Promise.resolve().then(() => load(context)).finally(() => {
        if (context.isCurrent()) {
          inProgress = false;
          completedAt = now();
        }
      });
      return { started: true, promise: activePromise };
    },
    refresh(key, load, minAgeMs) {
      if (activeKey === key && activePromise && (inProgress || now() - completedAt < minAgeMs)) {
        return { started: false, promise: activePromise };
      }
      this.invalidate();
      return this.start(key, load);
    },
    invalidate() {
      generation += 1;
      activeKey = '';
      activePromise = null;
      inProgress = false;
    },
  };
};

export const runIndependentAuthenticatedLoaders = async (loaders = {}, isCurrent = () => true) => {
  const entries = Object.entries(loaders);
  const settled = await Promise.allSettled(entries.map(([, load]) => load()));
  if (!isCurrent()) return { cancelled: true, failures: [] };

  return {
    cancelled: false,
    failures: settled.flatMap((result, index) => (
      result.status === 'rejected'
        ? [{ dataset: entries[index][0], error: result.reason }]
        : []
    )),
  };
};
