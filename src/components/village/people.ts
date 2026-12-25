/**
 * The other people in a place: small figures built from solid pieces, no two
 * voxels of them on the grid. They don't move; the resident is the one who does.
 */
import type { Kit } from "./voxels";

export interface Person {
  coat: string;
  hair: string;
  /** Hair down the back. */
  long?: boolean;
  /** A straw hat in place of a bare head. */
  hat?: boolean;
}

const SKIN = "#d9b896";
const BOOT = "#2f2c2a";

/** Someone sitting on a log or a crate whose top is at `y`, facing `turn`
 *  (radians from +z towards +x), knees bent and hands to the fire. */
export function sitter(
  K: Kit,
  x: number,
  y: number,
  z: number,
  turn: number,
  { coat, hair, long, hat }: Person,
) {
  const fx = Math.sin(turn);
  const fz = Math.cos(turn);
  /** `f` forward, `s` to the side, `u` up. */
  const at = (f: number, s: number, u: number, c: string, size: number) =>
    K.glow(
      "flower",
      x + fx * f + fz * s,
      y + u,
      z + fz * f - fx * s,
      c,
      null,
      size,
    );
  for (const s of [-0.2, 0.2]) {
    at(0, s, 0.25, coat, 0.46);
    at(0, s, 0.62, coat, 0.44);
    at(0.02, s, 0.96, coat, 0.42);
    at(0.36, s, 0.2, coat, 0.36);
    at(0.68, s, 0.18, coat, 0.34);
    at(0.8, s, -0.14, BOOT, 0.28);
    at(0.86, s, -0.42, BOOT, 0.3);
    at(0.14, s * 2.2, 0.82, coat, 0.28);
    at(0.38, s * 2, 0.62, coat, 0.26);
    at(0.6, s * 1.5, 0.56, SKIN, 0.2);
  }
  at(0.05, 0, 1.48, SKIN, 0.56);
  at(-0.1, 0, 1.62, hair, 0.58);
  if (long)
    for (let k = 0; k < 5; k++)
      at(-0.34, 0, 1.3 - k * 0.27, hair, 0.42 - k * 0.03);
  if (hat) {
    at(0, 0, 2.02, "#b79a5a", 0.46);
    for (const [f, s] of [
      [0.36, 0],
      [-0.36, 0],
      [0, 0.36],
      [0, -0.36],
    ])
      at(f, s, 1.84, "#a08a55", 0.4);
  }
}
