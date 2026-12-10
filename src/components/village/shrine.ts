/**
 * The mind shrine's world — 灵台, the platform: a stone disc floating in a dark
 * void, with the three corpses of the mind ladder seated on it as statues, the
 * skill's circle drawn on the floor, the method's pages as tablets round the
 * edge and the harvests hanging above as lanterns. Part of the village scene and
 * loaded with it (never in any other bundle).
 *
 * What stands here and how it looks is read from `ShrineState` (lib/village) —
 * the seal decides, this only draws. A figure's look IS its stage:
 *   mortal          whole, dull grey, unlit
 *   half a foot in  a crack down the front with pale light leaking through
 *   cut             split clean in two, the halves apart, a hair of light between
 *   returned        rejoined, the seam filled with gold
 * `null` (locked, or nothing sealed) draws the empty platform and a faint circle.
 *
 * The figures and tablets are voxelised from simple solids at a finer grid than
 * the platform, so they read as shapes rather than blocks.
 */
import { SHRINE_LANTERNS, type ShrineState } from "@/lib/village";

/** The slice of the scene's voxel kit the shrine draws with. */
export interface ShrineKit {
  put: (x: number, y: number, z: number, c: string, t?: string | null) => void;
  glow: (
    kind: string,
    x: number,
    y: number,
    z: number,
    c: string,
    t?: string | null,
    s?: number,
  ) => void;
}

/** A fine voxel: positions in coarse-voxel units, `s` its size as a fraction of one. */
export interface FineVox {
  x: number;
  y: number;
  z: number;
  c: string;
  t: string | null;
  s: number;
}

export const SHRINE_BG = "#0a0b0e";

/** The shrine's glow kinds, pushed past 1.0 so the bloom picks them up. The ring
 *  is re-lit every frame from the skill's level. */
export const SHRINE_GAIN: Record<string, number> = {
  ring: 0.9,
  bar: 1.6,
  met: 1.7,
  crack: 1.5,
  seam: 1.5,
  line: 2.2,
  harvest: 1.3,
};

/** The ring's brightness: faint when sealed, brighter with every skill level. */
export function ringGain(level: number | null): number {
  return level === null ? 0.3 : 0.55 + Math.min(level, 9) * 0.25;
}

const V = 0.5; // world units per coarse voxel — the scene's
const FV = 0.09; // world units per fine voxel
const R = 10; // the platform's radius, in coarse voxels
const RING = 6.5; // the circle's radius
const FIG = 1.35; // the statues' scale
const FACE = Math.PI / 4; // the statues face the camera's diagonal
/** Side by side as the camera looks at them: 本我 · 自我 · 超我. */
const SEATS: [number, number][] = [
  [-4, 4],
  [-1, -1],
  [4, -4],
];

const HARVEST: Record<string, string> = {
  emotion: "#f0c27a",
  sense: "#9ec3e0",
  feeling: "#e6b8c8",
};
const CORPSE_STONE = ["#5a5450", "#4e5560", "#5c5e62"];

type P3 = [number, number, number];
const ell = (p: P3, c: P3, r: P3) =>
  ((p[0] - c[0]) / r[0]) ** 2 +
    ((p[1] - c[1]) / r[1]) ** 2 +
    ((p[2] - c[2]) / r[2]) ** 2 <=
  1;

/** A seated figure, facing +z: cushion, crossed legs, torso, arms, hands in the
 *  lap, neck, head. World units, origin on the floor. */
const SEATED = (p: P3) =>
  ell(p, [0, 0.16, 0], [0.95, 0.17, 0.85]) ||
  ell(p, [0, 0.45, 0.12], [0.88, 0.22, 0.58]) ||
  ell(p, [0, 1.12, -0.06], [0.46, 0.62, 0.32]) ||
  ell(p, [-0.47, 1.2, -0.02], [0.17, 0.46, 0.2]) ||
  ell(p, [0.47, 1.2, -0.02], [0.17, 0.46, 0.2]) ||
  ell(p, [0, 0.72, 0.36], [0.32, 0.1, 0.18]) ||
  ell(p, [0, 1.76, -0.06], [0.13, 0.12, 0.13]) ||
  ell(p, [0, 2.04, -0.04], [0.24, 0.3, 0.27]);

