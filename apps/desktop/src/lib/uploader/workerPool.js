// Runs a task for every item, a few at a time.
//
// Checking a folder means hashing each file (heavy on the CPU) and asking the vault (waiting
// on the network). Doing them one by one is slow and doing them all at once overloads the
// PC, so a small pool of workers takes the next item whenever one finishes.

/**
 * A sensible pool size for this PC: half its CPU cores, between 2 and 6.
 * @param {number} [cores]
 */
export function poolSizeFor(cores = 8) {
  return Math.max(2, Math.min(6, Math.floor(cores / 2)));
}

/**
 * Calls `task(item)` for each item with at most `size` running at once.
 * Stops taking new items as soon as `shouldStop()` returns true.
 *
 * @template T
 * @param {T[]} items
 * @param {number} size
 * @param {(item: T) => Promise<void>} task  should handle its own errors
 * @param {() => boolean} [shouldStop]
 * @returns {Promise<void>}
 */
export async function runInPool(items, size, task, shouldStop = () => false) {
  let next = 0;

  async function worker() {
    while (!shouldStop() && next < items.length) {
      const item = items[next++];
      await task(item);
    }
  }

  const workerCount = Math.min(size, items.length);
  await Promise.all(Array.from({ length: workerCount }, worker));
}
