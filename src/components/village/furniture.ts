/**
 * What the house in Gu Yue is made of and filled with: bamboo canes, straw, paper,
 * clay and stone, the same stuff as the village outside. Each thing is one function
 * and carries its place's id; where that leads is decided in `lib/village`.
 */
import * as THREE from "three";
import { G } from "./guyue";
import { FLOOR as F, pieceTools } from "./pieces";
import type { Kit } from "./voxels";

/** The faces of the left wall and the back wall. */
const WL = -7.5;
const WB = -6.5;
const X0 = -7;
const Z0 = -6;
/** Where the canes end and the straw starts. */
const WY = 8.5;

const CREAM = "#e9dfc6";
const PAPER = "#f2ead6";
const BRASS = "#c79a45";
const IRON = "#3b3c42";
const CLAY = "#a9623f";
const RED = "#b23a2c";
const TIMBER = "#5c4630";
const DARK = "#4a3524";
const ROPE = "#c9b27a";
const MAT = "#b7a567";
const MAT_EDGE = "#c8b679";
const POT = "#4b4c53";
const CANE = ["#b9a25e", "#a08a4a", "#ad9654", "#c2ad6c"];
const STRAW = G.straw;
const WOOD = G.wood[1];
const POST = G.post;
const ROCK = G.rock;
const GREEN = G.stalk;

/** The rank's essence, and a deeper and a paler one. */
interface Shades {
  essence: string;
  deep: string;
  pale: string;
}

/** Walls: canes side by side, lashed to cross poles; a straw eave along the top, as outside. */
function walls(K: Kit) {
  const { on, cane, caneX, caneZ } = pieceTools(K, null);
  for (let i = 0; i < 24; i++) {
    const z = -6.25 + i * 0.5;
    cane(WL + 0.1, z, F, WY - F, CANE[(i * 5) % 4], 0.46, (i % 3) * 0.55);
  }
  for (let i = 0; i < 28; i++) {
    const x = -7.25 + i * 0.5,
      c = CANE[(i * 7 + 1) % 4];
    if (x > 6.5) continue;
    if (x > -2.6 && x < 0.6) {
      cane(x, WB + 0.1, F, 3, c, 0.46, (i % 3) * 0.55);
      on(x, WB + 0.1, 7.6, 0.46, WY - 7.6, 0.46, c);
    } else cane(x, WB + 0.1, F, WY - F, c, 0.46, (i % 3) * 0.55);
  }
  for (const y of [3.35, 7.9]) {
    caneZ(-6.5, 5.5, y, WL + 0.42, POST, 0.3);
    if (y > 5) caneX(-7.5, 6.5, y, WB + 0.42, POST, 0.3);
    else {
      caneX(-7.5, -2.6, y, WB + 0.42, POST, 0.3);
      caneX(0.6, 6.5, y, WB + 0.42, POST, 0.3);
    }
  }
  for (const [x, z] of [
    [WL + 0.35, WB + 0.35],
    [WL + 0.3, 5.2],
    [6.2, WB + 0.3],
  ] as const) {
    on(x, z, F, 0.75, WY - F, 0.75, "#6e5a36");
    for (const y of [3.1, 7.6]) on(x, z, y, 0.85, 0.45, 0.85, ROPE);
  }
  for (let i = 0; i < 13; i++) {
    const z = -7 + i;
    for (const [dx, y, w] of [
      [-0.55, WY - 0.05, 2.1],
      [-0.75, WY + 0.5, 1.35],
    ] as const)
      on(
        WL + dx + 0.35,
        z,
        y,
        w,
        0.6,
        1,
        STRAW[(i * 2 + (y > WY ? 1 : 0)) % 3],
      );
    on(WL + 0.48, z + (i % 2) * 0.2, WY - 0.35, 0.3, 0.4, 0.55, STRAW[i % 3]);
  }
  for (let i = 0; i < 14; i++) {
    const x = -6.5 + i;
    for (const [dz, y, w] of [
      [-0.55, WY - 0.05, 2.1],
      [-0.75, WY + 0.5, 1.35],
    ] as const)
      on(
        x,
        WB + dz + 0.35,
        y,
        1,
        0.6,
        w,
        STRAW[(i * 2 + 1 + (y > WY ? 1 : 0)) % 3],
      );
    on(
      x + (i % 2) * 0.2,
      WB + 0.48,
      WY - 0.35,
      0.55,
      0.4,
      0.3,
      STRAW[(i + 1) % 3],
    );
  }
}

