/**
 * Gu Yue Village, the rank 1 place: stilted bamboo houses on a mountain terrace.
 * Water ties it together — it falls down the back corner, runs through the essence
 * pool in the middle and off the front cliff. Laid out by screen-space reasoning:
 * the camera sits on the +x/+z diagonal, so screen-x ~ (x − z) and nearness ~
 * (x + z), and nothing tall stands in front of the pool or the array.
 */
import * as THREE from "three";
import { VILLAGE_HALF } from "@/lib/village";
import { kit, rng, smallPieces, type Kit } from "./voxels";

export const G = {
  grass: ["#4b6b3a", "#547640", "#456338", "#5f7f45"],
  path: ["#9a8460", "#8d7956", "#a69069"],
  dirt: ["#5e4630", "#4f3a28", "#6a5038"],
  rock: ["#5a5c55", "#666860", "#4f524c"],
  deep: ["#3b3e3a", "#454843", "#333633"],
  moss: ["#4f6b40", "#5a7a48"],
  post: "#7d6a3c",
  straw: ["#a38c55", "#b0985f", "#947d49"],
  ridge: "#6e5a36",
  wood: ["#6e5238", "#7b5d40"],
  dark: "#1a1512",
  stalk: ["#6f9a4a", "#7fa956", "#5f8a40"],
  leaf: ["#4f8a44", "#66a050", "#3f7a3c"],
};

/** Bamboo walls: canes of two shades, side by side. */
const cane = (x: number, _y: number, z: number) =>
  (x + z) % 2 ? "#b9a25e" : "#a08a4a";

/** The water, in the rank's essence: its own shade, a lighter and a deeper one —
 *  richer as it gets lighter, so it never washes out to grey. */
const waterShades = (essence: string) =>
  [
    [1.5, 0.13],
    [1.65, 0.2],
    [1.3, 0.06],
  ].map(([rich, up]) => {
    const { h, s, l } = new THREE.Color(essence).getHSL(
      { h: 0, s: 0, l: 0 },
      THREE.SRGBColorSpace,
    );
    const c = new THREE.Color().setHSL(
      h,
      Math.min(1, s * rich),
      Math.min(0.92, l + up),
      THREE.SRGBColorSpace,
    );
    return `#${c.getHexString()}`;
  });

/** The bamboo: where each clump stands, its canes, its height. */
export const BAMBOO = [
  [8, -11, 5, 7],
  [11, -3, 4, 6],
  [-3, -8, 3, 6],
  [10, -10, 4, 6],
] as const;
/** The blossom tree, and the height its petals leave from. */
export const BLOSSOM = [-10, 10, 5.5] as const;
/** How far the stream wanders off the diagonal, `s` cells down it. */
export const streamMiddle = (s: number) => Math.sin(s * 0.55) * 0.8;

