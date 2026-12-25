/**
 * The village scene — the three.js half of /village, loaded only by that page
 * (a dynamic import inside an effect, so `three` never ships in any other bundle).
 *
 * It draws three voxel worlds — the village square, the inside of the house, and
 * the mind shrine's platform (its own module, `./shrine`) —
 * with an isometric orthographic camera, a bloom pass that only the glowing kinds
 * (lanterns, windows, the pool, the array) are bright enough to cross, a small
 * bobbing diamond over everything clickable, and names that fade in near the
 * cursor (hold Alt for all of them). WHAT exists and where it leads is decided in
 * `lib/village`; the React page owns the words, the data and the navigation, and
 * talks to this module only through the handle `createVillageScene` returns.
 *
 * Every voxel layout here was tuned in the approved mockup by screen-space
 * reasoning: the camera sits on the +x/+z diagonal, so screen-x ~ (x − z) and
 * nearness ~ (x + z). Nothing tall stands in the band in front of the pool.
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import {
  HOUSE_PLACES,
  LOOKS,
  VILLAGE_PLACES,
  shrinePlaces,
  type Place,
  type ShrineState,
  type VillageRank,
  type VillageWhere,
  type WallLine,
} from "@/lib/village";
import type { Doing, LeftAt } from "@/lib/villagelife";
import { frameDue, type SkyLook } from "@/lib/villagesky";
import {
  SHRINE_BG,
  SHRINE_GAIN,
  buildShrine,
  ringGain,
  type FineVox,
} from "./shrine";
import { createSky } from "./skyrig";
import { houseGround, squareGround, type Walk } from "./walk";
import { createWalker, type Stage } from "./walker";

export type Where = VillageWhere;

export interface SceneOptions {
  rank: VillageRank;
  /** The pixel font's CSS family, for the walls and the name tags. */
  fontFamily: string;
  /** prefers-reduced-motion: the scene holds still (no bob, no drift). */
  reducedMotion: boolean;
  /** Where he was left, when this is a way back from a page. */
  leftAt: LeftAt | null;
  /** A place was clicked in the scene, and the figure has walked to it. */
  onPick: (place: Place) => void;
  /** The pointer is over a place, or nothing. */
  onHover: (id: string | null) => void;
  /** The scene finished walking from one world to the other. */
  onWhere: (where: Where) => void;
}

export interface VillageScene {
  setWalls: (left: WallLine[], right: WallLine[]) => void;
  setSignals: (s: { lantern: boolean; steam: boolean }) => void;
  /** The hour and the weather outside: a `YYYY-MM-DD` day, a fractional hour. */
  setSky: (day: string, hour: number, look: SkyLook) => void;
  /** What the figure is doing; null until that is known. */
  setDoing: (d: Doing | null) => void;
  /** What the shrine's platform carries — redrawn whole on every call; `null`
   *  draws it empty (locked, or nothing sealed). */
  setShrine: (s: ShrineState | null) => void;
  /** Highlight a place from outside (the place list), or clear it. */
  highlight: (id: string | null) => void;
  go: (where: Where) => void;
  dispose: () => void;
}

// --- palette ------------------------------------------------------------------------

const V = 0.5; // world units per voxel
const BG = "#0e0d0b";
const MUTED = "#a39a86";
const DOWN = "#e0553f";
const FG = "#e8e2d4";

const DRY = ["#4b4a37", "#55523b", "#47483a", "#5a5a40"];
const MID = ["#4a5a3a", "#44553a", "#52603f", "#3f5036"];
const LUSH = ["#3f6a44", "#355a3a", "#4c7a45", "#2f5236", "#467244"];
const GRASS: Record<VillageRank, string[]> = {
  1: DRY,
  2: MID,
  3: LUSH,
  4: LUSH,
  5: LUSH,
};

const C = {
  dirt: ["#5e4630", "#4f3a28", "#6a5038", "#573f2b"],
  stone: ["#5a544b", "#4d473f", "#625b50"],
  rock: ["#3d362e", "#463e34", "#352f28"],
  paving: ["#6d665c", "#655e54", "#746c60"],
  path: ["#7a6a50", "#6f6048", "#82705a"],
  tile: ["#2a282b", "#323035"],
  lacq: ["#7f3428", "#8a3a2c"],
  wood: ["#6e5a40", "#655238"],
  dark: "#1a1512",
  thatch: ["#8f7a4a", "#9a8452", "#847044"],
  plaster: ["#cfc6b0", "#c6bca4"],
  plank: ["#7a5f42", "#6f5539", "#836648"],
};

/** Glow kinds are unlit, their colour pushed past 1.0 so the bloom picks them up. */
const GAIN: Record<string, number> = {
  fire: 2.2,
  lantern: 2.0,
  window: 1.35,
  array: 1.5,
  pool: 1.3,
  mind: 2.0,
  coin: 1.4,
  seal: 1.2,
  paper: 1.0,
  lamp: 1.35,
  screen: 1.3,
  flower: 0,
  ...SHRINE_GAIN,
};

// --- the voxel kit ----------------------------------------------------------------------

interface Vox {
  x: number;
  y: number;
  z: number;
  c: string;
  t: string | null;
  s?: number;
}
interface Glow extends Vox {
  kind: string;
  s: number;
}
type Colour = string | string[] | ((x: number, y: number, z: number) => string);

/** A seeded generator, so the same rank always grows the same village. */
function rng(seed: number) {
  let s = seed;
  const next = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const pick = <T>(a: readonly T[]): T => a[Math.floor(next() * a.length)];
  return { next, pick };
}