/** Where the split runs, by height — a gentle irregular line up the figure. */
const crackX = (y: number) =>
  0.07 * Math.sin(y * 3.1) + 0.03 * Math.sin(y * 7.3);
/** The split starts above the lap. */
const SPLIT_FROM = 0.62;

const NEIGHBOURS: P3[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

/** Voxelise `inside` over a box; keeps only cells with an open face. */
function voxelise(
  inside: (p: P3) => boolean,
  box: [number, number, number, number, number],
): P3[] {
  const cells = new Map<string, P3>();
  const key = (i: number, j: number, k: number) => `${i},${j},${k}`;
  for (let i = Math.floor(box[0] / FV); i <= Math.ceil(box[1] / FV); i++)
    for (let j = 0; j <= Math.ceil(box[2] / FV); j++)
      for (let k = Math.floor(box[3] / FV); k <= Math.ceil(box[4] / FV); k++)
        if (inside([i * FV, j * FV + FV / 2, k * FV]))
          cells.set(key(i, j, k), [i, j, k]);
  const out: P3[] = [];
  for (const [i, j, k] of cells.values())
    if (NEIGHBOURS.some(([a, b, c]) => !cells.has(key(i + a, j + b, k + c))))
      out.push([i * FV, j * FV + FV / 2, k * FV]);
  return out;
}

/** The seated shape, voxelised once — every statue is the same body. */
let seated: P3[] | null = null;
const seatedShape = () =>
  (seated ??= voxelise(SEATED, [-1, 1, 3.1, -0.9, 0.9]));

/** Shade a hex colour by `k`. */
function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * k)))
      .toString(16)
      .padStart(2, "0");
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
}

/**
 * Draw the shrine into `K`; returns the fine voxels (the figures and tablets),
 * which the scene realises as their own mesh. `rnd` is the scene's seeded
 * generator, so the same state always draws the same stone.
 */
