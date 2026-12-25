/**
 * The inside of the house: a cutaway bamboo room on stilts, its things set round a
 * hearth. What each thing is and where it leads is decided in `lib/village`.
 */
import { G, smallPieces } from "./guyue";
import { kit, rng, type Colour, type Kit } from "./voxels";

const FG = "#e8e2d4";
const C = {
  stone: ["#5a544b", "#4d473f", "#625b50"],
  rock: ["#3d362e", "#463e34", "#352f28"],
  wood: ["#6e5a40", "#655238"],
  dark: "#1a1512",
  plaster: ["#cfc6b0", "#c6bca4"],
  plank: ["#7a5f42", "#6f5539", "#836648"],
};
export function buildHouse(essence: string): Kit {
  const r = rng(11);
  const K = kit(r);
  const bit = smallPieces(K);
  const X0 = -7;
  const X1 = 6;
  const Z0 = -6;
  const Z1 = 5;
  const WH = 8;
  // floor planks over a stone foundation
  for (let x = X0 - 1; x <= X1; x++)
    for (let z = Z0 - 1; z <= Z1; z++) {
      K.put(
        x,
        0,
        z,
        x === X0 - 1 || z === Z0 - 1
          ? C.wood
          : (x + z * 3) % 7 === 0
            ? "#5e4630"
            : C.plank,
      );
      K.put(x, -1, z, C.stone);
      K.put(x, -2, z, C.rock);
    }
  const wall: Colour = (_x, y) =>
    y === WH ? r.pick(C.wood) : r.pick(C.plaster);
  K.box(X0 - 1, 1, Z0 - 1, X0 - 1, WH, Z1, wall);
  K.box(X0 - 1, 1, Z0 - 1, X1, WH, Z0 - 1, wall);
  for (const z of [Z0 + 3, Z1]) K.box(X0 - 1, 1, z, X0 - 1, WH, z, C.wood);
  for (const x of [X0 + 5, X1]) K.box(x, 1, Z0 - 1, x, WH, Z0 - 1, C.wood);
  for (let x = -2; x <= 0; x++)
    for (let y = 4; y <= 6; y++) {
      K.del(x, y, Z0 - 1);
      K.glow("window", x, y, Z0 - 1, "#9ec3e0", null, 0.95);
    }
  K.box(-3, 3, Z0 - 1, 1, 3, Z0 - 1, C.wood);

  // door on the left wall (back to the village)
  for (let z = -3; z <= -2; z++)
    for (let y = 1; y <= 4; y++)
      K.put(X0 - 1, y, z, y === 4 ? C.wood : "#2a2018", "door");
  K.put(X0 - 1, 2, -2, "#b08a3e", "door");
  K.box(X0, 0, -3, X0, 0, -2, "#5e4630", "door");

  // training corner — mat, rack, barbell, plates (back left)
  const tr = "training";
  for (let x = X0; x <= X0 + 3; x++)
    for (let z = Z0; z <= Z0 + 2; z++) {
      const v = K.get(x, 0, z);
      if (v) v.c = "#2f3a30";
    }
  K.box(X0, 1, Z0, X0, 4, Z0, "#3a3a3e", tr);
  K.box(X0, 1, Z0 + 2, X0, 4, Z0 + 2, "#3a3a3e", tr);
  K.box(X0 + 1, 3, Z0, X0 + 1, 3, Z0 + 2, "#8c857a", tr);
  for (const z of [Z0, Z0 + 2])
    K.box(X0 + 1, 2, z, X0 + 1, 4, z, "#1f1f22", tr);
  K.box(X0 + 3, 1, Z0, X0 + 3, 1, Z0 + 1, "#2b2b2e", tr);
  K.put(X0, 1, Z0 + 1, "#1f1f22", tr);

  // kitchen — counter along the right wall, a stove with fire, a pot
  const kt = "kitchen";
  K.box(
    1,
    1,
    Z0,
    5,
    2,
    Z0,
    (_x, y) => (y === 2 ? r.pick(C.stone) : r.pick(C.wood)),
    kt,
  );
  K.box(6, 1, Z0, 6, 2, Z0 + 1, C.stone, kt);
  K.put(6, 1, Z0 + 1, C.dark, kt);
  K.glow("fire", 6, 1, Z0 + 1.05, "#f5a524", kt, 0.7);
  K.put(6, 3, Z0, "#6a4630", kt);
  K.put(6, 3, Z0 + 1, "#7a5238", kt);
  K.put(2, 3, Z0, "#c9b98f", kt);
  K.put(3, 3, Z0, "#6f8a6b", kt);
  K.box(1, 5, Z0, 4, 5, Z0, C.wood, kt);
  K.put(1, 6, Z0, "#c9b98f", kt);
  K.put(3, 6, Z0, "#8a5a3a", kt);

  // bed + scale — front left, the blanket in the essence
  const bd = "bed";
  K.box(X0, 1, 2, X0 + 3, 1, Z1, C.wood, bd);
  K.box(X0, 2, 2, X0 + 3, 2, Z1, FG, bd);
  K.box(X0, 2, 3, X0 + 3, 2, Z1, () => (r.next() < 0.85 ? essence : FG), bd);
  K.box(X0, 3, 2, X0, 3, Z1, C.wood, bd);
  K.put(X0 + 5, 1, Z1, "#8c857a", bd);
  K.glow("screen", X0 + 5, 1.55, Z1, "#7fd17f", bd, 0.4);

  // desk + calendar — along the left wall, between the door and the bed
  const dk = "desk";
  K.box(X0, 2, -1, X0 + 1, 2, 1, C.wood, dk);
  for (const [x, z] of [
    [X0 + 1, -1],
    [X0 + 1, 1],
  ])
    K.put(x, 1, z, C.wood, dk);
  K.box(X0, 3, 0, X0, 4, 0, FG, dk);
  K.put(X0, 4, 0, "#c0392f", dk);
  K.glow("lamp", X0, 3, 1, "#ffd27a", dk, 0.6);
  K.put(X0 + 3, 1, 0, C.wood, dk);

  // needs-doing board — on the left wall above the desk, a red pin that burns
  const td = "todo";
  K.box(X0 - 1, 5, -1, X0 - 1, 7, 1, C.plank, td);
  for (const [y, z] of [
    [6, -1],
    [6, 1],
    [5, 0],
  ])
    K.glow("paper", X0 - 0.45, y, z, FG, td, 0.75);
  K.glow("lantern", X0 - 0.4, 7, 0, "#e0553f", td, 0.4);

  // inbox tray — a small table, front middle
  K.box(1, 1, 3, 2, 1, 3, C.wood, "tray");
  K.box(1, 2, 3, 2, 2, 3, C.plank, "tray");
  K.glow("paper", 1.5, 2.45, 3, FG, "tray", 0.8);

  // sealed chest — front right, a cinnabar seal
  const ch = "chest";
  K.box(4, 1, 3, 6, 2, 4, (_x, y) => (y === 2 ? "#5a3a24" : "#6e4a2e"), ch);
  K.box(4, 1, 3, 4, 2, 3, "#b08a3e", ch);
  K.box(6, 1, 4, 6, 2, 4, "#b08a3e", ch);
  K.glow("seal", 5, 1.5, 4.55, "#c0392f", ch, 0.6);

  // everything untagged is the building: bamboo walls and floor over timber
  for (const v of K.vox.values()) {
    if (v.t) continue;
    const wallX = v.x === X0 - 1,
      wallZ = v.z === Z0 - 1;
    if (v.y >= 1 && (wallX || wallZ)) {
      const k = wallX ? v.z : v.x,
        post = (k + 60) % 5 === 0 || v.y === 8;
      v.c = post
        ? G.post
        : v.y === 4
          ? "#8f7a42"
          : k % 2
            ? "#b9a25e"
            : "#a8934f";
    } else if (v.y === 0 && !wallX && !wallZ)
      v.c = r.pick(
        v.z % 3 === 0
          ? ["#7a5f3c", "#83683f"]
          : ["#94784a", "#9c8050", "#8c7046"],
      );
    else if (v.y < 0) v.c = r.pick(G.wood);
  }
  // straw mats under the bed and by the bar
  for (let x = X0; x <= X0 + 3; x++)
    for (let z = Z0; z <= Z0 + 2; z++) {
      const v = K.get(x, 0, z);
      if (v) v.c = "#5f7048";
    }
  // the hearth, sunk in the floor on a woven mat
  for (let x = -3; x <= 1; x++)
    for (let z = -2; z <= 2; z++) {
      const v = K.get(x + 1, 0, z - 1),
        rim = x === -3 || x === 1 || z === -2 || z === 2;
      if (v) v.c = rim ? essence : (x + z) % 2 ? "#4b6b4f" : "#54785a";
    }
  for (let x = -2; x <= 0; x++)
    for (let z = -1; z <= 1; z++) {
      const v = K.get(x + 1, 0, z - 1);
      if (v) v.c = x === -1 && z === 0 ? "#2a211b" : "#4a4a46";
    }
  for (const [x, z, k, c] of [
    [-1, 0, 0.62, "#ffb04a"],
    [-0.7, 0.25, 0.4, "#ff8a3a"],
    [-1.3, -0.2, 0.42, "#ff8a3a"],
    [-1, -0.35, 0.3, "#f0603a"],
  ] as const)
    K.glow("fire", x + 1, 0.75, z - 1, c, null, k);
  K.glow("fire", 0, 1.25, -1, "#ff8a3a", null, 0.3);
  // a kettle on a chain
  for (let y = 2.6; y < 8; y += 0.32) bit(0, y, -1, "#3a3430", 0.13);
  bit(0, 2.2, -1, "#2f2c2a", 0.75);
  bit(0.5, 2.3, -1, "#2f2c2a", 0.26);
  // beams, and lanterns hung from them
  for (let z = Z0 - 1; z <= Z1; z += 0.5) {
    bit(-1, 8.1, z, G.post, 0.4);
    if (z >= -1.5 && z <= -0.5)
      for (const x of [-0.5, 0]) bit(x, 8.1, z, G.post, 0.4);
  }
  for (const [x, z, y] of [
    [-1, 4, 5.6],
    [-1, -4, 6],
  ]) {
    for (let q = y + 0.6; q < 8; q += 0.3) bit(x, q, z, "#6b5a3a", 0.1);
    K.glow("lamp", x, y, z, "#ffb45e", null, 0.75);
    bit(x, y + 0.5, z, G.ridge, 0.6);
    bit(x, y - 0.5, z, G.ridge, 0.5);
  }
  // scrolls on the wall, herbs drying, a jar with something alive in it
  for (const [z, c] of [
    [-5, "#e8e2d4"],
    [3, "#d8cfae"],
    [4.6, "#e8e2d4"],
  ] as const)
    for (let y = 4.4; y < 7; y += 0.45) bit(X0 - 0.42, y, z, c, 0.52);
  for (const x of [3, 4, 5])
    for (let k = 0; k < 3; k++)
      bit(x, 7.2 - k * 0.4, Z0 - 0.3, r.pick(G.leaf), 0.4);
  K.glow("lamp", 5, 3, Z0, "#b7dcb4", null, 0.45);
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
