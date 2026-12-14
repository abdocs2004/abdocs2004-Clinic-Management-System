export function toCents(amount) {
  const n = Number(amount || 0);
  if (!Number.isFinite(n)) throw new Error('Invalid monetary amount');
  return Math.round((n + Number.EPSILON) * 100);
}

export function fromCents(cents) {
  return Math.round(Number(cents || 0)) / 100;
}

export function round2(amount) {
  return fromCents(toCents(amount));
}

/**
 * Largest-remainder (Hamilton) proportional allocation in integer cents.
 * Guarantees sum(allocated) === totalCents.
 */
export function allocateProportionally(totalCents, weights) {
  const target = Math.round(Number(totalCents || 0));
  if (!Array.isArray(weights) || weights.length === 0) return [];
  const sumWeights = weights.reduce((s, w) => s + Math.max(0, Number(w || 0)), 0);
  if (sumWeights <= 0 || target === 0) {
    return weights.map(() => 0);
  }

  const exacts = weights.map((w) => (target * Math.max(0, Number(w || 0))) / sumWeights);
  const floors = exacts.map((x) => Math.floor(x));
  let remainder = target - floors.reduce((s, v) => s + v, 0);

  const order = exacts
    .map((x, idx) => ({ idx, frac: x - floors[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < remainder; i++) {
    floors[order[i % order.length].idx] += 1;
  }
  return floors;
}