/** Window: a wooden lattice like the ones outside, over a sill, the mountains behind. */
function window(K: Kit) {
  const { at, on, glow } = pieceTools(K, null);
  for (let x = -2; x <= 0; x++)
    for (let y = 4; y <= 7; y++) {
      K.del(x, y, Z0 - 1);
      glow("window", x, y, Z0 - 1.1, "#9ec3e0", 1);
    }
  for (let i = 0; i < 14; i++) {
    const x = -2.45 + i * 0.223,
      far = 1.5 + 1.1 * Math.abs(Math.sin(i * 0.42 + 0.6)) + (i % 3) * 0.08,
      near = 0.7 + 0.8 * Math.abs(Math.sin(i * 0.5 + 2.1)) + (i % 2) * 0.08;
    on(x, WB - 0.14, 3.55, 0.224, far, 0.04, "#6f8a96");
    on(x, WB - 0.1, 3.55, 0.224, near, 0.04, "#40594f");
  }
  for (const y of [3.45, 7.6]) at(-1, y, WB + 0.25, 3.9, 0.34, 0.6, TIMBER);
  for (const x of [-2.75, 0.75]) at(x, 5.5, WB + 0.2, 0.34, 4.4, 0.5, TIMBER);
  for (const x of [-1.9, -0.1]) at(x, 5.5, WB + 0.02, 0.16, 4, 0.16, TIMBER);
  for (const y of [4.7, 6.5]) at(-1, y, WB + 0.02, 3.3, 0.16, 0.16, TIMBER);
  for (const y of [5.1, 6.1]) at(-1, y, WB + 0.02, 1.3, 0.14, 0.14, TIMBER);
  for (const x of [-1.5, -0.5]) at(x, 5.6, WB + 0.02, 0.14, 1.1, 0.14, TIMBER);
}

/** Hearth: a square stone pit in straw mats, an iron pot hung from a bamboo frame. */
function hearth(K: Kit, { deep }: Shades) {
  const { on, rod, glow, caneX } = pieceTools(K, null);
  for (const [x, z, w, d] of [
    [-2.05, -1, 1.7, 5],
    [2.05, -1, 1.7, 5],
    [0, -2.95, 2.4, 1.1],
    [0, 0.95, 2.4, 1.1],
  ] as const) {
    on(x, z, F, w, 0.1, d, MAT_EDGE);
    on(x, z, F + 0.01, w - 0.3, 0.11, d - 0.3, MAT);
    for (const s of [-1, 1])
      if (w < d) on(x + s * (w / 2 - 0.1), z, F + 0.02, 0.2, 0.12, d, deep);
      else on(x, z + s * (d / 2 - 0.1), F + 0.02, w, 0.12, 0.2, deep);
  }
  on(0, -1, F, 2.1, 0.12, 2.1, "#2a2320");
  for (let i = -1; i <= 1; i++)
    for (const s of [-1, 1]) {
      on(
        i * 0.76,
        -1 + s * 1.02,
        F,
        0.72,
        0.42 + ((i + 2) % 2) * 0.08,
        0.46,
        ROCK[(i + 4) % 3],
      );
      on(
        s * 1.02,
        -1 + i * 0.76,
        F,
        0.46,
        0.44 + ((i + 3) % 2) * 0.08,
        0.72,
        ROCK[(i + 5) % 3],
      );
    }
  for (const r of [0.4, 1.97])
    on(0, -1, F + 0.16, 1.3, 0.24, 0.26, "#4a2f1e", r);
  for (const [x, y, z, k, c] of [
    [0, 1.0, -1, 0.5, "#ffb04a"],
    [0.28, 0.92, -0.8, 0.36, "#ff8a3a"],
    [-0.28, 0.92, -1.15, 0.36, "#ff8a3a"],
  ] as const)
    glow("fire", x, y, z, c, k);
  for (const s of [-1, 1]) {
    rod([s * 1.35, F, -1.55], [s * 1.35, 3.5, -1], 0.17, GREEN[0]);
    rod([s * 1.35, F, -0.45], [s * 1.35, 3.5, -1], 0.17, GREEN[2]);
  }
  caneX(-1.7, 1.7, 3.5, -1, GREEN[1], 0.22);
  on(0, -1, 2.55, 0.08, 0.95, 0.08, IRON);
  on(0, -1, 1.65, 0.7, 0.16, 0.7, POT);
  on(0, -1, 1.8, 1, 0.46, 1, POT);
  on(0, -1, 2.26, 0.85, 0.12, 0.85, WOOD);
  on(0, -1, 2.38, 0.2, 0.14, 0.2, DARK);
  for (const [x, z, c] of [
    [-2, 0, RED],
    [1.2, 1.9, deep],
  ] as const) {
    on(x, z, F + 0.1, 1.15, 0.26, 1.15, c);
    on(x, z, F + 0.34, 0.85, 0.08, 0.85, c);
  }
}

