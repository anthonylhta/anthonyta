/**
 * The inside of the house: a cutaway bamboo room on stilts over its patch of
 * ground. What stands in it is `./furniture`.
 */
import { G } from "./guyue";
import { furnish } from "./furniture";
import { kit, rng, smallPieces, type Kit } from "./voxels";

const BOARDS = ["#7a5a3c", "#6e5035", "#846443", "#684b32"];
/** What shows between the canes. */
const BEHIND = "#6f5f34";

export function buildHouse(essence: string): Kit {
  const r = rng(11);
  const K = kit(r);
  const bit = smallPieces(K);
  const X0 = -7;
  const X1 = 6;
  const Z0 = -6;
  const Z1 = 5;
  const WH = 8;
  // split-bamboo boards over a timber base, and solid walls for the canes to cover
  for (let x = X0 - 1; x <= X1; x++)
    for (let z = Z0 - 1; z <= Z1; z++) {
      const board = z * 3 + Math.floor((x + 20 + (z & 1) * 3) / 5) * 5;
      const wall = x < X0 || z < Z0;
      K.put(x, 0, z, wall ? G.wood : BOARDS[(board + 100) % BOARDS.length]);
      K.box(x, -2, z, x, -1, z, G.wood);
    }
  K.box(X0 - 1, 1, Z0 - 1, X0 - 1, WH, Z1, BEHIND);
  K.box(X0 - 1, 1, Z0 - 1, X1, WH, Z0 - 1, BEHIND);
  furnish(K, essence);
  // stilts, and the ground a storey below
  for (const [x, z] of [
    [X0, Z1],
    [X1, Z1],
    [X1, Z0],
    [-1, Z1],
    [X1, 0],
  ])
    K.box(x, -7, z, x, -3, z, G.post);
  for (let x = X0 - 2; x <= X1 + 3; x++)
    for (let z = Z0 - 2; z <= Z1 + 3; z++) {
      const e = Math.min(x - X0 + 2, X1 + 3 - x, z - Z0 + 2, Z1 + 3 - z);
      if (e === 0 && r.next() < 0.45) continue;
      K.put(x, -8, z, G.grass);
      K.put(x, -9, z, G.dirt);
      for (let y = -10; y > -10 - e * 0.5 - r.next() * 2; y--)
        K.put(x, y, z, G.rock);
    }
  for (let i = 0; i < 60; i++) {
    const k = r.next() * 17,
      front = r.next() < 0.5;
    bit(
      front ? X0 - 1 + k : X1 + 1.5 + r.next() * 1.4,
      -7.4,
      front ? Z1 + 1.5 + r.next() * 1.4 : Z0 - 1 + k * 0.85,
      r.pick([...G.leaf, "#e6b8c8", "#e8e2d4"]),
      0.26,
    );
  }
  for (const [x, z] of [
    [X1 + 2, -5],
    [X1 + 2, -3],
    [X0 - 1, Z1 + 2],
  ]) {
    for (let y = -7.3; y < -1; y += 0.5) bit(x, y, z, r.pick(G.stalk), 0.36);
    for (let q = 0; q < 12; q++)
      bit(
        x + (r.next() - 0.5) * 2,
        -3 + r.next() * 2.4,
        z + (r.next() - 0.5) * 2,
        r.pick(G.leaf),
        0.5,
      );
  }
  return K;
}