function kit(r: ReturnType<typeof rng>) {
  const vox = new Map<string, Vox>();
  const glows: Glow[] = [];
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const colour = (c: Colour, x: number, y: number, z: number) =>
    typeof c === "function" ? c(x, y, z) : Array.isArray(c) ? r.pick(c) : c;
  const put = (
    x: number,
    y: number,
    z: number,
    c: Colour,
    t: string | null = null,
  ) => vox.set(key(x, y, z), { x, y, z, c: colour(c, x, y, z), t });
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
type Kit = ReturnType<typeof kit>;

/** A hip-roofed building; rank decides thatch and timber vs tile and plaster. */
function building(
  K: Kit,
  rank: VillageRank,
  t: string,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  h: number,
  opts: { door?: number; windowsX?: number[]; windowsZ?: number[] } = {},
) {
  const fine = rank >= 3;
  K.box(x0, 1, z0, x1, h, z1, fine ? C.plaster : C.wood, t);
  // corner posts read as timber framing
  for (const [x, z] of [
    [x0, z0],
    [x1, z0],
    [x0, z1],
    [x1, z1],
  ])
    K.box(x, 1, z, x, h, z, fine ? C.lacq : C.wood, t);
  let k = 0;
  while (x0 - 1 + k <= x1 + 1 - k && z0 - 1 + k <= z1 + 1 - k) {
    const top = !(x0 + k <= x1 - k && z0 + k <= z1 - k);
    K.box(
      x0 - 1 + k,
      h + 1 + k,
      z0 - 1 + k,
      x1 + 1 - k,
      h + 1 + k,
      z1 + 1 - k,
      rank >= 5 && top ? "#b08a3e" : fine ? C.tile : C.thatch,
      t,
    );
    k++;
  }
  if (opts.door !== undefined) {
    K.put(opts.door, 1, z1, C.dark, t);
    K.put(opts.door, 2, z1, C.dark, t);
  }
  for (const z of opts.windowsX ?? []) {
    K.del(x1, h - 1, z);
    K.glow("window", x1, h - 1, z, "#f0c27a", t, 0.9);
  }
  for (const x of opts.windowsZ ?? []) {
    K.del(x, h - 1, z1);
    K.glow("window", x, h - 1, z1, "#f0c27a", t, 0.9);
  }
}

// --- the village -------------------------------------------------------------------------

export function buildVillage(rank: VillageRank): Kit {
  const r = rng(3);
  const K = kit(r);
  const L = LOOKS[rank];
  const grass = GRASS[rank];
  const H = L.half;
  for (let x = -H; x < H; x++)
    for (let z = -H; z < H; z++) {
      K.put(x, 0, z, grass);
      for (let y = -1; y >= -3; y--) K.put(x, y, z, C.dirt);
      for (let y = -4; y >= -5; y--) K.put(x, y, z, C.stone);
      const edge = Math.min(x + H, H - 1 - x, z + H, H - 1 - z);
      const depth = Math.floor(edge * 0.5 + r.next() * edge * 0.5);
      for (let y = -6; y > -6 - depth; y--) K.put(x, y, z, C.rock);
    }
  const ground = (x: number, z: number, c: string[]) => {
    const v = K.get(x, 0, z);
    if (v) v.c = r.pick(c);
  };

  // the square + roads
  for (let x = -7; x <= 7; x++)
    for (let z = -7; z <= 7; z++)
      if (Math.hypot(x, z) <= L.pool + 2.2) ground(x, z, C.paving);
  for (let z = 3; z < H; z++)
    for (let x = -1; x <= 1; x++) ground(x, z, C.path); // to the gate
  for (let x = 2; x <= 8; x++) ground(x, 5, C.path); // to your door
  for (let z = 3; z <= 5; z++) ground(2, z, C.path);
  for (let x = -7; x <= -3; x++) ground(x, -1, C.path); // to the parlour
  for (let z = -6; z <= -3; z++) ground(-1, z, C.path); // to the back row

  // library pavilion — the back corner, three tiers
  const lib = "library";
  const lx = -9;
  const lz = -9;
  const corners = [
    [-2, -2],
    [2, -2],
    [-2, 2],
    [2, 2],
  ];
  K.box(lx - 2, 1, lz - 2, lx + 2, 1, lz + 2, C.stone, lib);
  K.box(lx - 1, 2, lz - 1, lx + 1, 3, lz + 1, C.lacq, lib);
  K.put(lx, 2, lz + 1, C.dark, lib);
  K.del(lx + 1, 3, lz);
  K.glow("window", lx + 1, 3, lz, "#f0c27a", lib, 0.9);
  K.box(lx - 2, 4, lz - 2, lx + 2, 4, lz + 2, C.tile, lib);
  for (const [a, b] of corners) K.put(lx + a, 5, lz + b, "#3a373c", lib);
  K.box(lx - 1, 5, lz - 1, lx + 1, 6, lz + 1, C.lacq, lib);
  K.box(lx - 2, 7, lz - 2, lx + 2, 7, lz + 2, C.tile, lib);
  for (const [a, b] of corners) K.put(lx + a, 8, lz + b, "#3a373c", lib);
  K.box(lx, 8, lz, lx, 9, lz, C.lacq, lib);
  K.box(lx - 1, 10, lz - 1, lx + 1, 10, lz + 1, C.tile, lib);
  K.box(lx, 11, lz, lx, 12, lz, "#b08a3e", lib);

  // the mind shrine — back right of the library, sealed until the mind realm exists
  const shrine = "shrine";
  K.box(-3, 1, -12, 0, 1, -10, "#2e2a27", shrine);
  for (const [x, z] of [
    [-3, -12],
    [0, -12],
    [-3, -10],
    [0, -10],
  ])
    K.box(x, 2, z, x, 4, z, "#2a2624", shrine);
  K.box(-4, 5, -12, 1, 5, -9, "#1f1c1b", shrine);
  K.box(-3, 6, -12, 0, 6, -10, "#1f1c1b", shrine);
  K.glow("mind", -1.5, 2.6, -11, "#c0392f", shrine, 1.4);

  // counting house + gu house — the right-hand back row
  building(K, rank, "counting", 2, -11, 5, -8, 3, { door: 3, windowsX: [-10] });
  K.glow("coin", 6, 3, -9.5, "#eed069", "counting", 0.8);
  building(K, rank, "gu", 7, -8, 10, -5, 3, { door: 8, windowsX: [-7] });

  // hiring post + notice board — behind the square
  K.box(-5, 1, -7, -5, 5, -7, C.wood, "post");
  K.box(-4, 4, -7, -3, 5, -7, "#c0392f", "post");
  const board = "board";
  K.box(2, 1, -5, 2, 3, -5, C.wood, board);
  K.box(5, 1, -5, 5, 3, -5, C.wood, board);
  K.box(2, 4, -5, 5, 4, -5, C.tile, board);
  K.box(3, 2, -5, 4, 3, -5, C.plank, board);
  for (const [x, y] of [
    [3, 3],
    [4, 2],
    [3, 2],
  ])
    K.glow("paper", x, y, -4.45, FG, board, 0.7);

  // mahjong parlour — left, a tile sign on its front
  building(K, rank, "parlour", -11, -3, -8, 0, 3, { windowsX: [-2] });
  K.put(-7, 1, -1, C.dark, "parlour");
  [
    ["#efe8e0", "#3f6a44"],
    ["#efe8e0", "#c0392f"],
    ["#efe8e0", "#2a6fb0"],
  ].forEach(([a, b], i) => {
    K.put(-7, 4, -3 + i, a, "parlour");
    K.put(-7, 3, -3 + i, b, "parlour");
  });
  K.glow("lantern", -7, 2.2, 0.6, "#e0553f", "parlour", 0.55);

  // formation array — left front
  for (let x = -10; x <= -4; x++)
    for (let z = 4; z <= 10; z++) {
      const d = Math.hypot(x + 7, z - 7);
      if (K.has(x, 0, z) && (Math.abs(d - 2.4) < 0.55 || d < 0.6)) {
        K.del(x, 0, z);
        K.glow("array", x, 0, z, "#f5a524", "array");
      }
    }
  for (const [x, z] of [
    [-10, 4],
    [-4, 4],
    [-10, 10],
    [-4, 10],
  ])
    K.box(x, 1, z, x, 2, z, C.stone, "array");

  // your house — right, on a stone plinth; the needs-doing lantern at the door
  const home = "house";
  K.box(6, 1, -1, 11, 1, 5, C.stone, home);
  building(K, rank, home, 7, 0, 10, 4, 5, { windowsX: [1, 3], windowsZ: [9] });
  for (let y = 2; y <= 3; y++) K.put(8, y, 4, C.dark, home);
  K.put(8, 1, 5, C.stone, home);
  K.box(9, 6, 1, 9, 10, 1, C.stone, home); // chimney
  K.glow("lantern", 6.6, 3.5, 4.6, "#e0553f", home, 0.7);

  // gate — on the road at the front edge
  const gz = H - 2;
  K.box(-3, 1, gz, -3, 5, gz, C.lacq, "gate");
  K.box(3, 1, gz, 3, 5, gz, C.lacq, "gate");
  K.box(-4, 6, gz, 4, 6, gz, C.tile, "gate");
  K.box(-3, 5, gz, 3, 5, gz, C.lacq, "gate");
  K.put(-4, 7, gz, "#3a373c", "gate");
  K.put(4, 7, gz, "#3a373c", "gate");

  // essence pool — the centre of everything; its rim only on the far side, so
  // the water faces you
  for (let x = -5; x <= 5; x++)
    for (let z = -5; z <= 5; z++) {
      const d = Math.hypot(x, z);
      if (d <= L.pool) {
        K.del(x, 0, z);
        K.put(x, -1, z, "#1d2a22");
        K.glow("pool", x, -0.1, z, L.essence, "sea");
      } else if (d <= L.pool + 1.05 && x + z < 0 && r.next() < 0.6)
        K.put(x, 1, z, C.stone, "sea");
    }

  // street lanterns along the gate road from rank 2
  if (rank >= 2)
    for (let z = 6; z < H - 2; z += 3)
      for (const x of [-2, 2]) {
        K.box(x, 1, z, x, 2, z, C.wood);
        K.glow("lantern", x, 3, z, "#f5a524", null, 0.55);
      }

  // trees, flowers, folk — trees never in the pool's sightline
  const grassy = (x: number, z: number) => {
    const v = K.get(x, 0, z);
    return !!v && grass.includes(v.c) && !K.has(x, 1, z);
  };
  const sightline = (x: number, z: number) => Math.abs(x - z) < 7 && x + z > -2;
  const free = (cx: number, cz: number, rad: number) => {
    if (sightline(cx, cz)) return false;
    for (let x = cx - rad; x <= cx + rad; x++)
      for (let z = cz - rad; z <= cz + rad; z++)
        if (x < -H + 1 || x > H - 2 || z < -H + 1 || z > H - 2 || !grassy(x, z))
          return false;
    return true;
  };
  let placed = 0;
  let tries = 0;
  while (placed < L.trees && tries++ < 4000) {
    const x = -H + 2 + Math.floor(r.next() * (2 * H - 4));
    const z = -H + 2 + Math.floor(r.next() * (2 * H - 4));
    if (!free(x, z, 2)) continue;
    const h = 2 + Math.floor(r.next() * 2);
    K.box(x, 1, z, x, h, z, "#4b3b2a");
    if (placed % 4 === 1 && rank >= 2) {
      // a blossom tree
      for (let dx = -2; dx <= 2; dx++)
        for (let dz = -2; dz <= 2; dz++)
          for (let dy = 0; dy <= 2; dy++)
            if (Math.abs(dx) + Math.abs(dz) + dy < 4 && r.next() < 0.85)
              K.put(x + dx, h + 1 + dy, z + dz, [
                "#dcc9d4",
                "#e6b8c8",
                "#cfa2b6",
              ]);
    } else {
      const g = ["#355a3a", "#3f6a44", "#2f5236"];
      for (let dx = -2; dx <= 2; dx++)
        for (let dz = -2; dz <= 2; dz++)
          if (Math.abs(dx) + Math.abs(dz) < 4) K.put(x + dx, h + 1, z + dz, g);
      K.box(x - 1, h + 2, z - 1, x + 1, h + 3, z + 1, g);
      K.put(x, h + 4, z, "#4c7a45");
    }
    placed++;
  }
  let flowers = 0;
  tries = 0;
  while (flowers < L.flowers && tries++ < 4000) {
    const x = -H + Math.floor(r.next() * 2 * H);
    const z = -H + Math.floor(r.next() * 2 * H);
    if (!grassy(x, z)) continue;
    K.glow(
      "flower",
      x + (r.next() - 0.5) * 0.5,
      0.58,
      z + (r.next() - 0.5) * 0.5,
      r.pick([L.essence, FG, "#f0b64a"]),
      null,
      0.28,
    );
    flowers++;
  }
  const robes = ["#2a6fb0", "#7f3428", "#3f6a44", "#8a7656", "#4a3d5e"];
  let folk = 0;
  tries = 0;
  while (folk < L.folk && tries++ < 3000) {
    const x = -H + 2 + Math.floor(r.next() * (2 * H - 4));
    const z = -H + 2 + Math.floor(r.next() * (2 * H - 4));
    const v = K.get(x, 0, z);
    if (
      !v ||
      K.has(x, 1, z) ||
      !(C.path.includes(v.c) || C.paving.includes(v.c))
    )
      continue;
    K.put(x, 1, z, robes);
    K.put(x, 2, z, "#d9b896");
    folk++;
  }
  return K;
}

// --- your house (a cutaway room) ---------------------------------------------------------

export function buildHouse(rank: VillageRank): Kit {
  const r = rng(11);
  const K = kit(r);
  const essence = LOOKS[rank].essence;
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

  // a rug in the essence
  for (let x = -3; x <= 1; x++)
    for (let z = -2; z <= 1; z++) {
      const v = K.get(x, 0, z);
      if (v) v.c = (x + z) % 2 ? essence : "#3a3328";
    }
  return K;
}

// --- the scene ----------------------------------------------------------------------------

interface Marker {
  id: string;
  mesh: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  base: THREE.Vector3;
  label: HTMLDivElement;
  phase: number;
  scale: number;
  sx: number;
  sy: number;
  w: number;
}

interface World {
  scene: THREE.Scene;
  group: THREE.Group;
  places: readonly Place[];
  look: THREE.Vector3;
  outline: THREE.Box3Helper;
  pickables: THREE.InstancedMesh[];
  glow: Record<string, THREE.InstancedMesh>;
  bounds: Record<string, THREE.Box3>;
  markers: Marker[];
}

const WALL_H = 18; // voxels
const WALL_PX = 32; // canvas px per voxel

/**
 * Build the scene inside `host` (which it fills) and start drawing. Throws when
 * WebGL is unavailable — the caller falls back to the place list alone.
 */
export function createVillageScene(
  host: HTMLElement,
  opts: SceneOptions,
): VillageScene {
  const look = LOOKS[opts.rank];
  const font = opts.fontFamily;
  const size = () => ({
    w: Math.max(1, host.clientWidth),
    h: Math.max(1, host.clientHeight),
  });

  // --- renderer + bloom ---
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.display = "block";
  host.append(renderer.domElement);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 300);
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(new THREE.Scene(), camera);
  // only colours pushed past 1.0 (the glow kinds) cross the threshold
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.25, 0.92);
  composer.addPass(renderPass);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // DOM overlays the scene owns: the name tags, the hover tip, the walk fade
  const overlay = document.createElement("div");
  overlay.style.cssText =
    "position:absolute;inset:0;pointer-events:none;overflow:hidden";
  host.append(overlay);
  const fade = document.createElement("div");
  fade.style.cssText = `position:absolute;inset:0;background:${BG};opacity:0;transition:opacity 260ms ease`;
  overlay.append(fade);

  // --- meshes ---
  const cube = new THREE.BoxGeometry(V, V, V);
  const tmpM = new THREE.Matrix4();
  const tmpC = new THREE.Color();
  const instanced = (list: Vox[], material: THREE.Material, cast = true) => {
    const m = new THREE.InstancedMesh(cube, material, list.length);
    list.forEach((v, i) => {
      const s = v.s ?? 1;
      tmpM.makeScale(s, s, s).setPosition(v.x * V, v.y * V, v.z * V);
      m.setMatrixAt(i, tmpM);
      m.setColorAt(i, tmpC.set(v.c));
    });
    m.castShadow = cast;
    m.receiveShadow = true;
    m.userData.list = list;
    return m;
  };

  const makeWorld = (
    places: readonly Place[],
    lookAt: THREE.Vector3,
    bg = BG,
    accent: string = look.essence,
  ): World => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(bg);
    const group = new THREE.Group();
    scene.add(group);
    const outline = new THREE.Box3Helper(new THREE.Box3(), accent);
    outline.visible = false;
    scene.add(outline);
    return {
      scene,
      group,
      places,
      look: lookAt,
      outline,
      pickables: [],
      glow: {},
      bounds: {},
      markers: [],
    };
  };

  /** Turn a kit into instanced meshes: only voxels with an open face are drawn.
   *  `fine` (the shrine's statues and tablets) arrive already culled, at their
   *  own size, and become one more solid mesh. */
  const realise = (world: World, K: Kit, fine: FineVox[] = []) => {
    const visible = [...K.vox.values()].filter((v) =>
      [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
      ].some(([a, b, c]) => !K.has(v.x + a, v.y + b, v.z + c)),
    );
    const solid = instanced(
      visible,
      new THREE.MeshStandardMaterial({ roughness: 0.95 }),
    );
    world.group.add(solid);
    world.pickables.push(solid);
    if (fine.length) {
      const m = instanced(
        fine,
        new THREE.MeshStandardMaterial({ roughness: 0.9 }),
      );
      world.group.add(m);
      world.pickables.push(m);
    }
    const kinds: Record<string, Glow[]> = {};
    for (const g of K.glows) (kinds[g.kind] ??= []).push(g);
    for (const [kind, list] of Object.entries(kinds)) {
      const mat =
        kind === "flower"
          ? new THREE.MeshStandardMaterial({ roughness: 0.8 })
          : new THREE.MeshBasicMaterial();
      if (kind !== "flower") mat.color.setScalar(GAIN[kind] ?? 1);
      const m = instanced(list, mat, kind === "flower");
      m.userData.gain = GAIN[kind] ?? 1;
      world.glow[kind] = m;
      world.group.add(m);
      if (kind !== "flower") world.pickables.push(m);
    }
    const grow = (t: string | null, x: number, y: number, z: number, s = 1) => {
      if (!t) return;
      const b = (world.bounds[t] ??= new THREE.Box3());
      const h = (V * s) / 2;
      b.expandByPoint(new THREE.Vector3(x * V - h, y * V - h, z * V - h));
      b.expandByPoint(new THREE.Vector3(x * V + h, y * V + h, z * V + h));
    };
    K.vox.forEach((v) => grow(v.t, v.x, v.y, v.z));
    K.glows.forEach((g) => grow(g.t, g.x, g.y, g.z, g.s));
    fine.forEach((v) => grow(v.t, v.x, v.y, v.z, v.s));
  };

  const village = makeWorld(VILLAGE_PLACES, new THREE.Vector3(0, 1.2, 0));
  const house = makeWorld(HOUSE_PLACES, new THREE.Vector3(-0.3, 1.2, -0.3));
  const villageKit = buildVillage(opts.rank);
  const houseKit = buildHouse(opts.rank);
  realise(village, villageKit);
  realise(house, houseKit);
  const squareWalk = squareGround(villageKit, look.half);
  const houseWalk = houseGround(houseKit);
  // the shrine: still and calm — a cool light from above, no markers, no names
  const SHRINE_ACCENT = "#9ec3e0";
  const shrine = makeWorld(
    shrinePlaces(null),
    new THREE.Vector3(0, 1.1, 0),
    SHRINE_BG,
    SHRINE_ACCENT,
  );
  let shrineLevel: number | null = null;
  const drawShrine = (state: ShrineState | null) => {
    shrine.group.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.Material | undefined;
      mat?.dispose();
    });
    shrine.group.clear();
    shrine.pickables.length = 0;
    shrine.glow = {};
    shrine.bounds = {};
    shrine.places = shrinePlaces(state);
    shrineLevel = state ? state.level : null;
    const r = rng(31);
    const K = kit(r);
    realise(shrine, K, buildShrine(K, r.next, state));
  };
  drawShrine(null);
  {
    const sHemi = new THREE.HemisphereLight("#cfd9e6", "#15161a", 0.85);
    const moon = new THREE.DirectionalLight("#dfe8f5", 1.25);
    moon.position.set(-8, 22, 10);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    Object.assign(moon.shadow.camera, {
      left: -14,
      right: 14,
      top: 14,
      bottom: -14,
      far: 80,
    });
    moon.shadow.bias = -0.0008;
    shrine.scene.add(sHemi, moon);
  }

  // village light
  const hemi = new THREE.HemisphereLight("#f3e6cc", "#221c14", 1.05);
  const sun = new THREE.DirectionalLight("#ffe2b0", 1.4);
  sun.position.set(12, 20, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -13,
    right: 13,
    top: 13,
    bottom: -13,
    far: 80,
  });
  sun.shadow.bias = -0.0008;
  const poolLight = new THREE.PointLight(look.essence, 5, 7, 1.6);
  poolLight.position.set(0, 1, 0);
  village.scene.add(hemi, sun, poolLight);
  // house light: a dim room, window daylight, the stove and the lamp
  const hHemi = new THREE.HemisphereLight("#f3e6cc", "#221c14", 1.0);
  const hSun = new THREE.DirectionalLight("#cfe0f0", 1.1);
  const lamp = new THREE.PointLight("#ffd27a", 3, 5, 1.6);
  {
    hSun.position.set(-1, 10, 14);
    hSun.castShadow = true;
    hSun.shadow.mapSize.set(2048, 2048);
    Object.assign(hSun.shadow.camera, {
      left: -7,
      right: 7,
      top: 7,
      bottom: -7,
      far: 60,
    });
    hSun.shadow.bias = -0.0008;
    lamp.position.set(-7 * V, 4 * V, 1 * V);
    house.scene.add(hHemi, hSun, lamp);
  }
  const stove = new THREE.PointLight("#f5a524", 3, 5, 1.6);
  stove.position.set(6 * V, 1.5 * V, -4 * V);
  house.scene.add(stove);

  const skyRandom = rng(77);
  const sky = createSky({
    village: village.scene,
    house: house.scene,
    hemi,
    sun,
    pool: poolLight,
    houseHemi: hHemi,
    houseSun: hSun,
    windows: village.glow.window,
    houseWindow: house.glow.window,
    half: look.half * V,
    random: skyRandom.next,
    still: opts.reducedMotion,
  });

  // --- the aperture walls (village only) — an essence grid carrying live words ---
  interface Wall {
    canvas: HTMLCanvasElement;
    tex: THREE.CanvasTexture;
    lines: WallLine[];
    x0: number;
  }
  const H = look.half;
  const wallLen = 2 * H * V;
  const wallH = WALL_H * V;
  const edge = -H * V - V / 2;
  const ink = (tone: WallLine["tone"]) =>
    tone === "muted"
      ? MUTED
      : tone === "down"
        ? DOWN
        : tone === "fg"
          ? FG
          : look.essence;
  const paint = (w: Wall) => {
    const x = w.canvas.getContext("2d");
    if (!x) return;
    const W = w.canvas.width;
    const Hh = w.canvas.height;
    const px = WALL_PX;
    x.clearRect(0, 0, W, Hh);
    x.fillStyle = look.essence + "0b";
    x.fillRect(0, 0, W, Hh);
    x.strokeStyle = look.essence + "30";
    x.lineWidth = 1;
    for (let i = 1; i < W / px; i++) {
      x.beginPath();
      x.moveTo(i * px + 0.5, 0);
      x.lineTo(i * px + 0.5, Hh);
      x.stroke();
    }
    for (let j = 1; j < WALL_H; j++) {
      x.beginPath();
      x.moveTo(0, j * px + 0.5);
      x.lineTo(W, j * px + 0.5);
      x.stroke();
    }
    x.strokeStyle = look.essence + "bb";
    x.lineWidth = 6;
    x.strokeRect(3, 3, W - 6, Hh - 6);
    x.textBaseline = "top";
    let y = px * 1.2;
    const x0 = Math.max(px * 1.2, W * w.x0);
    const max = W - x0 - px * 1.2;
    for (const line of w.lines) {
      x.font = `${line.size}px ${font}`;
      x.fillStyle = ink(line.tone);
      x.globalAlpha = line.alpha ?? 0.87;
      // too long for the wall → cut with an ellipsis
      let t = line.text;
      if (x.measureText(t).width > max) {
        while (t.length && x.measureText(`${t}…`).width > max)
          t = t.slice(0, -1);
        t += "…";
      }
      x.fillText(t, x0, y);
      y += line.size * 1.08;
    }
    x.globalAlpha = 1;
    w.tex.needsUpdate = true;
  };
  const makeWall = (x0: number): { wall: Wall; mesh: THREE.Mesh } => {
    const canvas = document.createElement("canvas");
    canvas.width = 2 * H * WALL_PX;
    canvas.height = WALL_H * WALL_PX;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const wall: Wall = { canvas, tex, lines: [], x0 };
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(wallLen, wallH),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    return { wall, mesh };
  };
  // the left wall carries the agenda (nothing stands in front of it); the right
  // wall's words start past the library pagoda that rises in front of its left end
  const left = makeWall(0);
  const right = makeWall(0.36);
  left.mesh.rotation.y = Math.PI / 2;
  left.mesh.position.set(edge, V / 2 + wallH / 2, -V / 2);
  right.mesh.position.set(-V / 2, V / 2 + wallH / 2, edge);
  village.group.add(left.mesh, right.mesh);

  // --- markers + name tags ---
  const markerGeo = new THREE.OctahedronGeometry(0.2, 0);
  const buildMarkers = (world: World) => {
    world.places.forEach((p, i) => {
      const b = world.bounds[p.id];
      if (!b) return;
      const base = b.getCenter(new THREE.Vector3());
      base.y = b.max.y + 0.6;
      const colour = new THREE.Color(look.essence).multiplyScalar(1.25);
      const mesh = new THREE.Mesh(
        markerGeo,
        new THREE.MeshBasicMaterial({
          color: colour,
          transparent: true,
          opacity: 0.55,
        }),
      );
      mesh.position.copy(base);
      world.scene.add(mesh);
      const label = document.createElement("div");
      label.textContent = p.name;
      label.style.cssText = `position:absolute;left:0;top:0;font:17px/1 ${font};color:${look.essence};text-shadow:0 0 3px #000,0 0 6px #000;white-space:nowrap;opacity:0;transition:opacity 400ms ease`;
      overlay.append(label);
      world.markers.push({
        id: p.id,
        mesh,
        base,
        label,
        phase: i * 0.9,
        scale: 1,
        sx: 0,
        sy: 0,
        w: 0,
      });
    });
  };
  buildMarkers(village);
  buildMarkers(house);

  // hover tip
  const tip = document.createElement("div");
  tip.style.cssText = `position:absolute;padding:6px 10px;border:1px solid #2a2519;border-left:2px solid ${look.essence};background:rgba(14,13,11,0.92);opacity:0;transition:opacity 120ms;white-space:nowrap;font-size:12px;color:${FG}`;
  overlay.append(tip);

  // the shrine's dust: very slow, very faint
  const dust: THREE.Mesh[] = [];
  for (let i = 0; i < 36; i++) {
    const d = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.05, 0.05),
      new THREE.MeshBasicMaterial({
        color: "#7f8a9c",
        transparent: true,
        opacity: 0.5,
      }),
    );
    const r = rng(101 + i);
    d.userData = {
      r: 4 + r.next() * 10,
      a: r.next() * Math.PI * 2,
      y: -2 + r.next() * 12,
      s: 0.02 + r.next() * 0.04,
    };
    dust.push(d);
    shrine.scene.add(d);
  }

  // --- moving bits: chimney smoke, kitchen steam, motes over the gu house ---
  const smoke: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>[] = [];
  const steam: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>[] = [];
  const motes: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Mesh(
      new THREE.BoxGeometry(V * 0.5, V * 0.5, V * 0.5),
      new THREE.MeshBasicMaterial({
        color: MUTED,
        transparent: true,
        opacity: 0,
      }),
    );
    s.userData.phase = i / 5;
    smoke.push(s);
    village.scene.add(s);
    const st = new THREE.Mesh(
      new THREE.BoxGeometry(V * 0.4, V * 0.4, V * 0.4),
      new THREE.MeshBasicMaterial({
        color: "#d8d2c4",
        transparent: true,
        opacity: 0,
      }),
    );
    st.userData.phase = i / 5;
    steam.push(st);
    house.scene.add(st);
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(V * 0.25, V * 0.25, V * 0.25),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color("#b7dcb4").multiplyScalar(1.6),
      }),
    );
    m.userData.phase = i * 1.26;
    motes.push(m);
    village.scene.add(m);
  }

  // --- camera ---
  let current = village;
  const frame = () => {
    const { w, h } = size();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloom.resolution.set(w, h);
    const a = w / h;
    const f0 =
      current === village
        ? 23.5 + (look.half - 12) * 1.8
        : current === shrine
          ? 13
          : 17;
    // the title card sits above the scene: widen a touch and slide the scene
    // down under it
    const f = f0 * 1.14;
    const s = f * 0.075;
    Object.assign(camera, {
      left: (-f * a) / 2,
      right: (f * a) / 2,
      top: f / 2 + s,
      bottom: -f / 2 + s,
    });
    camera.updateProjectionMatrix();
  };
  frame();
  renderPass.scene = village.scene;
  const ro = new ResizeObserver(frame);
  ro.observe(host);

  // --- state the loop reads ---
  let hovered: string | null = null;
  let switching = false;
  let zoomTarget = 1;
  let lantern = false;
  let steaming = false;
  let showAll = false;
  let lastActive = -1e9;
  /** The last time anything was touched — the scene slows down after it. */
  let lastTouch = performance.now();
  let lastFrame = 0;
  const touch = () => (lastTouch = performance.now());
  const cursor = { x: -1e4, y: -1e4 };
  const tilt = { x: 0, y: 0 };

  const setHover = (id: string | null, at: { x: number; y: number } | null) => {
    if (id !== hovered) opts.onHover(id);
    hovered = id;
    renderer.domElement.style.cursor = id ? "pointer" : "default";
    const w = current;
    const b = id ? w.bounds[id] : undefined;
    if (!id || !b) {
      w.outline.visible = false;
      tip.style.opacity = "0";
      return;
    }
    w.outline.box.copy(b).expandByScalar(0.08);
    w.outline.box.min.y += w.group.position.y;
    w.outline.box.max.y += w.group.position.y;
    w.outline.visible = true;
    const p = w.places.find((q) => q.id === id);
    if (!p) return;
    tip.replaceChildren();
    const name = document.createElement("b");
    name.textContent = p.name;
    const hint = document.createElement("span");
    hint.textContent = ` ${p.hint}`;
    hint.style.color = w === shrine ? MUTED : look.essence;
    // a method page is a sentence or two: let it wrap under the name
    const long = p.hint.length > 48;
    if (long) hint.style.display = "block";
    tip.style.whiteSpace = long ? "normal" : "nowrap";
    tip.style.maxWidth = long ? "440px" : "none";
    tip.style.borderLeftColor = w === shrine ? SHRINE_ACCENT : look.essence;
    tip.append(name, hint);
    tip.style.opacity = "1";
    let x: number;
    let y: number;
    if (at) {
      x = at.x + 16;
      y = at.y + 12;
    } else {
      const c = b.getCenter(new THREE.Vector3());
      c.y = b.max.y;
      const v = c.project(camera);
      const { w: sw, h: sh } = size();
      x = ((v.x + 1) / 2) * sw + 12;
      y = ((1 - v.y) / 2) * sh - 36;
    }
    tip.style.transform = `translate(${x}px, ${y}px)`;
  };

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const local = (ev: PointerEvent | MouseEvent) => {
    const r = renderer.domElement.getBoundingClientRect();
    return {
      x: ev.clientX - r.left,
      y: ev.clientY - r.top,
      w: r.width,
      h: r.height,
    };
  };
  const voxAt = (ev: PointerEvent | MouseEvent): Vox | null => {
    const p = local(ev);
    ndc.set((p.x / p.w) * 2 - 1, -(p.y / p.h) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(current.pickables, false)[0];
    if (!hit || hit.instanceId === undefined) return null;
    const list = (hit.object as THREE.InstancedMesh).userData.list as Vox[];
    return list[hit.instanceId] ?? null;
  };
  const pickAt = (ev: PointerEvent | MouseEvent) => voxAt(ev)?.t ?? null;

  // --- the figure ---
  const stage = (): Stage => {
    const { scene, group, places, bounds } = current;
    const where: Where =
      current === house ? "house" : current === shrine ? "shrine" : "village";
    const walk: Walk | null =
      where === "house" ? houseWalk : where === "shrine" ? null : squareWalk;
    return { where, scene, group, places, bounds, walk };
  };
  const walker = createWalker({
    rank: opts.rank,
    essence: look.essence,
    voxel: V,
    still: opts.reducedMotion,
    stage,
    onArrive: opts.onPick,
  });
  let nearby: string | null = null;
  /** The name of the place he's standing at says which key opens it. */
  const nameNearby = () => {
    if (walker.nearby === nearby) return;
    nearby = walker.nearby;
    for (const world of [village, house])
      for (const m of world.markers) {
        const p = world.places.find((q) => q.id === m.id);
        if (!p) continue;
        m.label.textContent = m.id === nearby ? `${p.name} · E` : p.name;
        m.w = 0;
      }
  };
  let homeDark: boolean | null = null;
  /** Nobody up at home: its windows and the bedside lamp go out. */
  const dimHome = () => {
    if (walker.homeDark === homeDark) return;
    homeDark = walker.homeDark;
    const panes = village.glow.window;
    if (panes) {
      (panes.userData.list as Glow[]).forEach((v, i) =>
        panes.setColorAt(
          i,
          tmpC.set(v.c).multiplyScalar(homeDark && v.t === "house" ? 0.12 : 1),
        ),
      );
      if (panes.instanceColor) panes.instanceColor.needsUpdate = true;
    }
    lamp.intensity = homeDark ? 0.15 : 3;
    if (house.glow.lamp)
      (house.glow.lamp.material as THREE.MeshBasicMaterial).color.setScalar(
        homeDark ? 0.12 : GAIN.lamp,
      );
  };

  const go = (where: Where) => {
    const target =
      where === "house" ? house : where === "shrine" ? shrine : village;
    if (switching || current === target) return;
    touch();
    switching = true;
    setHover(null, null);
    zoomTarget = 1.6;
    fade.style.opacity = "1";
    window.setTimeout(() => {
      const from = stage().where;
      current = target;
      renderPass.scene = current.scene;
      camera.zoom = 1.25;
      zoomTarget = 1;
      frame();
      fade.style.opacity = "0";
      switching = false;
      walker.enter(from);
      opts.onWhere(where);
    }, 280);
  };

  // --- input ---
  const onMove = (ev: PointerEvent) => {
    lastActive = performance.now();
    touch();
    const p = local(ev);
    cursor.x = p.x;
    cursor.y = p.y;
    tilt.x = p.x / p.w - 0.5;
    tilt.y = p.y / p.h - 0.5;
    if (!switching) setHover(pickAt(ev), p);
  };
  const onLeave = () => setHover(null, null);
  const onClick = (ev: MouseEvent) => {
    if (switching) return;
    touch();
    const v = voxAt(ev);
    const p = v?.t ? current.places.find((q) => q.id === v.t) : undefined;
    if (p) walker.visit(p);
    else if (v) walker.strollTo([v.x, v.z]);
  };
  // hold Alt to see every name at once
  const onKeyDown = (e: KeyboardEvent) => {
    touch();
    if (!switching) walker.key(e, true);
    if (e.key === "Alt") {
      e.preventDefault();
      showAll = true;
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    walker.key(e, false);
    if (e.key === "Alt") showAll = false;
  };
  const onBlur = () => {
    showAll = false;
    walker.dropKeys();
  };
  renderer.domElement.addEventListener("pointermove", onMove);
  renderer.domElement.addEventListener("pointerleave", onLeave);
  renderer.domElement.addEventListener("click", onClick);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);

  // --- the loop ---
  const clock = new THREE.Clock();
  let t = 0;
  const base = new THREE.Color(look.essence);
  const light = base.clone().lerp(new THREE.Color("#ffffff"), 0.35);
  const tick = () => {
    const dt = Math.min(clock.getDelta(), 0.05);
    t += opts.reducedMotion ? 0 : dt;
    const w = current;
    const ang = Math.PI / 4 + Math.sin(t * 0.06) * 0.1 + tilt.x * 0.07;
    const el = 0.6 - tilt.y * 0.05;
    camera.position.set(
      w.look.x + Math.sin(ang) * Math.cos(el) * 70,
      w.look.y + Math.sin(el) * 70,
      w.look.z + Math.cos(ang) * Math.cos(el) * 70,
    );
    camera.lookAt(w.look);
    camera.zoom += (zoomTarget - camera.zoom) * 0.12;
    camera.updateProjectionMatrix();
    village.group.position.y = Math.sin(t * 0.5) * 0.08;
    shrine.group.position.y = Math.sin(t * 0.35) * 0.1;

    sky.frame(dt);
    if (!switching)
      walker.frame(dt, t, { night: sky.night, rain: sky.raining });
    nameNearby();
    dimHome();
    const g = w.glow;
    if (g.pool) {
      const list = g.pool.userData.list as Vox[];
      list.forEach((v, i) =>
        g.pool.setColorAt(
          i,
          tmpC
            .copy(base)
            .lerp(light, 0.5 + 0.5 * Math.sin(t * 1.6 + v.x * 0.9 + v.z * 0.7)),
        ),
      );
      if (g.pool.instanceColor) g.pool.instanceColor.needsUpdate = true;
    }
    if (g.array)
      (g.array.material as THREE.MeshBasicMaterial).color.setScalar(
        GAIN.array * (0.7 + 0.3 * Math.sin(t * 1.2)),
      );
    if (g.fire) {
      const list = g.fire.userData.list as Glow[];
      list.forEach((v, i) => {
        const k =
          0.85 + Math.sin(t * 13 + i * 2) * 0.12 + Math.sin(t * 7.3 + i) * 0.08;
        tmpM
          .makeScale(v.s, v.s * k, v.s)
          .setPosition(v.x * V, v.y * V + (k - 1) * V * 0.3, v.z * V);
        g.fire.setMatrixAt(i, tmpM);
      });
      g.fire.instanceMatrix.needsUpdate = true;
      stove.intensity = 3 * (0.85 + Math.sin(t * 11) * 0.1);
    }
    // the needs-doing lantern (the house's door in the village, the board's pin inside)
    if (g.lantern) {
      const list = g.lantern.userData.list as Glow[];
      list.forEach((v, i) => {
        const isTodo = v.t === "house" || v.t === "todo";
        // the street lamps (untagged) come on with the dark
        const on = isTodo ? lantern : v.t !== null || sky.night > 0.4;
        g.lantern.setColorAt(
          i,
          tmpC
            .set(v.c)
            .multiplyScalar(
              on ? 1 + (isTodo ? Math.sin(t * 4) * 0.15 : 0) : 0.15,
            ),
        );
      });
      if (g.lantern.instanceColor) g.lantern.instanceColor.needsUpdate = true;
    }
    if (g.mind)
      (g.mind.material as THREE.MeshBasicMaterial).color.setScalar(
        GAIN.mind * (0.75 + 0.25 * Math.sin(t * 0.9)),
      );
    // the shrine: the circle breathes at its level's brightness, the cracks glow
    if (w === shrine) {
      if (g.ring)
        (g.ring.material as THREE.MeshBasicMaterial).color.setScalar(
          ringGain(shrineLevel) * (0.85 + 0.15 * Math.sin(t * 0.6)),
        );
      if (g.crack)
        (g.crack.material as THREE.MeshBasicMaterial).color.setScalar(
          GAIN.crack * (0.8 + 0.2 * Math.sin(t * 0.9)),
        );
      dust.forEach((d) => {
        const u = d.userData;
        u.a += u.s * dt * 0.3;
        d.position.set(
          Math.cos(u.a) * u.r,
          u.y + Math.sin(t * 0.2 + u.r) * 0.3,
          Math.sin(u.a) * u.r,
        );
      });
    }

    smoke.forEach((s) => {
      const k = (s.userData.phase + t * 0.15) % 1;
      s.position.set(
        9 * V + Math.sin(k * 4 + s.userData.phase * 9) * 0.2,
        village.group.position.y + 11 * V + k * 3,
        1 * V,
      );
      s.material.opacity = Math.sin(k * Math.PI) * 0.35;
      s.scale.setScalar(0.6 + k * 1.4);
    });
    steam.forEach((s) => {
      const k = (s.userData.phase + t * 0.22) % 1;
      s.position.set(
        6 * V + Math.sin(k * 5 + s.userData.phase * 9) * 0.1,
        3.6 * V + k * 2,
        -5.5 * V,
      );
      s.material.opacity = steaming ? Math.sin(k * Math.PI) * 0.45 : 0;
    });
    motes.forEach((m) => {
      const ph = m.userData.phase + t * 0.7;
      m.position.set(
        8.5 * V + Math.cos(ph) * 1.4,
        village.group.position.y + 2.4 + Math.sin(ph * 1.7) * 0.4,
        -6.5 * V + Math.sin(ph) * 1.0,
      );
    });

    // markers bob; names show only while the pointer is active, by nearness
    const { w: sw, h: sh } = size();
    const active = performance.now() - lastActive < 2800;
    for (const world of [village, house]) {
      const here = world === current && !switching;
      for (const m of world.markers) {
        const hot = here && hovered === m.id;
        m.scale += ((hot ? 1.6 : 1) - m.scale) * 0.15;
        m.mesh.scale.setScalar(m.scale);
        m.mesh.position.set(
          m.base.x,
          m.base.y +
            world.group.position.y +
            Math.sin(t * 1.8 + m.phase) * 0.09,
          m.base.z,
        );
        m.mesh.rotation.y = t * 0.8 + m.phase;
        m.mesh.material.opacity = hot ? 1 : 0.55;
        if (!here) {
          m.label.style.opacity = "0";
          continue;
        }
        const v = m.mesh.position.clone();
        v.y += 0.35;
        v.project(camera);
        m.sx = ((v.x + 1) / 2) * sw;
        m.sy = ((1 - v.y) / 2) * sh;
        // full within ~70px of the cursor, gone past ~160px
        const near = Math.max(
          0,
          Math.min(
            1,
            1 - (Math.hypot(m.sx - cursor.x, m.sy - cursor.y) - 70) / 90,
          ),
        );
        m.label.style.opacity = String(
          m.id === nearby
            ? 1
            : hot
              ? 0
              : showAll
                ? 0.9
                : active
                  ? 0.9 * near
                  : 0,
        );
      }
    }
    // keep tags from overlapping: walk them bottom-up, lift any that collide
    const placed: { x: number; y: number; w: number }[] = [];
    for (const m of [...current.markers].sort((a, b) => b.sy - a.sy)) {
      if (!m.w) m.w = m.label.offsetWidth || 80;
      let y = m.sy;
      for (let pass = 0; pass < 6; pass++) {
        const hit = placed.find(
          (o) =>
            Math.abs(o.x - m.sx) < (o.w + m.w) / 2 + 6 &&
            Math.abs(o.y - y) < 17,
        );
        if (!hit) break;
        y = hit.y - 18;
      }
      placed.push({ x: m.sx, y, w: m.w });
      m.label.style.transform = `translate(${m.sx}px, ${y}px) translate(-50%, -100%)`;
    }
    composer.render();
  };
  // the app stays open all day: nothing is drawn while the window is hidden, and
  // an untouched scene runs at about half speed
  const paced = () => {
    const now = performance.now();
    if (!frameDue(now, lastFrame, lastTouch)) return;
    lastFrame = now;
    tick();
  };
  const run = () => renderer.setAnimationLoop(document.hidden ? null : paced);
  const onVisibility = () => {
    clock.getDelta();
    run();
  };
  document.addEventListener("visibilitychange", onVisibility);
  if (opts.leftAt) {
    if (opts.leftAt.where === "house") {
      current = house;
      renderPass.scene = house.scene;
      frame();
      walker.enter(null);
      opts.onWhere("house");
    }
    walker.leftAt(opts.leftAt.id);
  }
  run();

  return {
    setWalls(l, r) {
      left.wall.lines = l;
      right.wall.lines = r;
      paint(left.wall);
      paint(right.wall);
    },
    setShrine(s) {
      drawShrine(s);
      if (current === shrine) setHover(null, null);
      walker.setPlatform(s && { open: s.open });
    },
    setSignals(s) {
      lantern = s.lantern;
      steaming = s.steam;
    },
    setSky: sky.set,
    setDoing: walker.setDoing,
    highlight(id) {
      touch();
      if (!switching) setHover(id, null);
    },
    go,
    dispose() {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      for (const world of [village, house, shrine])
        world.scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          const mat = mesh.material as
            | THREE.Material
            | THREE.Material[]
            | undefined;
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else mat?.dispose();
        });
      walker.dispose();
      sky.dispose();
      left.wall.tex.dispose();
      right.wall.tex.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      overlay.remove();
    },
  };
}