/** Door: lashed canes under a straw lintel, a split cloth, a straw mat. */
function door(K: Kit) {
  const { at, on, cane, caneZ } = pieceTools(K, "door");
  for (let i = 0; i < 4; i++)
    cane(
      WL + 0.36,
      -3.22 + i * 0.48,
      F,
      3.7,
      i % 2 ? GREEN[2] : GREEN[0],
      0.42,
      (i % 2) * 0.5,
    );
  for (const y of [1.3, 3.1]) caneZ(-3.45, -1.55, y, WL + 0.64, POST, 0.2);
  for (const z of [-3.65, -1.35]) on(WL + 0.42, z, F, 0.4, 4.3, 0.34, TIMBER);
  at(WL + 0.5, 4.85, -2.5, 0.6, 0.36, 3, TIMBER);
  for (let i = 0; i < 4; i++)
    on(WL + 0.6, -3.65 + i * 0.77, 5, 0.95, 0.34, 0.77, STRAW[i % 3]);
  for (const z of [-3, -2]) at(WL + 0.78, 4.42, z, 0.1, 0.62, 0.92, RED);
  at(WL + 0.84, 4.45, -2.5, 0.06, 0.26, 0.9, "#e0b64e");
  on(X0 + 0.7, -2.5, F, 1.3, 0.1, 1.9, MAT_EDGE);
}

/** Training: a wooden man, stone locks, a bamboo pole with stone wheels, on a straw mat. */
function training(K: Kit) {
  const { at, on, rod, caneX, wheel } = pieceTools(K, "training");
  on(-4.95, -4.75, F, 3.9, 0.12, 2.9, MAT);
  for (const z of [-6.1, -3.4])
    on(-4.95, z, F + 0.01, 3.9, 0.13, 0.22, "#8a3b2e");
  for (let i = 0; i < 3; i++)
    on(-4.95, -5.45 + i * 0.7, F + 0.01, 3.9, 0.12, 0.08, "#a08f55");
  on(-6.2, -5.4, F, 1.2, 0.26, 1.2, ROCK[0]);
  on(-6.2, -5.4, F + 0.2, 0.68, 4, 0.68, "#8a6844");
  for (const y of [1.6, 3.9]) on(-6.2, -5.4, y, 0.78, 0.2, 0.78, ROPE);
  on(-6.2, -5.4, 4.5, 0.5, 0.35, 0.5, "#74563a");
  for (const [y, dx, dz] of [
    [3.7, 0.65, 0.2],
    [3.3, 0.2, 0.7],
    [2.5, 0.65, 0.1],
  ] as const)
    at(
      -6.2 + dx * 0.95,
      y,
      -5.4 + dz * 0.95,
      dx > dz ? 1.1 : 0.2,
      0.2,
      dx > dz ? 0.2 : 1.1,
      "#a9875a",
    );
  rod([-6.1, 1.9, -5.2], [-5.2, 1.1, -4.9], 0.22, "#a9875a");
  caneX(-4.95, -1.95, 1.35, -5.85, GREEN[1], 0.2);
  for (const x of [-4.55, -2.35]) {
    wheel(x, 1.35, -5.85, 0.62, 0.4, ROCK[1]);
    at(x, 1.35, -5.85, 0.48, 0.32, 0.32, ROCK[0]);
  }
  for (const [x, z, s, c] of [
    [-3.3, -4.5, 1, ROCK[1]],
    [-2.5, -4.9, 0.8, ROCK[0]],
  ] as const) {
    on(x, z, F + 0.1, 0.9 * s, 0.55 * s, 0.5 * s, c);
    for (const d of [-0.33, 0.33])
      on(x + d * s, z, F + 0.1 + 0.55 * s, 0.22 * s, 0.36 * s, 0.4 * s, c);
    on(x, z, F + 0.1 + 0.88 * s, 0.9 * s, 0.2 * s, 0.4 * s, c);
  }
  for (const [i, c] of [
    [0, "#a9875a"],
    [1, GREEN[0]],
    [2, "#8a6844"],
  ] as const) {
    rod([-4.7 + i * 0.5, F, -5.95], [-4.7 + i * 0.5, 5.6, WB + 0.5], 0.17, c);
  }
  at(-4.2, 5.1, WB + 0.5, 1.5, 0.2, 0.2, TIMBER);
  at(-4.7, 5.75, WB + 0.5, 0.26, 0.7, 0.1, "#a9adb4");
  at(-4.7, 5.35, WB + 0.52, 0.34, 0.24, 0.2, RED);
}