export function buildShrine(
  K: ShrineKit,
  rnd: () => number,
  state: ShrineState | null,
): FineVox[] {
  const fine: FineVox[] = [];
  const pick = (a: readonly string[]) => a[Math.floor(rnd() * a.length)];

  // --- the platform: a stone disc with a faint grid, its underside tapering to
  // a point like a stone held in the air ---
  const STONE = ["#33363d", "#2e3138", "#383b42", "#31343a"];
  const LINE = ["#41454e", "#454952"];
  const UNDER = ["#25272c", "#2a2c31", "#222428"];
  for (let x = -R; x <= R; x++)
    for (let z = -R; z <= R; z++) {
      const d = Math.hypot(x, z);
      if (d > R + 0.3) continue;
      K.put(x, 0, z, x % 3 === 0 || z % 3 === 0 ? pick(LINE) : pick(STONE));
      const depth = Math.floor((R + 0.5 - d) * 0.75 + rnd() * 1.5);
      for (let y = -1; y >= -depth; y--) K.put(x, y, z, pick(UNDER));
    }

  // --- the circle: a thin line drawn on the stone ---
  for (let a = 0; a < Math.PI * 2; a += 0.028)
    K.glow(
      "ring",
      Math.cos(a) * RING,
      0.56,
      Math.sin(a) * RING,
      "#9ec3e0",
      "circle",
      0.22,
    );
  if (!state) return fine;

  // the bars: a pale mark for the one standing, gold for each met
  const met = Math.min(state.met, SHRINE_LANTERNS);
  const marks = met + (state.open ? 1 : 0);
  for (let b = 0; b < marks; b++) {
    const a = -Math.PI / 2 + (b / marks) * Math.PI * 2 + 0.3;
    const gold = b < met;
    K.glow(
      gold ? "met" : "bar",
      Math.cos(a) * RING,
      0.75,
      Math.sin(a) * RING,
      gold ? "#d9b45a" : "#cfe2f2",
      "circle",
      0.32,
    );
  }

  // --- placing fine voxels: rotate a local point by `yaw`, scale, set down ---
  const place = (
    pts: P3[],
    cx: number,
    cz: number,
    yaw: number,
    sc: number,
    t: string,
    look: (
      p: P3,
    ) => { c: string; glow?: string; dx?: number; s?: number } | null,
  ) => {
    const cs = Math.cos(yaw);
    const sn = Math.sin(yaw);
    for (const p of pts) {
      const r = look(p);
      if (!r) continue;
      const px = (p[0] + (r.dx ?? 0)) * sc;
      const pz = p[2] * sc;
      const x = (cx * V + px * cs + pz * sn) / V;
      const z = (cz * V - px * sn + pz * cs) / V;
      const y = (p[1] * sc + V / 2) / V;
      const s = (FV / V) * (r.s ?? 1) * sc;
      if (r.glow) K.glow(r.glow, x, y, z, r.c, t, s);
      else fine.push({ x, y, z, c: r.c, t, s });
    }
  };

  // --- the three ---
  const body = seatedShape();
  const top = Math.max(...body.map((p) => p[1]));
  state.figures.forEach((f, i) => {
    const [cx, cz] = SEATS[i];
    const t = `figure${i}`;
    const near = (p: P3, w: number) =>
      p[1] > SPLIT_FROM && Math.abs(p[0] - crackX(p[1])) < w;
    place(body, cx, cz, FACE, FIG, t, (p) => {
      const k = 0.92 + 0.16 * (p[1] / top) + (rnd() - 0.5) * 0.06;
      const c = shade(f.stage === "mortal" ? "#56575c" : CORPSE_STONE[i], k);
      switch (f.stage) {
        case "half a foot in":
          // light leaking through the front, in broken lengths
          return near(p, FV * 0.6) && p[2] > 0 && Math.sin(p[1] * 9) > -0.4
            ? { c: "#bcd6ee", glow: "crack" }
            : { c };
        case "cut":
          if (near(p, FV * 0.9)) return null;
          return {
            c,
            dx: p[1] > SPLIT_FROM ? (p[0] < crackX(p[1]) ? -0.09 : 0.09) : 0,
          };
        case "returned":
          return near(p, FV * 0.6) ? { c: "#d9b45a", glow: "seam" } : { c };
        default:
          return { c };
      }
    });
    if (f.stage === "cut")
      for (let y = SPLIT_FROM; y < top; y += FV)
        place([[crackX(y), y, 0]], cx, cz, FACE, FIG, t, () => ({
          c: "#e6f0fa",
          glow: "line",
          s: 0.35,
        }));
  });

  // --- the method: one tablet per page, on an arc along the far edge, each
  // turned to the middle of the circle; the front carries faint scored lines ---
  const slab = voxelise(
    (p) =>
      Math.abs(p[0]) < 0.26 &&
      Math.abs(p[2]) < 0.06 &&
      p[1] < 0.95 - Math.abs(p[0]) * 0.5,
    [-0.3, 0.3, 1, -0.1, 0.1],
  );
  const n = state.method.length;
  for (let i = 0; i < n; i++) {
    const a = Math.PI * 0.85 + (n === 1 ? 0.5 : i / (n - 1)) * Math.PI * 1.05;
    const x = Math.cos(a) * (R - 1.4);
    const z = Math.sin(a) * (R - 1.4);
    place(slab, x, z, Math.atan2(-x, -z), 1, `tablet${i}`, (p) => {
      const scored =
        p[2] > 0 && Math.abs(Math.sin(p[1] * 40 + p[0] * 9)) < 0.18 ? 0.3 : 0;
      return { c: shade("#44474f", 0.9 + rnd() * 0.15 + scored) };
    });
  }

  // --- the harvests: lanterns hanging above, coloured by the layer they cut ---
  state.harvests.forEach((corpse, i) => {
    const a = -0.55 + i * 0.42;
    K.glow(
      "harvest",
      Math.cos(a) * 6.8,
      14 + (i % 2) * 1.2,
      Math.sin(a) * 6.8 - 2,
      corpse ? HARVEST[corpse] : "#c9c2b0",
      `harvest${i}`,
      0.55,
    );
  });

  return fine;
}