export function buildVillage(essence: string): Kit {
  const r = rng(3);
  const K = kit(r);
  const H = VILLAGE_HALF;
  const [water, ...foam] = waterShades(essence);
  const n = (x: number, z: number) =>
    Math.sin(x * 0.9 + z * 0.3) * 0.7 + Math.sin(z * 1.3 - x * 0.5) * 0.6;
  const on = (x: number, z: number) =>
    x >= -H &&
    z >= -H &&
    x <= 10.8 + n(z, 3) * 0.7 &&
    z <= 10.8 + n(x, 7) * 0.7 &&
    x + z <= 17.6 + n(x, z) * 0.5;
  const land: [number, number][] = [];
  for (let x = -H; x <= 13; x++)
    for (let z = -H; z <= 13; z++) if (on(x, z)) land.push([x, z]);
  const is = new Set(land.map((c) => c.join()));
  /** How far a cell is from open air: the rock hangs deeper under the middle. */
  const edge = (x: number, z: number) => {
    for (let d = 1; d < 9; d++)
      for (const [a, b] of [
        [d, 0],
        [-d, 0],
        [0, d],
        [0, -d],
      ])
        if (!is.has([x + a, z + b].join())) return d;
    return 9;
  };
  for (const [x, z] of land) {
    const e = edge(x, z);
    K.put(x, 0, z, e === 1 && r.next() < 0.3 ? G.rock : G.grass);
    K.put(x, -1, z, G.dirt);
    K.put(x, -2, z, r.next() < 0.5 ? G.dirt : G.rock);
    const depth = 3 + e * 1.1 + r.next() * 2.6;
    for (let y = -3; y > -3 - depth; y--)
      K.put(x, y, z, y > -5 ? (r.next() < 0.2 ? G.moss : G.rock) : G.deep);
  }
  const floor = (x: number, z: number, c: string[]) => {
    const v = K.get(x, 0, z);
    if (v) v.c = r.pick(c);
  };
  const bit = smallPieces(K);
  /** Someone who keeps his seat, the table hiding his legs. */
  const man = (x: number, z: number, c: string, hat = false) => {
    bit(x, 0.9, z, c, 0.8);
    bit(x, 1.55, z, c, 0.66);
    bit(x, 2.15, z, "#d9b896", 0.55);
    bit(x, 2.48, z, hat ? "#b79a5a" : "#1d1815", hat ? 0.72 : 0.5);
  };

  // --- paths ---
  for (let x = -5; x <= 5; x++)
    for (let z = -5; z <= 5; z++) {
      const d = Math.hypot(x, z);
      if (d > 2.9 && d < 4.5 + n(x, z) * 0.3) floor(x, z, G.path);
    }
  for (let z = 4; z <= 12; z++)
    for (let x = 1; x <= 3; x++) if (z >= 6 || x < 3) floor(x, z, G.path);
  for (let x = 5; x <= 9; x++) floor(x, 6, G.path);
  for (let k = -7; k <= -4; k++) floor(k, 1, G.path);
  for (let z = -8; z <= -4; z++) floor(1, z, G.path);
  for (let x = 2; x <= 8; x++) floor(x, -6 + (x > 5 ? 1 : 0), G.path);
  for (let z = -3; z <= 1; z++) floor(-6, z, G.path);

  // --- the cliff in the back corner, and the water ---
  const mid = streamMiddle;
  for (let x = -H; x <= -4; x++)
    for (let z = -H; z <= -4; z++) {
      const s = x + z,
        side = Math.abs(x - z),
        top = Math.round(
          12.5 - (s + 24) * 1.0 - side * 0.75 + n(x * 1.7, z * 1.7) * 0.8,
        );
      for (let y = 1; y <= top; y++)
        K.put(x, y, z, y === top ? G.moss : r.next() < 0.12 ? G.moss : G.rock);
    }
  const topAt = (x: number, z: number) => {
    for (let y = 14; y > 0; y--) if (K.has(x, y, z)) return y;
    return 0;
  };
  for (let x = -H; x <= 13; x++)
    for (let z = -H; z <= 13; z++) {
      if (!is.has([x, z].join())) continue;
      const s = x + z,
        off = Math.abs(x - z - (s > -9 ? mid(s) : 0));
      const pool = Math.hypot(x, z) <= 2.7;
      if (!(pool || off <= (s < -9 ? 1.05 : s < 0 ? 1.0 : 1.1))) continue;
      const t = pool ? 0 : topAt(x, z);
      if (t > 0) {
        // falling: the face of each step runs with water
        const lo = Math.min(topAt(x + 1, z), topAt(x, z + 1));
        for (let y = Math.max(1, lo - 1); y <= t; y++) {
          K.del(x, y, z);
          K.glow("fall", x, y, z, [water, ...foam][(x - z + 60) % 3]);
        }
      } else {
        K.del(x, 0, z);
        K.put(x, -1, z, "#1d2a22");
        K.glow("pool", x, -0.15, z, water, pool ? "sea" : null);
      }
    }
  // off the front edge: it falls into nothing, thinning as it goes
  for (const [x, z] of land) {
    const s = x + z;
    if (s < 13 || Math.abs(x - z - mid(s)) > 1.1) continue;
    for (const [a, b] of [
      [1, 0],
      [0, 1],
    ])
      if (!is.has([x + a, z + b].join()))
        for (let y = 0.1; y > -13; y -= 0.45)
          for (const q of [-0.25, 0.25]) {
            const k = 1 + y / 13;
            if (r.next() < k * 1.5)
              K.glow(
                "fall",
                x + a * (0.6 - y * 0.02) + b * q,
                y,
                z + b * (0.6 - y * 0.02) + a * q,
                r.pick([water, ...foam]),
                null,
                0.14 + k * 0.42,
              );
          }
  }
  for (let i = 0; i < 16; i++)
    bit(
      -4.4 + r.next() * 2.4,
      0.6 + r.next() * 0.9,
      -4.4 + r.next() * 2.4,
      "#e6f5ec",
      0.16 + r.next() * 0.14,
    ); // spray
  // the pool's rim stones
  for (let a = 0; a < 26; a++) {
    const t = (a / 26) * 6.283,
      x = Math.cos(t) * 3.15,
      z = Math.sin(t) * 3.15;
    if (Math.abs(x - z) > 1.9)
      bit(x, 0.65, z, r.pick(G.rock), 0.45 + r.next() * 0.3);
  }
  // stepping stones behind the pool; the plank bridge in front
  for (let x = -6; x <= 0; x++)
    for (let z = -6; z <= 0; z++)
      if (x + z === -6 && Math.abs(x - z) <= 4 && !K.has(x, 0, z)) {
        K.put(x, 0, z, G.rock);
      }
  for (let i = K.glows.length - 1; i >= 0; i--) {
    const g = K.glows[i];
    if (g.kind === "pool" && K.has(g.x, 0, g.z)) K.glows.splice(i, 1);
  }
  const plank = (x: number, z: number) => {
    for (let i = K.glows.length - 1; i >= 0; i--) {
      const g = K.glows[i];
      if (g.kind === "pool" && g.x === x && g.z === z) K.glows.splice(i, 1);
    }
    K.put(x, 0, z, (x - z) % 2 ? G.wood : "#8a6a48");
  };
  for (let x = 1; x <= 9; x++)
    for (let z = 1; z <= 9; z++)
      if (Math.abs(x + z - 10) <= 1 && Math.abs(x - z) <= 3) plank(x, z);
  for (const s of [-1, 1])
    for (let k = 0; k <= 12; k++) {
      const q = (k - 6) * 0.32;
      bit(5 + s * 0.85 + q, 1.35, 5 + s * 0.85 - q, "#c4ae6c", 0.2);
      if (k % 4 === 0)
        for (const y of [0.7, 1.0])
          bit(5 + s * 0.85 + q, y, 5 + s * 0.85 - q, G.post, 0.22);
    }

  /** A lit pane with a lattice over it, in place of a wall block. */
  const pane = (x: number, y: number, z: number, t: string, s: number) => {
    K.del(x, y, z);
    K.glow("window", x, y, z, "#f0c27a", t, s);
    for (const front of [true, false]) {
      if (front ? K.has(x, y, z + 1) : K.has(x + 1, y, z)) continue;
      for (let k = -2; k <= 2; k++)
        for (const [a, b] of [
          [k * 0.2, 0],
          [0, k * 0.2],
        ])
          bit(
            x + (front ? a : 0.5),
            y + b,
            z + (front ? 0.5 : a),
            "#4a3722",
            0.17,
          );
    }
  };

  // --- stilted bamboo houses ---
  const stilt = (
    t: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    o: { door?: number; wz?: number[]; wx?: number[]; roof?: string[] } = {},
  ) => {
    const h = 3,
      f = 3,
      roof = o.roof ?? G.straw;
    for (const x of [x0, x1])
      for (const z of [z0, z1]) K.box(x, 1, z, x, 2, z, G.post, t);
    K.box(x0 - 1, f, z0 - 1, x1 + 1, f, z1 + 1, G.wood, t);
    K.box(x0, f + 1, z0, x1, f + h - 1, z1, cane, t);
    for (const x of [x0, x1])
      for (const z of [z0, z1]) K.box(x, f + 1, z, x, f + h - 1, z, G.post, t);
    let k = 0;
    const b = f + h;
    while (x0 - 1 + k <= x1 + 1 - k && z0 - 1 + k <= z1 + 1 - k) {
      K.box(
        x0 - 1 + k,
        b + k,
        z0 - 1 + k,
        x1 + 1 - k,
        b + k,
        z1 + 1 - k,
        x0 + k > x1 - k || z0 + k > z1 - k ? G.ridge : roof,
        t,
      );
      k++;
    }
    for (const [x, z] of [
      [x0 - 1.35, z1 + 1.35],
      [x1 + 1.35, z1 + 1.35],
      [x1 + 1.35, z0 - 1.35],
    ]) {
      bit(x, b + 0.35, z, G.ridge, 0.5);
    }
    for (let x = x0 - 1; x <= x1 + 1; x += 0.5)
      if (Math.abs(x - (o.door ?? 99)) > 0.7)
        bit(x, f + 1.0, z1 + 1.35, "#c4ae6c", 0.2);
    for (let z = z0 - 1; z <= z1 + 1; z += 0.5)
      bit(x1 + 1.35, f + 1.0, z, "#c4ae6c", 0.2);
    if (o.door !== undefined) {
      K.box(o.door, f + 1, z1, o.door, f + 2, z1, G.dark, t);
      for (let i = 0; i < 5; i++)
        for (const q of [-0.3, 0, 0.3])
          bit(o.door + q, 2.9 - i * 0.55, z1 + 1.7 + i * 0.3, "#9a7c4e", 0.34);
    }
    // two panes high: the eaves hide the upper one from above
    for (const y of [f + h - 1, f + h - 2]) {
      for (const x of o.wz ?? []) pane(x, y, z1, t, 0.95);
      for (const z of o.wx ?? []) pane(x1, y, z, t, 0.95);
    }
  };
  stilt("house", 7, 0, 10, 3, { door: 8, wz: [10], wx: [1, 2] });
  K.box(9, 7, 1, 9, 9, 1, G.rock, "house");
  K.glow("lantern", 6.4, 4.9, 4.5, "#e0553f", "house", 0.7);
  stilt("counting", 4, -11, 6, -9, { door: 4, wz: [6], wx: [-10] });
  K.glow("coin", 7.5, 4.9, -7.6, "#eed069", "counting", 0.6);
  stilt("gu", 9, -8, 10, -6, {
    door: 9,
    wx: [-7],
    roof: ["#5f7a4a", "#6b8852", "#547042"],
  });
  // the book tower: three tiers of bamboo, the village's one tall thing
  const lib = "library";
  const tier = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    y: number,
    h: number,
  ) => {
    K.box(x0, y, z0, x1, y + h - 1, z1, cane, lib);
    K.box(x0 - 1, y + h, z0 - 1, x1 + 1, y + h, z1 + 1, G.straw, lib);
    for (const [a, b] of [
      [x0 - 1.3, z1 + 1.3],
      [x1 + 1.3, z1 + 1.3],
      [x1 + 1.3, z0 - 1.3],
    ])
      bit(a, y + h + 0.4, b, G.ridge, 0.5);
  };
  K.box(-2, 1, -11, 1, 1, -8, G.rock, lib);
  tier(-1, -10, 1, -8, 2, 2);
  tier(-1, -10, 1, -8, 5, 2);
  tier(0, -9, 0, -9, 8, 2);
  K.box(0, 11, -9, 0, 11, -9, "#b08a3e", lib);
  K.put(0, 2, -8, G.dark, lib);
  K.put(0, 3, -8, G.dark, lib);
  for (const [x, y, z] of [
    [1, 6, -9],
    [0, 6, -8],
    [1, 3, -9],
  ])
    pane(x, y, z, lib, 0.9);

  // mahjong — a table under an open thatch roof
  const mj = "parlour";
  for (const x of [-11, -8])
    for (const z of [0, 3]) K.box(x, 1, z, x, 3, z, G.post, mj);
  K.box(-12, 4, -1, -7, 4, 4, G.straw, mj);
  K.box(-11, 5, 0, -8, 5, 3, G.straw, mj);
  K.box(-10, 6, 1, -9, 6, 2, G.ridge, mj);
  K.box(-10, 1, 1, -9, 1, 2, "#3f6a44", mj);
  for (const [x, z] of [
    [-10, 1],
    [-9, 1],
    [-9, 2],
  ])
    K.glow("paper", x, 1.62, z, "#efe8e0", mj, 0.34);
  K.glow("lantern", -7, 3.2, 4, "#e0553f", mj, 0.5);
  man(-8, 1.6, "#7f3428");
  man(-9.4, 3.1, "#8a7656", true);
  // the mind shrine — a cleft in the rock, left of the falls
  const sh = "shrine";
  K.box(-11, 1, -6, -9, 1, -4, G.rock, sh);
  K.box(-11, 2, -6, -11, 4, -4, "#454842", sh);
  K.box(-10, 2, -6, -9, 4, -6, "#454842", sh);
  K.box(-9, 2, -4, -9, 3, -4, "#565952", sh);
  K.box(-11, 5, -6, -9, 5, -4, G.moss, sh);
  K.box(-11, 6, -6, -10, 6, -5, G.moss, sh);
  K.glow("mind", -9.9, 2.6, -4.4, "#c0392f", sh, 1.25);
  for (const [x, z] of [
    [-8, -3],
    [-11, -3],
  ]) {
    bit(x, 0.8, z, "#5a5c55", 0.6);
    K.glow("lamp", x, 1.35, z, "#e98a4a", sh, 0.34);
  }
  // hiring post + notice board
  K.box(-2, 1, 9, -2, 5, 9, G.post, "post");
  K.box(-1, 4, 9, -1, 5, 9, "#c0392f", "post");
  K.put(-1, 3, 9, "#a8302a", "post");
  K.glow("paper", -2, 2.3, 9.46, "#e8e2d4", "post", 0.6);
  const bd = "board";
  K.box(3, 1, -5, 3, 3, -5, G.post, bd);
  K.box(6, 1, -5, 6, 3, -5, G.post, bd);
  K.box(3, 4, -5, 6, 4, -5, G.straw, bd);
  K.box(4, 2, -5, 5, 3, -5, "#836648", bd);
  for (const [x, y] of [
    [4, 3],
    [5, 2],
    [4, 2],
  ])
    K.glow("paper", x, y, -4.45, "#e8e2d4", bd, 0.7);
  // formation array
  for (let x = -11; x <= -5; x++)
    for (let z = 4; z <= 10; z++) {
      const d = Math.hypot(x + 8, z - 7);
      if (K.has(x, 0, z) && (Math.abs(d - 2.3) < 0.45 || d < 0.6)) {
        K.del(x, 0, z);
        K.glow("array", x, 0, z, "#f5a524", "array");
      }
    }
  // gate — bamboo, on the road down the mountain
  for (const x of [1, 4]) K.box(x, 1, 11, x, 4, 11, G.post, "gate");
  K.box(0, 5, 11, 5, 5, 11, G.straw, "gate");
  K.box(2, 4, 11, 3, 4, 11, "#836648", "gate");
  for (const x of [1, 4])
    K.glow("lantern", x, 3.3, 11.6, "#f5a524", null, 0.45);
  // lamps on a line from the gate to your house
  for (let k = 1; k < 26; k++) {
    const t = k / 26,
      x = 4 + t * 2.4,
      z = 11 - t * 6.6,
      y = 4.8 - t * 0.6 - Math.sin(t * Math.PI) * 1.1;
    bit(x, y, z, "#6b5a3a", 0.1);
    if (k % 5 === 0)
      K.glow(
        "lantern",
        x,
        y - 0.35,
        z,
        r.pick(["#f5a524", "#e98a4a"]),
        null,
        0.36,
      );
  }
  for (const [x, z] of [
    [-4, 3],
    [3, -4],
  ]) {
    K.box(x, 1, z, x, 2, z, G.post);
    K.glow("lantern", x, 3, z, "#f5a524", null, 0.5);
  }

  // --- clan folk ---
  man(-3.6, 1.2, "#2a6fb0");
  man(-3.4, 2.3, "#4f7a5c");
  man(3.4, -2.2, "#8a5a7a");
  man(6.3, 3.9, "#a8463a", true);
  man(-3.6, 7.6, "#6a7a9a");
  man(2, -7, "#c9b98f");
  // --- bamboo, a blossom tree, flowers ---
  const free = (x: number, z: number) =>
    is.has([x, z].join()) && K.has(x, 0, z) && !K.has(x, 1, z);
  const reed = (x: number, y: number, z: number, c: string, s: number) =>
    K.glows.push({
      kind: "flower",
      x,
      y,
      z,
      c,
      t: null,
      s,
      sway: Math.min(1.6, (y / 7) ** 2),
    });
  const grove = (cx: number, cz: number, c: number, h: number) => {
    for (let i = 0; i < c; i++) {
      const x = cx + Math.floor(r.next() * 3) - 1,
        z = cz + Math.floor(r.next() * 3) - 1;
      if (!free(x, z)) continue;
      const top = h + Math.floor(r.next() * 3);
      for (let y = 0.7; y < top; y += 0.5) reed(x, y, z, r.pick(G.stalk), 0.36);
      for (let y = top - 3; y <= top + 0.6; y += 0.5)
        for (let q = 0; q < 3; q++)
          reed(
            x + (r.next() - 0.5) * 2,
            y,
            z + (r.next() - 0.5) * 2,
            r.pick(G.leaf),
            0.5 + r.next() * 0.3,
          );
    }
  };
  for (const [x, z, canes, h] of BAMBOO) grove(x, z, canes, h);
  {
    const [x, z] = BLOSSOM;
    const PETALS = ["#e6b8c8", "#dcc9d4", "#d39ab2"];
    K.box(x, 1, z, x, 3, z, "#4b3b2a");
    for (let a = -2; a <= 2; a++)
      for (let c = -2; c <= 2; c++)
        for (let y = 0; y <= 2; y++)
          if (Math.abs(a) + Math.abs(c) + y < 4 && r.next() < 0.86)
            K.put(x + a, 4 + y, z + c, PETALS, null, true);
  }
  for (let i = 0; i < 95; i++) {
    const x = -12 + Math.floor(r.next() * 24),
      z = -12 + Math.floor(r.next() * 24),
      v = K.get(x, 0, z);
    if (v && free(x, z) && G.grass.includes(v.c))
      bit(
        x + r.next() - 0.5,
        0.58,
        z + r.next() - 0.5,
        r.pick(["#e8e2d4", "#e6b8c8", "#f0b64a", "#b7dcb4", "#6f9a4a"]),
        0.26,
      );
  }
  return K;
}
