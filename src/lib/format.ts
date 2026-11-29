/** Display formatting. Indian digit grouping (4,02,142) for counts. */

export function pct(x: number | null | undefined, digits = 1): string {
  return x === null || x === undefined ? "—" : `${(x * 100).toFixed(digits)}%`;
}

/** Signed percentage-point change, e.g. +8.5pp / −2.0pp. */
export function pp(x: number | null | undefined, digits = 1): string {
  if (x === null || x === undefined) return "—";
  const v = x * 100;
  if (Math.abs(v) < 0.05) return "±0.0pp";
  return `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(digits)}pp`;
}

export function int(n: number | null | undefined): string {
  return n === null || n === undefined ? "—" : Math.round(n).toLocaleString("en-IN");
}

export function signedInt(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  if (n === 0) return "±0";
  return `${n > 0 ? "+" : "−"}${Math.abs(n).toLocaleString("en-IN")}`;
}
