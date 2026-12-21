/** Zufallsquelle: liefert Werte in [0, 1). Injizierbar, damit Simulationen reproduzierbar sind. */
export type Rng = () => number;

const UINT32 = 4_294_967_296;

/** Mulberry32: kleiner, schneller, seedbarer Generator. */
export function seededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / UINT32;
  };
}
