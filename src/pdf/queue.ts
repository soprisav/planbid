/**
 * Background render queue for low-priority work (sheet thumbnails).
 * Runs one job at a time and waits while the main sheet is rendering, so the
 * sheet you're looking at always comes first.
 */

let foreground = 0;
let waiters: (() => void)[] = [];
let chain: Promise<unknown> = Promise.resolve();

export function beginForeground(): () => void {
  foreground++;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    foreground--;
    if (foreground === 0) {
      const w = waiters;
      waiters = [];
      w.forEach((fn) => fn());
    }
  };
}

function idle(): Promise<void> {
  return foreground === 0 ? Promise.resolve() : new Promise((r) => waiters.push(r));
}

/** Queue a background job. `isWanted` lets a job be skipped if it is no longer needed. */
export function enqueueBackground<T>(
  job: () => Promise<T>,
  isWanted: () => boolean,
): Promise<T | null> {
  const p = chain.then(async () => {
    await idle();
    return isWanted() ? job() : null;
  });
  chain = p.catch(() => undefined);
  return p;
}
