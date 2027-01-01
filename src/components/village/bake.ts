/**
 * What the corners and the lamps do to every block face, worked out once when a
 * place is built: how much open air each corner of a face sees, and how much
 * lamplight reaches it past whatever stands between. Plain numbers in, a table
 * out, so it costs nothing per frame and is testable without WebGL.
 */
import type { Vox } from "./voxels";

export type V3 = readonly [number, number, number];

/** One face of the cube: its normal, and its four corners in the order
 *  `BoxGeometry` writes them (u across, v up): 0,1 · 1,1 · 0,0 · 1,0. */
export interface Face {
  normal: V3;
  corners: readonly [V3, V3, V3, V3];
}

const h = 0.5;
/** Only the faces towards the camera: +x, +y, +z. */
export const FACES: readonly Face[] = [
  {
    normal: [1, 0, 0],
    corners: [
      [h, h, h],
      [h, h, -h],
      [h, -h, h],
      [h, -h, -h],
    ],
  },
  {
    normal: [0, 1, 0],
    corners: [
      [-h, h, -h],
      [h, h, -h],
      [-h, h, h],
      [h, h, h],
    ],
  },
  {
    normal: [0, 0, 1],
    corners: [
      [-h, h, h],
      [h, h, h],
      [-h, -h, h],
      [h, -h, h],
    ],
  },
];

export interface BakedLamp {
  at: V3;
  /** Linear RGB, brightness included. */
  colour: V3;
  /** How far it carries, in voxels. */
  reach: number;
  /** One of the home's own lamps, which go out when nobody is up. */
  home: boolean;
}

/** Cells per cube: three faces of four corners, twice. The first twelve hold the
 *  village's lamplight (rgb) and the open air (a); the next twelve the home's
 *  lamplight, and in `a` whether that side of the face is an outer edge, in the
 *  order left, right, bottom, top. */
export const CELLS = 24;
const HALF = CELLS / 2;

const RAYS = 28;
/** Past this many voxels nothing shades a corner. */
const SHADE_REACH = 6.5;

/** Directions spread evenly over the half-sphere above +y, with their weight. */
const DOME = Array.from({ length: RAYS }, (_, i) => {
  const turn = i * 2.39996;
  const up = (i + 0.5) / RAYS;
  const out = Math.sqrt(1 - up * up);
  return [Math.cos(turn) * out, up, Math.sin(turn) * out] as const;
});
/** The dome stood up on a face: its +y becomes the normal. */
const domeOn = ([nx, ny]: V3): V3[] =>
  DOME.map(([x, y, z]) => (ny ? [x, y, z] : nx ? [y, x, z] : [x, z, y]));

/** A solid grid, quick to ask. */
function makeSolid(blocks: Iterable<{ x: number; y: number; z: number }>) {
  const O = 48;
  const N = O * 2;
  const grid = new Uint8Array(N * N * N);
  const index = (x: number, y: number, z: number) => {
    const [a, b, c] = [Math.round(x) + O, Math.round(y) + O, Math.round(z) + O];
    return a < 0 || b < 0 || c < 0 || a >= N || b >= N || c >= N
      ? -1
      : a + N * (b + N * c);
  };
  for (const v of blocks) {
    const i = index(v.x, v.y, v.z);
    if (i >= 0) grid[i] = 1;
  }
  return (x: number, y: number, z: number) => {
    const i = index(x, y, z);
    return i >= 0 && grid[i] === 1;
  };
}

/** The table for `cubes`, in their order: `CELLS` RGBA cells each. */
export function bake(
  cubes: readonly Vox[],
  blocks: Iterable<{ x: number; y: number; z: number }>,
  lamps: readonly BakedLamp[],
): Float32Array {
  const solid = makeSolid(blocks);
  const data = new Float32Array(cubes.length * CELLS * 4);
  FACES.forEach(({ normal: n, corners }, f) => {
    const rays = domeOn(n);
    const across = corners[1].map((a, i) => a - corners[0][i]);
    const up = corners[0].map((a, i) => a - corners[2][i]);
    cubes.forEach((v, i) => {
      if (solid(v.x + n[0], v.y + n[1], v.z + n[2])) return;
      /** Nothing carries on past this side of the face, level or a step up. */
      const ends = (d: number[], s: number) =>
        !solid(v.x + d[0] * s, v.y + d[1] * s, v.z + d[2] * s) &&
        !solid(
          v.x + d[0] * s + n[0],
          v.y + d[1] * s + n[1],
          v.z + d[2] * s + n[2],
        );
      const edges = v.soft
        ? [false, false, false, false]
        : [ends(across, -1), ends(across, 1), ends(up, -1), ends(up, 1)];
      corners.forEach((c, k) => {
        const cell = (i * CELLS + f * 4 + k) * 4;
        const home = cell + HALF * 4;
        data[home + 3] = edges[k] ? 1 : 0;

        // open air, from just off the corner
        const ox = v.x + c[0] + n[0] * 0.04;
        const oy = v.y + c[1] + n[1] * 0.04;
        const oz = v.z + c[2] + n[2] * 0.04;
        let open = 0;
        let all = 0;
        for (const r of rays) {
          const weight = r[0] * n[0] + r[1] * n[1] + r[2] * n[2];
          all += weight;
          let shut = 0;
          for (let s = 0.25; s < SHADE_REACH; s += s < 2 ? 0.35 : 0.8)
            if (solid(ox + r[0] * s, oy + r[1] * s, oz + r[2] * s)) {
              shut = 1 - s / (SHADE_REACH + 1);
              break;
            }
          open += weight * (1 - shut);
        }
        data[cell + 3] = open / all;

        // lamplight, from a hair inside the corner so a wall beside it can't hide it
        const px = v.x + c[0] * 0.96 + n[0] * 0.04;
        const py = v.y + c[1] * 0.96 + n[1] * 0.04;
        const pz = v.z + c[2] * 0.96 + n[2] * 0.04;
        for (const l of lamps) {
          const dx = l.at[0] - px;
          const dy = l.at[1] - py;
          const dz = l.at[2] - pz;
          const d = Math.hypot(dx, dy, dz);
          if (d > l.reach) continue;
          const facing = (dx * n[0] + dy * n[1] + dz * n[2]) / d;
          if (facing < -0.15) continue;
          let clear = true;
          for (let s = 0.3; clear && s < d - 0.8; s += 0.4)
            clear = !solid(
              px + (dx * s) / d,
              py + (dy * s) / d,
              pz + (dz * s) / d,
            );
          if (!clear) continue;
          const k =
            ((0.25 + 0.75 * Math.max(0, facing)) *
              (1 - d / l.reach) ** 2 *
              1.9) /
            (0.5 + d * 0.5);
          const to = l.home ? home : cell;
          for (let q = 0; q < 3; q++) data[to + q] += l.colour[q] * k;
        }
      });
    });
  });
  return data;
}
