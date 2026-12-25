/**
 * Inside the wagon: a long canvas-roofed cart cut open on the near side. The bunk
 * is at the far end, the stove in the middle, the weights at the near end, and
 * the camp a few steps down.
 */
import { sitter } from "./people";
import { kit, rng, type Colour, type Kit } from "./voxels";

const W = {
  plank: ["#6b4d34", "#75563b", "#61452e"],
  timber: ["#4e3826", "#573f2b"],
  iron: ["#2c2a2a", "#353232", "#262424"],
  canvas: ["#cdbd97", "#c5b48d", "#d4c5a1"],
  hoop: "#7d6040",
  rope: "#b89a68",
  grass: ["#77703a", "#666436", "#857a40", "#5c6038"],
  trod: ["#6d5a42", "#64523c", "#77634a"],
  slate: ["#4c5054", "#565a5d", "#43474b"],
  deep: ["#363a3f", "#3f4347", "#2f3338"],
  fg: "#e8e2d4",
  leaf: ["#b5532e", "#c96a34", "#a04428", "#d98842"],
  pine: ["#2b4a3a", "#24402f", "#335544"],
};
/** The floor, corner to corner, and the ground below the wheels. */
const X0 = -9;
const X1 = 8;
const Z0 = -4;
const Z1 = 3;
const GY = -6;
/** The hoops' curve: how high the roof is at each step across. */
const roof = (z: number) =>
  4.6 + 3.9 * Math.sqrt(Math.max(0, 1 - ((z + 0.5) / 4.55) ** 2));

