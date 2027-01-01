/**
 * Pieces: boxes of any size, for the things a whole voxel is too coarse to draw (a
 * cane, a wok, a brush). Plain data on the kit like its voxels, so what stands in
 * the way can be read off them without WebGL; `addPieces` in `./piecemesh` draws them.
 */
import type { Kit } from "./voxels";

/** Every measure is in voxels; `x y z` is the middle. */
export interface Piece {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  c: string;
  /** The place it belongs to, as on a voxel. */
  t: string | null;
  /** Turned about the upright, in radians. */
  turn?: number;
  /** Its height runs along this direction instead of up. */
  along?: readonly [number, number, number];
}

type At = readonly [x: number, y: number, z: number];

/** The top of a house's floor: a voxel is centred on its cell. */
export const FLOOR = 0.5;
const KNOT = "#84703a";

/** The ways to add a piece to a kit, all for one place (`null` for the building). */
export function pieceTools(K: Kit, t: string | null) {
  /** A box round its middle. */
  const at = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: string,
    turn = 0,
  ) => K.pieces.push({ x, y, z, w, h, d, c, t, turn });
  /** A box standing on a height. */
  const on = (
    x: number,
    z: number,
    y: number,
    w: number,
    h: number,
    d: number,
    c: string,
    turn = 0,
  ) => at(x, y + h / 2, z, w, h, d, c, turn);
  /** A square stick from one point to another. */
  const rod = (a: At, b: At, s: number, c: string) => {
    const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const h = Math.hypot(dx, dy, dz);
    K.pieces.push({
      x: (a[0] + b[0]) / 2,
      y: (a[1] + b[1]) / 2,
      z: (a[2] + b[2]) / 2,
      w: s,
      h,
      d: s,
      c,
      t,
      along: [dx / h, dy / h, dz / h],
    });
  };
  const glow = (
    kind: string,
    x: number,
    y: number,
    z: number,
    c: string,
    s: number,
  ) => K.glow(kind, x, y, z, c, t, s);
  /** Bamboo: a stick with its joints showing, upright or along x or z. */
  const cane = (
    x: number,
    z: number,
    y: number,
    h: number,
    c: string,
    s = 0.42,
    shift = 0,
  ) => {
    on(x, z, y, s, h, s, c);
    for (let k = y + 0.9 + shift; k < y + h - 0.2; k += 1.9)
      on(x, z, k, s + 0.07, 0.12, s + 0.07, KNOT);
  };
  const caneX = (
    x0: number,
    x1: number,
    y: number,
    z: number,
    c: string,
    s = 0.3,
  ) => {
    at((x0 + x1) / 2, y, z, x1 - x0, s, s, c);
    for (let x = x0 + 0.5; x < x1; x += 1.5)
      at(x, y, z, 0.1, s + 0.06, s + 0.06, KNOT);
  };
  const caneZ = (
    z0: number,
    z1: number,
    y: number,
    x: number,
    c: string,
    s = 0.3,
  ) => {
    at(x, y, (z0 + z1) / 2, s, s, z1 - z0, c);
    for (let z = z0 + 0.5; z < z1; z += 1.5)
      at(x, y, z, s + 0.06, s + 0.06, 0.1, KNOT);
  };
  const jar = (
    x: number,
    z: number,
    y: number,
    s: number,
    c: string,
    lid: string,
  ) => {
    on(x, z, y, s * 0.7, s * 0.2, s * 0.7, c);
    on(x, z, y + s * 0.2, s, s * 0.55, s, c);
    on(x, z, y + s * 0.75, s * 0.65, s * 0.15, s * 0.65, c);
    on(x, z, y + s * 0.9, s * 0.75, s * 0.14, s * 0.75, lid);
  };
  /** A wheel facing along x, its rim stepped. */
  const wheel = (
    x: number,
    y: number,
    z: number,
    r: number,
    d: number,
    c: string,
  ) => {
    at(x, y, z, d, r, r * 2, c);
    at(x, y, z, d + 0.02, r * 1.72, r * 1.72, c);
    at(x, y, z, d, r * 2, r, c);
  };
  return { at, on, rod, glow, cane, caneX, caneZ, jar, wheel };
}

/** The cells pieces stand in, as `x,z`: whatever is between his shins and his
 *  chest and comes near the middle of a cell. A mat or a cushion is not, and
 *  the door is there to be walked through. */
export function cellsInTheWay(pieces: readonly Piece[]): Set<string> {
  const cells = new Set<string>();
  const near = 0.1;
  for (const p of pieces) {
    if (p.t === "door") continue;
    const [ax, ay, az] = p.along ?? [0, 1, 0];
    const half = (side: number, lean: number) =>
      (side + Math.abs(lean) * p.h) / 2;
    const w = half(p.w, ax);
    const d = half(p.d, az);
    const h = (Math.abs(ay) * p.h) / 2;
    if (p.y + h < 1.1 || p.y - h > 3) continue;
    for (let x = Math.ceil(p.x - w - near); x <= p.x + w + near; x++)
      for (let z = Math.ceil(p.z - d - near); z <= p.z + d + near; z++)
        cells.add(`${x},${z}`);
  }
  return cells;
}
