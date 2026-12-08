const WINDOW = 60_000;

/** Bounds quota across anonymous requests and each signed participant session. */
export function searchLimiter(now: () => number = Date.now): (viewer: string) => boolean {
  const use = new Map<string, number>();
  let start = now();
  let total = 0;
  return (viewer) => {
    const time = now();
    if (time - start >= WINDOW) {
      start = time;
      total = 0;
      use.clear();
    }
    const usage = use.get(viewer) ?? 0;
    if (total >= 30 || usage >= 4) return false;
    total += 1;
    use.set(viewer, usage + 1);
    return true;
  };
}