/** Kitchen: a clay range with a wok and steamer, a chopping stump, water jars, a shelf of gourds. */
function kitchen(K: Kit) {
  const { at, on, rod, glow, caneX, jar } = pieceTools(K, "kitchen");
  on(4.9, -5.85, F, 3.2, 1.7, 1.5, "#b5835c");
  on(4.9, -5.85, F + 1.7, 3.35, 0.2, 1.65, "#c0906a");
  for (let i = 0; i < 4; i++)
    on(3.7 + i * 0.82, -5.85, F, 0.76, 0.34, 1.62, ROCK[i % 3]);
  for (const x of [4.15, 5.7]) {
    at(x, 1.5, -5.08, 0.8, 0.85, 0.06, "#241612");
    at(x, 1.98, -5.06, 0.95, 0.16, 0.1, "#8c5d3f");
    glow("fire", x, 1.32, -5.06, "#ff9a3a", 0.4);
  }
  const ty1 = F + 1.9;
  on(4.15, -5.8, ty1, 0.8, 0.14, 0.8, IRON);
  on(4.15, -5.8, ty1 + 0.12, 1.2, 0.2, 1.2, IRON);
  on(4.15, -5.8, ty1 + 0.3, 1, 0.06, 1, "#d9c48a");
  for (const s of [-1, 1])
    at(4.15 + s * 0.68, ty1 + 0.34, -5.8, 0.16, 0.14, 0.34, IRON);
  for (let i = 0; i < 3; i++) {
    on(
      5.7,
      -5.8,
      ty1 + i * 0.36,
      1.05,
      0.3,
      1.05,
      i % 2 ? "#c9ad6b" : "#b99b58",
    );
    on(5.7, -5.8, ty1 + 0.28 + i * 0.36, 1.12, 0.1, 1.12, "#8f7640");
  }
  on(5.7, -5.8, ty1 + 1.1, 0.8, 0.14, 0.8, "#b99b58");
  on(5.7, -5.8, ty1 + 1.22, 0.22, 0.14, 0.22, WOOD);
  jar(2.45, -5.8, F, 1.5, "#3f6670", WOOD);
  jar(1.25, -6, F, 1.05, "#5f7a4a", ROPE);
  on(1.5, -4.95, F, 0.75, 0.9, 0.75, "#8a6844");
  on(1.5, -4.95, F + 0.9, 0.68, 0.05, 0.68, "#c9a777");
  on(1.45, -4.95, F + 0.95, 0.5, 0.16, 0.2, "#d98a4a", 0.4);
  rod([1.7, 1.5, -4.8], [2, 1.75, -4.6], 0.1, DARK);
  caneX(1.2, 6, 4.55, -5.95, GREEN[0], 0.2);
  caneX(1.2, 6, 4.55, -5.7, GREEN[1], 0.2);
  caneX(1.2, 6, 4.55, -5.45, GREEN[2], 0.2);
  for (const x of [1.5, 5.7]) {
    rod([x, 4.6, -5.5], [x, 5.9, WB + 0.4], 0.09, ROPE);
    rod([x, 4.5, -5.5], [x, 3.5, WB + 0.4], 0.16, POST);
  }
  (
    [
      [1.95, 0.7, "#a9623f"],
      [2.8, 0.55, "#c9b98f"],
      [3.55, 0.75, "#4f6b55"],
      [5.1, 0.6, "#7a5a3e"],
    ] as const
  ).forEach(([x, s, c]) => jar(x, -5.72, 4.65, s, c, ROPE));
  on(4.35, -5.72, 4.65, 0.62, 0.45, 0.62, "#c98a3c");
  on(4.35, -5.72, 5.08, 0.4, 0.34, 0.4, "#d79a4a");
  on(4.35, -5.72, 5.4, 0.12, 0.2, 0.12, GREEN[2]); // a gourd
  for (const [x, c, d] of [
    [1.7, "#6f8f4a", "#86a256"],
    [2.4, "#c0503a", "#a8412f"],
    [3.1, "#e6dcc0", "#d4c8a4"],
    [5.2, "#c0503a", "#a8412f"],
  ] as const) {
    at(x, 7.55, WB + 0.62, 0.08, 0.5, 0.08, ROPE);
    for (let k = 0; k < 4; k++)
      at(
        x + (k % 2 ? 0.1 : -0.1),
        7.25 - k * 0.27,
        WB + 0.62,
        0.34,
        0.28,
        0.3,
        k % 2 ? c : d,
      );
  }
  glow("lamp", 3.55, 6.9, WB + 0.75, "#b7dcb4", 0.3);
  on(3.55, WB + 0.75, 7.06, 0.4, 0.1, 0.4, ROPE);
  at(3.55, 7.4, WB + 0.68, 0.06, 0.6, 0.06, ROPE);
}

