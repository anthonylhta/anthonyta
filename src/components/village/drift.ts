/**
 * What drifts through a place on its own: leaves and petals coming down, petals
 * riding the stream, a small flock by day and fireflies by night. All of it is a
 * function of the time, so nothing is kept between frames.
 */
import * as THREE from "three";
import type { Cell } from "@/lib/villagelife";
import type { Brush } from "./brush";
import type { Walk } from "./walk";

/** A tree that sheds: where it stands and how high its crown is, in voxels. */
export type Tree = readonly [x: number, z: number, height: number];

/** Just clear of the ground. */
const DOWN = 0.62;

/** The same 0..1 for the same pair, every time. */
export const chance = (i: number, k: number) => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const spun = (x: number, y: number, z: number, at: THREE.Vector3) =>
  new THREE.Matrix4()
    .makeRotationFromEuler(new THREE.Euler(x, y, z))
    .setPosition(at);
const HERE = [0, 0, 0] as const;
const WORLD = new THREE.Matrix4();

/** What is coming off the trees this season. */
export interface Falling {
  count: number;
  petals: readonly string[];
  leaves: readonly string[];
}

/** Leaves off the bamboo and petals off the blossom tree, turn about. */
export function shed(
  solid: Brush,
  t: number,
  V: number,
  walk: Walk,
  bamboo: readonly Tree[],
  blossom: Tree,
  { count, petals, leaves }: Falling,
) {
  for (let i = 0; i < count; i++) {
    const petal = i % 2 === 1;
    const [tx, tz, height] = petal ? blossom : bamboo[(i / 2) % bamboo.length];
    const turns = t / (9 + chance(i, 1) * 5) + chance(i, 2);
    const turn = Math.floor(turns);
    const k = turns - turn;
    const a = chance(i + turn * 31, 3);
    const b = chance(i + turn * 17, 4);
    const y = Math.max(DOWN, height * (1 - k * 1.5));
    const flying = y > DOWN;
    const gone = Math.min(1, k * 1.5);
    const sway = flying ? 0.5 : 0;
    // both blow in towards the middle
    const x =
      tx +
      (a - 0.5) * 3 +
      gone * (petal ? 4.5 : -3) * (0.5 + b) +
      Math.sin(t * 1.4 + i) * sway;
    const z =
      tz +
      (b - 0.5) * 3 +
      gone * (petal ? -3 : 3.5) * (0.5 + a) +
      Math.cos(t * 1.1 + i * 2) * sway;
    if (y < 1 && walk.at(x, z) === undefined) continue;
    const s = 0.3 * V * Math.min(1, k * 12, (1 - k) * 8) * (petal ? 0.85 : 1);
    const frame = spun(
      flying ? t * 1.3 + i : 0,
      t * (flying ? 0.6 : 0) + i,
      0,
      new THREE.Vector3(x, y, z).multiplyScalar(V),
    );
    solid.box(
      frame,
      HERE,
      [s, s * 0.35, s],
      (petal ? petals : leaves)[i % petals.length],
    );
  }
}

/** Petals on the stream. `bed` gives its middle at a distance `s` down the
 *  diagonal, or null where something crosses it. */
export function float(
  solid: Brush,
  t: number,
  V: number,
  bed: (s: number) => number | null,
  colour: string,
) {
  for (let i = 0; i < 5; i++) {
    const k = (t * 0.045 + i / 5) % 1;
    const s = 5 + k * 13;
    const middle = bed(s);
    if (middle === null) continue;
    const off = middle + Math.sin(i * 3 + t * 0.5) * 0.45;
    const size = 0.26 * V * Math.min(1, k * 15, (1 - k) * 15);
    const at = new THREE.Vector3((s + off) / 2, 0.37, (s - off) / 2);
    solid.box(
      spun(0, t * 0.7 + i, 0, at.multiplyScalar(V)),
      HERE,
      [size, size * 0.4, size],
      colour,
    );
  }
}

/** A flock round the falls: often in the morning and before dusk, now and then
 *  through the day, never at night. */
export function flock(solid: Brush, t: number, V: number, hour: number) {
  if (hour < 5.3 || hour > 19.3) return;
  const often = hour < 9.5 || hour > 17;
  const along = (t % (often ? 26 : 70)) / (often ? 24 : 20);
  for (let i = 0; i < 6; i++) {
    const k = along - i * 0.018 - (i % 2) * 0.006;
    if (k < 0 || k > 1) continue;
    const a = -2.5 + k * 5.2;
    const r = (9 + (i % 3) * 0.9) * 0.75;
    const at = new THREE.Vector3(
      -2 + Math.cos(a) * r,
      11 + Math.sin(k * 9 + i) * 1.1 + i * 0.25 - k * 2,
      -2 - Math.sin(a) * r,
    ).multiplyScalar(V);
    const size = Math.min(1, k * 14, (1 - k) * 14) * 0.085;
    const gliding = Math.sin(t * 0.9 + i) <= -0.3;
    const flap = Math.sin(t * 11 + i * 1.7) * (gliding ? 0.1 : 0.75);
    const body = spun(0, Math.atan2(-Math.sin(a), -Math.cos(a)), 0, at).scale(
      new THREE.Vector3(size, size, size),
    );
    solid.box(body, HERE, [1.1, 0.9, 3], "#ece6d8");
    solid.box(body, [0, 0.3, 1.9], [0.8, 0.8, 1], "#ece6d8");
    solid.box(body, [0, 0.2, 2.6], [0.3, 0.3, 0.6], "#c0562f");
    solid.box(body, [0, 0, -1.9], [0.9, 0.3, 1.2], "#3a3a3c");
    for (const s of [-1, 1]) {
      const wing = new THREE.Matrix4()
        .makeRotationZ(s * flap)
        .setPosition(s * 0.5, 0.3, 0)
        .premultiply(body);
      solid.box(wing, [s * 1.5, 0, 0.1], [2.8, 0.25, 1.6], "#f5f0e4");
      solid.box(wing, [s * 3.3, 0, -0.1], [1, 0.25, 1.2], "#3a3a3c");
    }
  }
}

/** Fireflies after dark, each pulsing round one of its haunts. */
export function fireflies(
  glow: Brush,
  t: number,
  V: number,
  haunts: readonly Cell[],
) {
  for (let i = 0; i < 20; i++) {
    const pulse = Math.sin(t * (0.9 + chance(i, 6) * 0.5) + i * 1.7);
    if (pulse < 0.05) continue;
    const [hx, hz] = haunts[i % haunts.length];
    const a = t * (0.16 + chance(i, 5) * 0.14) + i * 2.1;
    const s = (0.05 + 0.02 * pulse) * Math.sqrt(pulse);
    glow.box(
      WORLD,
      [
        (hx + Math.cos(a) * 1.9 + Math.sin(a * 2.3) * 0.7) * V,
        (1.7 + Math.sin(a * 1.7 + i) * 0.9) * V,
        (hz + Math.sin(a) * 1.9) * V,
      ],
      [s, s, s],
      "#c9e070",
    );
  }
}
