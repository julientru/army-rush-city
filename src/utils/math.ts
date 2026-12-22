import type { Point } from "../types/game";
import { at } from "./assert";

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** A number from 0 to 1 that is always the same for the same n and k (people's looks). */
export function hash01(n: number, k: number): number {
  const v = Math.sin((n + 1) * 12.9898 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/** A random item of a non-empty list. */
export function pick<T>(list: readonly T[], r: number): T {
  const item = list[Math.floor(r * list.length) % list.length];
  if (item === undefined) throw new Error("pick() from an empty list");
  return item;
}

/** The colour of a life bar: green, then yellow, then red. */
export const healthColor = (ratio: number): string => (ratio > 0.5 ? "#6bcb77" : ratio > 0.25 ? "#ffd93d" : "#ff6b6b");

/** The point a fraction f (0..1) of the way along a path of straight lines. */
export function alongPath(pts: readonly Point[], f: number): Point {
  const lens: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = at(pts, i - 1), b = at(pts, i);
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    lens.push(l);
    total += l;
  }
  let d = f * total;
  for (let i = 1; i < pts.length; i++) {
    const a = at(pts, i - 1), b = at(pts, i), l = at(lens, i - 1);
    if (d <= l || i === pts.length - 1) {
      const k = l ? Math.min(1, d / l) : 1;
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    }
    d -= l;
  }
  return at(pts, pts.length - 1);
}