/** Bed: a bamboo platform with a straw mat, a quilt, a roll pillow; a hanging scale at its foot. */
function bed(K: Kit, { deep, pale, essence }: Shades) {
  const { at, on, rod, cane, caneX } = pieceTools(K, "bed");
  for (let i = 0; i < 9; i++)
    on(
      -5.5,
      1.75 + i * 0.44,
      F + 0.42,
      4,
      0.34,
      0.4,
      i % 2 ? CANE[0] : CANE[1],
    );
  for (const x of [-7.15, -3.75])
    for (const z of [1.8, 5.2])
      cane(x, z, F, z < 2 ? 1.5 : 1.1, GREEN[2], 0.4, -0.3);
  caneX(-7.35, -3.55, F + 1.5, 1.75, GREEN[0], 0.3);
  on(-5.5, 3.5, F + 0.76, 3.7, 0.26, 3.6, MAT_EDGE);
  on(-5.5, 3.5, F + 1, 3.45, 0.2, 3.4, CREAM);
  for (const x of [-6.3, -4.6]) {
    on(x, 2.15, F + 1.18, 1.4, 0.34, 0.5, ROPE);
    for (const s of [-0.6, 0.6])
      on(x + s, 2.15, F + 1.16, 0.16, 0.38, 0.54, RED);
  }
  on(-5.5, 4.15, F + 0.84, 3.72, 0.46, 2.35, essence);
  on(-5.5, 3.05, F + 1.16, 3.74, 0.2, 0.42, CREAM);
  for (const [x, z] of [
    [-6.6, 3.7],
    [-5.5, 4.3],
    [-4.4, 3.7],
    [-6.6, 4.9],
    [-4.4, 4.9],
  ] as const) {
    on(x, z, F + 1.29, 0.5, 0.04, 0.5, deep, 0.785);
    on(x, z, F + 1.31, 0.22, 0.05, 0.22, pale, 0.785);
  }
  on(-2, 5, F, 1.3, 0.16, 0.9, WOOD);
  on(-2, 5, F + 0.1, 0.2, 2, 0.2, TIMBER);
  at(-2, 2.5, 5, 1.9, 0.16, 0.16, "#8a6844");
  for (const s of [-1, 1]) {
    for (const d of [-0.25, 0.25])
      rod([-2 + s * 0.82, 2.5, 5], [-2 + s * 0.82 + d, 1.55, 5], 0.05, ROPE);
    on(-2 + s * 0.82, 5, 1.45, 0.74, 0.12, 0.7, BRASS);
  }
  on(-2.82, 5, 1.56, 0.36, 0.3, 0.36, ROCK[1]);
  on(-1.18, 5, 1.56, 0.44, 0.22, 0.44, "#e6dcc0");
}