export function buildWagon(essence: string): Kit {
  const r = rng(11);
  const K = kit(r);
  const bit = (
    x: number,
    y: number,
    z: number,
    c: string,
    s = 0.5,
    t: string | null = null,
  ) => K.glow("flower", x, y, z, c, t, s);
  // floor, bed of the cart, back side: timber to the waist, canvas above
  for (let x = X0 - 1; x <= X1; x++)
    for (let z = Z0 - 1; z <= Z1; z++) {
      K.put(
        x,
        0,
        z,
        x < X0 || z < Z0 || z === Z1 || x === X1
          ? W.timber
          : z % 2
            ? W.plank
            : ["#7a5a3e", "#705238"],
      );
      K.put(x, -1, z, W.timber);
    }
  const side: Colour = (_x, y) =>
    y <= 2 ? r.pick(W.timber) : r.pick(W.canvas);
  K.box(X0 - 1, 1, Z0 - 1, X1, 5, Z0 - 1, side);
  K.box(X0 - 1, 1, Z0 - 1, X0 - 1, 5, Z1, side);
  K.box(X0 - 1, 3, Z0 - 1, X1, 3, Z0 - 1, W.hoop);
  // the roof curls over the back and stops; the far end is a full canvas gable
  K.box(X0 - 1, 6, Z0 - 1, X1, 6, Z0 - 1, W.canvas);
  K.box(X0 - 1, 7, Z0, X1, 7, Z0, W.canvas);
  for (let x = X0 - 1; x <= X1; x++)
    if (r.next() < 0.93) K.put(x, 8, Z0 + 1, W.canvas);
  for (let z = Z0; z <= Z1; z++)
    for (let y = 6; y <= Math.round(roof(z)) - 1; y++)
      K.put(X0 - 1, y, z, W.canvas);
  // bent hoops all the way over, lanterns hung from them
  for (const x of [-4, 2, 8]) {
    for (let z = -4.8; z <= 3.9; z += 0.22)
      bit(x, roof(z) + 0.1, z, W.hoop, 0.27);
    for (let y = 0.6; y < 5.8; y += 0.3) bit(x, y, 3.95, W.hoop, 0.27);
  }
  // window at the far end, over the bunk, its flap rolled up
  for (let z = -3; z <= -2; z++)
    for (let y = 4; y <= 5; y++) {
      K.del(X0 - 1, y, z);
      K.glow("window", X0 - 1, y, z, "#9ec3e0", null, 0.95);
    }
  for (let z = -3.7; z <= -1.2; z += 0.3)
    bit(X0 - 0.4, 6.2, z, "#e2d5b4", 0.42);

  // bunk + scale
  const bd = "bed";
  K.box(X0, 1, -4, X0 + 3, 1, -1, W.timber, bd);
  K.box(X0, 2, -4, X0 + 3, 2, -1, W.fg, bd);
  K.box(
    X0,
    2,
    -3,
    X0 + 3,
    2,
    -1,
    () => (r.next() < 0.8 ? "#a83c2d" : essence),
    bd,
  );
  K.box(X0, 3, -4, X0, 3, -1, W.timber, bd);
  for (const z of [-3, -2]) bit(X0 + 2.2, 0.98, z + 1.55, "#b08a3e", 0.2);
  K.put(-7, 1, 1, "#8c857a", bd);
  K.glow("screen", -7, 1.55, 1, "#7fd17f", bd, 0.4);
  // folding desk + calendar, a stool
  const dk = "desk";
  K.box(-5, 2, -4, -2, 2, -4, "#8a6a48", dk);
  K.put(-5, 1, -4, W.timber, dk);
  K.put(-2, 1, -4, W.timber, dk);
  K.box(-3, 3, -4, -3, 4, -4, W.fg, dk);
  K.put(-3, 4, -4, "#c0392f", dk);
  K.glow("lamp", -4, 3, -4, "#ffd27a", dk, 0.6);
  bit(-4.9, 2.8, -4, "#5b6f8c", 0.5);
  bit(-4.9, 3.2, -4, "#7f3428", 0.42);
  K.put(-3, 1, -1, "#7a5a3e", dk);
  // needs-doing board
  const td = "todo";
  K.box(-1, 3, -5, 1, 5, -5, "#5e452f", td);
  for (const [x, y] of [
    [-1, 5],
    [1, 5],
    [0, 4],
    [-1, 3.2],
  ])
    K.glow("paper", x, y, -4.4, "#a2967d", td, 0.72);
  K.glow("lantern", 1, 3.5, -4.35, "#e0553f", td, 0.42);
  // iron stove, its pipe out through the roof; shelf of jars; pans on hooks
  const kt = "kitchen";
  K.box(2, 1, -4, 4, 2, -4, W.iron, kt);
  K.box(2, 3, -4, 4, 3, -4, "#3d3a39", kt);
  K.box(4, 4, -4, 4, 9, -4, W.iron);
  bit(4, 9.8, -4, "#3d3a39", 1.25);
  K.glow("fire", 3, 1.7, -3.42, "#ff9a3a", kt, 0.72);
  K.glow("fire", 2.45, 1.45, -3.42, "#ffb04a", kt, 0.3);
  K.glow("fire", 3.55, 1.45, -3.42, "#ff7a3a", kt, 0.3);
  bit(2.5, 3.8, -4, "#6b4030", 0.72, kt);
  bit(2.5, 4.2, -4, "#8a5a3a", 0.5, kt);
  for (const [x, c] of [
    [2, "#54504c"],
    [2.8, "#8a5a3a"],
  ] as const) {
    bit(x, 5.4, -4.35, W.rope, 0.14);
    bit(x, 5, -4.35, c, 0.5);
  }
  K.box(5, 1, -4, 5, 1, -4, "#7a5a3e", kt);
  for (const [x, y, z] of [
    [5, 1.8, -4],
    [4.75, 1.75, -3.6],
  ])
    bit(x, y, z, "#5e452f", 0.42);
  // weights — a barbell on pegs, stone blocks
  const tr = "training";
  for (const x of [6, 8]) bit(x, 3.4, -4.3, W.timber[0], 0.5, tr);
  for (let x = 5.6; x <= 8.4; x += 0.25)
    bit(x, 3.75, -4.1, "#8c857a", 0.24, tr);
  for (const x of [5.7, 8.3])
    for (const [y, z] of [
      [3.3, 0],
      [3.75, 0],
      [4.2, 0],
      [3.75, 0.42],
      [3.75, -0.3],
    ])
      bit(x, y, z - 4.1, "#1f1f22", 0.5, tr);
  K.box(7, 1, -4, 8, 1, -4, "#565a5d", tr);
  K.put(8, 1, -3, "#4c5054", tr);
  bit(8, 1.8, -3, "#3a3a3e", 0.36, tr);
  // inbox tray on a crate; the sealed chest, roped down
  K.box(1, 1, 3, 2, 1, 3, W.timber, "tray");
  K.box(1, 2, 3, 2, 2, 3, "#8a6a48", "tray");
  K.glow("paper", 1.5, 2.45, 3, W.fg, "tray", 0.8);
  const ch = "chest";
  K.box(4, 1, 2, 6, 2, 3, (_x, y) => (y === 2 ? "#5a3a24" : "#6e4a2e"), ch);
  for (const x of [4, 6])
    for (let y = 0.7; y <= 2.6; y += 0.3) bit(x, y, 3.55, "#b08a3e", 0.3, ch);
  K.glow("seal", 5, 1.6, 3.6, "#c0392f", ch, 0.6);
  // rug down the aisle in the rank's colour
  for (let x = -4; x <= 5; x++)
    for (let z = -1; z <= 1; z++) {
      const v = K.get(x, 0, z);
      if (v)
        v.c =
          x === -4 || x === 5 || z !== 0
            ? r.pick(["#8f3327", "#7f2c22"])
            : (x + 20) % 2
              ? "#6b241c"
              : "#b08347";
    }
  // hanging from the hoops: lanterns, a straw hat, herbs, a water skin
  for (const [x, z, y] of [
    [-4, -0.5, 6],
    [2, 0.4, 6.4],
    [8, -0.5, 6.4],
  ]) {
    for (let q = y + 0.6; q < roof(z); q += 0.3) bit(x, q, z, W.rope, 0.12);
    K.glow("lamp", x, y, z, "#ffb45e", null, 0.72);
    bit(x, y + 0.5, z, W.iron[0], 0.56);
    bit(x, y - 0.5, z, W.iron[0], 0.46);
  }
  for (let k = 0; k < 8; k++)
    bit(
      X0 - 0.35,
      4.6 + Math.sin(k * 0.785) * 0.55,
      1.6 + Math.cos(k * 0.785) * 0.55,
      "#c9b06a",
      0.42,
    );
  bit(X0 - 0.15, 4.6, 1.6, "#d8c07a", 0.6);
  for (const x of [-5.6, -5, -4.4])
    for (let k = 0; k < 3; k++)
      bit(
        x,
        5.9 - k * 0.36,
        -4.3,
        r.pick(["#5a7a48", "#7a8a4a", "#8a5a6a"]),
        0.36,
      );

  // --- under the cart: axles, wheels, the pole, the steps ---
  for (const cx of [-6, 5]) {
    K.box(cx, -3, Z0, cx, -3, Z1, W.timber);
    K.box(cx, -2, Z1, cx, -2, Z1, W.timber);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      bit(
        cx + Math.cos(a) * 2.35,
        -3 + Math.sin(a) * 2.35,
        4.3,
        i % 2 ? "#6a4c33" : "#7a5a3e",
        0.66,
      );
    }
    for (let i = 0; i < 8; i++)
      for (let k = 0.5; k < 2.2; k += 0.36) {
        const a = (i / 8) * Math.PI * 2;
        bit(cx + Math.cos(a) * k, -3 + Math.sin(a) * k, 4.3, "#5a422c", 0.3);
      }
    bit(cx, -3, 4.5, "#b08a3e", 0.85);
  }
  for (let x = 9; x <= 13; x += 0.4)
    for (const z of [-1.5, 0.5])
      bit(x, -1.4 - (x - 9) * 0.95, z, "#6a4c33", 0.5);
  const dr = "door";
  for (let k = 0; k < 4; k++)
    K.box(
      -2,
      -1 - k,
      4 + k,
      0,
      -1 - k,
      4 + k,
      k % 2 ? W.plank : ["#7a5a3e"],
      dr,
    );
  for (const x of [-2.6, 0.6])
    for (let y = 0.6; y < 3; y += 0.3) bit(x, y, 3.8, "#8a6a48", 0.3, dr);
  K.glow("lantern", 0.6, 3.3, 3.8, "#f5a524", null, 0.55);

  // --- the ground, and the fire he can see from the steps ---
  const FX = -8,
    FZ = 9;
  for (let x = -14; x <= 12; x++)
    for (let z = -5; z <= 12; z++) {
      const e =
        Math.min(x + 14, 12 - x, z + 5, 12 - z) -
        Math.max(0, x + z - 14) * 0.8 -
        Math.max(0, z - x - 20) * 0.8;
      if (e < 0 || (e < 1 && r.next() < 0.45)) continue;
      const near = Math.hypot(x - FX, z - FZ),
        trod =
          near < 3 ||
          (z > 6 && Math.abs(x + 1 + (z - 7) * 0.5) < 2) ||
          z === 4 ||
          z === 5;
      K.put(x, GY, z, trod ? W.trod : W.grass);
      K.put(x, GY - 1, z, ["#5a4634", "#4d3b2c"]);
      for (
        let y = GY - 2;
        y > GY - 2 - Math.min(e, 6) * 0.55 - r.next() * 1.6;
        y--
      )
        K.put(x, y, z, y < GY - 3 ? W.deep : W.slate);
    }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    bit(
      FX + Math.cos(a) * 1.2,
      GY + 0.7,
      FZ + Math.sin(a) * 1.2,
      r.pick(W.slate),
      0.6,
    );
  }
  for (const [x, z, s, c, y] of [
    [0, 0, 0.8, "#ffb04a", 1],
    [0.4, 0.3, 0.5, "#ff8a3a", 0.9],
    [-0.4, 0, 0.5, "#ff8a3a", 1],
    [0, 0, 0.42, "#ff6a3a", 1.8],
  ] as const)
    K.glow("fire", FX + x, GY + y, FZ + z, c, null, s);
  // two at the fire: someone with long white hair, and a guard
  for (const [x, z] of [
    [FX - 2.5, FZ - 0.4],
    [FX + 0.5, FZ - 2.7],
  ]) {
    bit(x, GY + 0.7, z, "#5a422c", 0.9);
    bit(x, GY + 0.7, z + 0.6, "#4e3826", 0.6);
  }
  sitter(K, FX - 2.5, GY + 1.15, FZ - 0.4, Math.PI / 2, {
    coat: "#8fa3b8",
    hair: "#dfe5ea",
    long: true,
  });
  sitter(K, FX + 0.5, GY + 1.15, FZ - 2.7, 0, {
    coat: "#7a5238",
    hair: "#1d1815",
    hat: true,
  });
  // a pine at each end, leaves blown under the wheels, crates by the pole
  for (const [x, z, h] of [
    [11, -3, 8],
    [-12, 0, 7],
  ]) {
    for (let y = 1; y <= 2; y++) K.put(x, GY + y, z, W.timber);
    for (let y = 2; y <= h; y++) {
      const w =
        y > h - 2 ? 0 : (h - y) % 3 === 0 ? 1 : (h - y) / h > 0.45 ? 1 : 0;
      for (let a = -w; a <= w; a++)
        for (let b = -w; b <= w; b++)
          if (
            Math.abs(a) + Math.abs(b) < 2 * w + (w ? 0 : 1) &&
            !K.has(x + a, GY + y, z + b)
          )
            K.put(x + a, GY + y, z + b, W.pine);
    }
  }
  K.box(8, GY + 1, 6, 9, GY + 2, 7, W.plank);
  K.put(7, GY + 1, 7, W.timber);
  bit(8.5, GY + 2.9, 6.5, "#c9b98f", 0.9);
  bit(7, GY + 1.8, 7, "#7f3428", 0.7);
  for (let i = 0; i < 90; i++) {
    const x = -13 + r.next() * 24,
      z = 4 + r.next() * 7;
    if (K.has(Math.round(x), GY, Math.round(z)))
      bit(
        x,
        GY + 0.58,
        z,
        r.pick(r.next() < 0.6 ? W.leaf : ["#8a8246", "#9a8f50"]),
        0.24,
      );
  }
  return K;
}
