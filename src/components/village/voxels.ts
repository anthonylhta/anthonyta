/**
 * The voxel kit: a sparse grid of coloured cubes plus the "glows", pieces drawn at
 * their own size and place — the lit things, and every small solid detail. Pure
 * data, so a place can be built and tested without WebGL.
 */

import type { Piece } from "./pieces";

export interface Vox {
  x: number;
  y: number;
  z: number;
  c: string;
  t: string | null;
  s?: number;
  /** Blossom and the like: its edges never catch the light. */
  soft?: boolean;
}
export interface Glow extends Vox {
  kind: string;
  s: number;
  /** How far the wind moves it: 0 at the root. */
  sway?: number;
}
export type Colour =
  | string
  | string[]
  | ((x: number, y: number, z: number) => string);

/** A seeded generator, so the same rank always grows the same village. */
export function rng(seed: number) {
  let s = seed;
  const next = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const pick = <T>(a: readonly T[]): T => a[Math.floor(next() * a.length)];
  return { next, pick };
}

export type Rng = ReturnType<typeof rng>;

export function kit(r: Rng) {
  const vox = new Map<string, Vox>();
  const glows: Glow[] = [];
  const pieces: Piece[] = [];
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const colour = (c: Colour, x: number, y: number, z: number) =>
    typeof c === "function" ? c(x, y, z) : Array.isArray(c) ? r.pick(c) : c;
  const put = (
    x: number,
    y: number,
    z: number,
    c: Colour,
    t: string | null = null,
    soft = false,
  ) => vox.set(key(x, y, z), { x, y, z, c: colour(c, x, y, z), t, soft });
  const box = (
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    c: Colour,
    t: string | null = null,
  ) => {
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) put(x, y, z, c, t);
  };
  return {
    vox,
    glows,
    pieces,
    put,
    box,
    del: (x: number, y: number, z: number) => vox.delete(key(x, y, z)),
    has: (x: number, y: number, z: number) => vox.has(key(x, y, z)),
    get: (x: number, y: number, z: number) => vox.get(key(x, y, z)),
    glow: (
      kind: string,
      x: number,
      y: number,
      z: number,
      c: string,
      t: string | null = null,
      s = 1,
    ) => glows.push({ kind, x, y, z, c, t, s }),
  };
}
export type Kit = ReturnType<typeof kit>;

/** Small lit solids (rope, leaves, people), finer than a voxel. */
export const smallPieces =
  (K: Kit) =>
  (x: number, y: number, z: number, c: string, s = 0.5) =>
    K.glow("flower", x, y, z, c, null, s);