/** Desk: a low table with scrolls, brush and ink; the stump he sits on. */
function desk(K: Kit) {
  const { at, on, glow } = pieceTools(K, "desk");
  on(-6.45, 0, F + 1.35, 1.6, 0.22, 2.8, "#7b5d40");
  for (const z of [-1.2, 1.2]) {
    on(-6.45, z, F, 1.3, 1.35, 0.24, "#6e5238");
  }
  const dt = F + 1.57;
  on(-6.3, -0.1, dt, 0.95, 0.05, 1.3, PAPER);
  for (const s of [-1, 1])
    on(-6.3, -0.1 + s * 0.7, dt, 1.1, 0.2, 0.2, "#8a3b2e");
  for (const [a, l] of [
    [-0.25, 0.8],
    [0, 0.95],
    [0.25, 0.6],
  ] as const)
    on(-6.3 + a, -0.1 - (0.95 - l) / 2, dt + 0.05, 0.1, 0.02, l, "#4a443c");
  on(-6.9, 0.95, dt, 0.5, 0.14, 0.36, "#2b2b2e");
  on(-6.3, 1.05, dt, 0.34, 0.44, 0.34, GREEN[2]);
  for (const [a, b] of [
    [0.06, 0.05],
    [-0.08, -0.03],
  ] as const) {
    at(-6.3 + a, dt + 0.68, 1.05 + b, 0.08, 0.6, 0.08, "#c9a777");
    at(-6.3 + a, dt + 1.04, 1.05 + b, 0.12, 0.2, 0.12, "#2b2b2e");
  }
  on(-6.95, -1.05, dt, 0.36, 0.12, 0.36, CLAY);
  glow("lamp", -6.95, dt + 0.3, -1.05, "#ffd27a", 0.3);
  on(-4, 0, F, 0.95, 0.9, 0.95, "#8a6844");
  on(-4, 0, F + 0.9, 0.86, 0.1, 0.86, "#c9a777");
  on(-4, 0, F + 0.3, 1.02, 0.12, 1.02, "#74563a");
}

/** Needs-doing: wooden tallies hung in rows from a cane, the red one burning. */
function todo(K: Kit) {
  const { at, glow, caneZ } = pieceTools(K, "todo");
  for (const y of [7.25, 5.55])
    caneZ(-1.5, 1.7, y, WL + 0.62, GREEN[y > 6 ? 0 : 2], 0.24);
  (
    [
      [7.25, -1.1, "#c9a777"],
      [7.25, -0.35, "#d8bd8c"],
      [7.25, 0.4, "#b8935f"],
      [7.25, 1.15, "#d8bd8c"],
      [5.55, -0.9, "#d8bd8c"],
      [5.55, -0.1, "#c9a777"],
      [5.55, 0.75, "#d8bd8c"],
    ] as const
  ).forEach(([y, z, c]) => {
    at(WL + 0.66, y - 0.22, z, 0.06, 0.24, 0.06, RED);
    at(WL + 0.66, y - 0.85, z, 0.12, 1.1, 0.5, c);
    for (let k = 0; k < 3; k++)
      at(
        WL + 0.74,
        y - 0.58 - k * 0.24,
        z + (k % 2) * 0.05,
        0.03,
        0.12,
        0.26,
        DARK,
      );
  });
  glow("lantern", WL + 0.8, 7.28, -0.35, "#e0553f", 0.26);
}

/** Inbox: letters in a woven basket on a stump table. */
function tray(K: Kit) {
  const { on } = pieceTools(K, "tray");
  on(1.5, 3, F, 0.9, 0.9, 0.8, "#74563a");
  on(1.5, 3, F + 0.9, 2.1, 0.2, 1.35, "#8a6844");
  const tt = F + 1.1;
  for (const [y, c] of [
    [0, "#b99b58"],
    [0.16, "#c9ad6b"],
    [0.32, "#a88a4a"],
  ] as const) {
    for (const s of [-1, 1]) {
      on(1.5 + s * 0.68, 3, tt + y, 0.16, 0.16, 1.05, c);
      on(1.5, 3 + s * 0.46, tt + y, 1.5, 0.16, 0.16, c);
    }
  }
  on(1.5, 3, tt, 1.3, 0.14, 0.8, "#8f7640");
  for (const [x, z, r, c] of [
    [1.2, 2.95, 0.2, PAPER],
    [1.55, 3.05, -0.15, "#e3d6b8"],
    [1.85, 2.95, 0.1, PAPER],
  ] as const) {
    on(x, z, tt + 0.14, 0.26, 0.5, 0.75, c, r);
    on(x, z, tt + 0.3, 0.3, 0.36, 0.14, RED, r);
  }
}

