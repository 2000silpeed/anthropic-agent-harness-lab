/**
 * Non-deterministic agent evaluation metrics (Anthropic #12: Demystifying Evals).
 * - pass@k: unbiased estimator of at least 1 success in k samples out of n trials (capability discovery).
 * - pass^k: probability that ALL k independent trials succeed (production reliability; p^k).
 */
export function comb(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  const r = Math.min(k, n - k);
  let num = 1;
  let den = 1;
  for (let i = 1; i <= r; i += 1) {
    num *= n - r + i;
    den *= i;
  }
  return num / den;
}

export function passAtK(n: number, c: number, k: number): number {
  if (n <= 0 || k <= 0) return 0;
  const clampedK = Math.min(k, n);
  if (n - c < clampedK) return 1;
  return Number((1 - comb(n - c, clampedK) / comb(n, clampedK)).toFixed(4));
}

export function passPowerK(n: number, c: number, k: number): number {
  if (n <= 0 || k <= 0) return 0;
  const p = c / n;
  return Number((p ** k).toFixed(4));
}
