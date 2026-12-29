/** xorshift32. State tidak boleh 0. */
export function nextRng(state: number): number {
  let x = state | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return x >>> 0;
}
export const seedRng = (seed: number): number => (seed >>> 0) || 1;