/** Sealed chest: a dark camphor box bound with rope, the cinnabar seal on a paper strip. */
function chest(K: Kit) {
  const { at, on, glow } = pieceTools(K, "chest");
  on(5, 3.5, F, 3, 0.26, 1.9, DARK);
  on(5, 3.5, F + 0.2, 2.8, 1.25, 1.7, "#7a4a30");
  on(5, 3.5, F + 1.45, 3, 0.34, 1.9, "#8a5638");
  on(5, 3.5, F + 1.79, 2.6, 0.12, 1.5, "#7a4a30");
  for (const x of [3.95, 6.05]) {
    on(x, 3.5, F + 0.15, 0.26, 1.32, 1.8, ROPE);
    on(x, 3.5, F + 1.42, 0.26, 0.42, 2, ROPE);
    on(x, 3.5, F + 1.8, 0.26, 0.16, 1.6, ROPE);
  }
  at(5, F + 1.05, 4.46, 0.62, 1.3, 0.08, "#e0b64e");
  glow("seal", 5, F + 1.15, 4.5, "#d8402f", 0.38);
}

/** On the walls: bamboo-slip books on a cane shelf, an ink scroll, red paper lanterns on hooks. */
function hangings(K: Kit, { deep }: Shades) {
  const { at, rod, glow, caneZ, jar } = pieceTools(K, null);
  for (const dx of [0.5, 0.75, 1])
    caneZ(2.1, 5, 5.2, WL + dx, GREEN[dx * 4 - 2], 0.2);
  for (const z of [2.3, 4.8]) {
    rod([WL + 1, 5.25, z], [WL + 0.4, 6.5, z], 0.09, ROPE);
    rod([WL + 1, 5.15, z], [WL + 0.4, 4.2, z], 0.16, POST);
  }
  for (const [z, y, c, e] of [
    [2.6, 0, ROPE, RED],
    [3.05, 0, "#b99b58", deep],
    [3.5, 0, "#d8c88c", RED],
    [2.82, 0.4, "#d8c88c", DARK],
    [3.27, 0.4, ROPE, deep],
  ] as const) {
    at(WL + 0.75, 5.5 + y, z, 0.95, 0.38, 0.38, c);
    at(WL + 0.75, 5.5 + y, z, 0.2, 0.43, 0.43, e);
  }
  jar(WL + 0.75, 4.3, 5.3, 0.75, "#4f6b55", ROPE);
  at(WL + 0.42, 6, -5, 0.06, 3, 1.35, PAPER);
  for (const y of [4.45, 7.55]) at(WL + 0.46, y, -5, 0.2, 0.18, 1.65, TIMBER);
  for (const [a, h, w] of [
    [-5.4, 0.9, 0.3],
    [-5.1, 1.5, 0.3],
    [-4.8, 1.1, 0.3],
  ] as const) {
    at(WL + 0.46, 4.85 + h / 2, a, 0.03, h, w, "#8fa39a");
    at(WL + 0.47, 4.85 + h * 0.3, a + 0.05, 0.03, h * 0.6, w, "#5f756d");
  }
  at(WL + 0.47, 6.9, -4.7, 0.03, 0.26, 0.26, "#d8604a");
  for (const [x, y, zz, side] of [
    [WL + 1.15, 7, 2.9, 1],
    [-3.1, 6.6, WB + 1.1, 0],
  ] as const) {
    if (side) at(WL + 0.7, y + 0.72, zz, 1, 0.14, 0.14, GREEN[2]);
    else at(x, y + 0.72, WB + 0.7, 0.14, 0.14, 1, GREEN[2]);
    at(x, y + 0.56, zz, 0.07, 0.26, 0.07, ROPE);
    at(x, y + 0.4, zz, 0.46, 0.14, 0.46, DARK);
    glow("lamp", x, y, zz, "#ff8a4a", 0.66);
    at(x, y - 0.4, zz, 0.46, 0.14, 0.46, DARK);
    at(x, y - 0.62, zz, 0.12, 0.3, 0.12, RED);
  }
}

export function furnish(K: Kit, essence: string) {
  const colour = new THREE.Color(essence);
  const shades: Shades = {
    essence,
    deep: `#${colour.clone().multiplyScalar(0.42).getHexString()}`,
    pale: `#${colour.clone().lerp(new THREE.Color("#fff"), 0.45).getHexString()}`,
  };
  walls(K);
  window(K);
  hearth(K, shades);
  door(K);
  training(K);
  kitchen(K);
  bed(K, shades);
  desk(K);
  todo(K);
  tray(K);
  chest(K);
  hangings(K, shades);
}
