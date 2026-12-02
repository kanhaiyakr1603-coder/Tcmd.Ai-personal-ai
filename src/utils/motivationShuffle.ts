/**
 * Generates a fresh Fisher-Yates randomized sequence of IDs.
 * When length > 1 and a previousOrder is provided, ensures the new sequence
 * does not repeat the exact same ordering (or open with the same tail/head loop).
 */
export function generateShuffledPlaylist(
  ids: string[],
  previousOrder: string[] = [],
  rng: () => number = Math.random
): string[] {
  if (ids.length <= 1) return [...ids];

  const shuffleOnce = (arr: string[]) => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  let candidate = shuffleOnce(ids);
  let attempts = 0;

  while (
    attempts < 8 &&
    previousOrder.length === ids.length &&
    (candidate.every((id, idx) => id === previousOrder[idx]) ||
      (ids.length > 2 && candidate[0] === previousOrder[previousOrder.length - 1]))
  ) {
    candidate = shuffleOnce(ids);
    attempts++;
  }

  // Deterministic swap fallback if RNG happened to match previous order
  if (
    previousOrder.length === ids.length &&
    candidate.every((id, idx) => id === previousOrder[idx])
  ) {
    [candidate[0], candidate[1]] = [candidate[1], candidate[0]];
  }

  return candidate;
}
