/**
 * The caravan road, the rank 2 place: a night camp on a mountain ledge. Wagons
 * round a campfire, a pack beetle under its load, a rope bridge over the gorge to
 * where the road goes on. Everything is lit from the fire outward.
 */
import { sitter } from "./people";
import { kit, rng, smallPieces, type Kit } from "./voxels";

/** The ledge's back edges, in voxels from the middle. */
const H = 13;
const G = {
  grass: ["#77703a", "#666436", "#857a40", "#5c6038"],
  trod: ["#6d5a42", "#64523c", "#77634a"],
  path: ["#86735a", "#7a684f", "#8f7c61"],
  dirt: ["#5a4634", "#4d3b2c", "#665040"],
  slate: ["#4c5054", "#565a5d", "#43474b"],
  deep: ["#363a3f", "#3f4347", "#2f3338"],
  wood: ["#6e5238", "#7b5d40", "#634a32"],
  dark: "#1a1512",
  canvas: ["#d6c7a4", "#cfbf9a"],
  rib: "#b39f78",
  pine: ["#2b4a3a", "#24402f", "#335544"],
  maple: ["#b5532e", "#c96a34", "#a04428", "#d98842"],
  shell: ["#23232a", "#2b2b33", "#1d1d23"],
  iron: "#2c2a2a",
};

export function buildCamp(): Kit {
  const r = rng(3);
  const K = kit(r);
  const n = (x: number, z: number) =>
    Math.sin(x * 0.9 + z * 0.3) * 0.7 + Math.sin(z * 1.3 - x * 0.5) * 0.6;
  // the ledge: broken edges on the open sides, whole against the two walls
  const onLedge = (x: number, z: number) =>
    x >= -H &&
    z >= -H &&
    x <= 11.4 + n(z, 3) * 0.9 &&
    z <= (x < -3 ? 8.6 : x <= 2 ? 6.6 : 8.8) + n(x, 7) * 0.5 &&
    x + z <= 17.5 + n(x, z);
  const onFar = (x: number, z: number) =>
    z >= 13 && Math.hypot((x - 0.5) / 1.2, z - 16.2) <= 3.1 + n(x, z) * 0.35;
  const land: [number, number][] = [];
  for (let x = -H; x <= 13; x++)
    for (let z = -H; z <= 20; z++)
      if (onLedge(x, z) || onFar(x, z)) land.push([x, z]);
  const is = new Set(land.map((c) => c.join()));
  // distance to the nearest edge gives the hanging rock its taper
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
    const far = z >= 13,
      e = edge(x, z);
    K.put(x, 0, z, e === 1 && r.next() < 0.45 ? G.slate : G.grass);
    K.put(x, -1, z, G.dirt);
    K.put(x, -2, z, r.next() < 0.5 ? G.dirt : G.slate);
    const depth = far
      ? 3 + e * 1.8 + r.next() * 2
      : 4 + e * 1.1 + r.next() * 2.4;
    for (let y = -3; y > -3 - depth; y--)
      K.put(x, y, z, y > -5 ? G.slate : G.deep);
  }
  const floor = (x: number, z: number, c: string[]) => {
    const v = K.get(x, 0, z);
    if (v) v.c = r.pick(c);
  };
  for (let x = -6; x <= 6; x++)
    for (let z = -6; z <= 6; z++)
      if (Math.hypot(x, z) < 4.6 + n(x, z) * 0.6) floor(x, z, G.trod);
  for (let z = 3; z <= 20; z++)
    for (let x = -1; x <= 1; x++)
      floor(x + (z > 14 ? Math.round((z - 14) * 0.5) : 0), z, G.path);
  for (let x = 2; x <= 9; x++) floor(x, 6, G.path);
  for (let k = 0; k < 7; k++) {
    floor(-3 - k, -2, G.path);
    floor(-3, -3 - k, G.path);
  }

  const bit = smallPieces(K);
  const man = (x: number, z: number, c: string, hat: boolean) => {
    const y = 1;
    bit(x, y - 0.1, z, c, 0.8);
    bit(x, y + 0.55, z, c, 0.66);
    bit(x, y + 1.15, z, "#d9b896", 0.55);
    bit(x, y + 1.48, z, hat ? "#b79a5a" : "#1d1815", hat ? 0.72 : 0.5);
    if (hat) bit(x, y + 1.75, z, "#a08a55", 0.36);
  };
  // --- the bridge over the gorge ---
  const gate = "gate";
  for (let z = 7; z <= 15; z++)
    for (let x = -1; x <= 1; x++)
      if (!K.has(x, 0, z)) K.put(x, 0, z, z % 2 ? G.wood : "#574029", gate);
  for (const x of [-2, 2]) {
    for (const z of [7, 13]) {
      K.box(x, 1, z, x, 3, z, "#5a422c", gate);
      if (!K.has(x, 0, z)) K.put(x, 0, z, G.slate, gate);
    }
    for (let k = 1; k < 24; k++)
      bit(
        x,
        2.7 - Math.sin((k / 24) * Math.PI) * 1.3,
        7 + k * 0.25,
        "#c2a873",
        0.2,
      );
    for (let z = 8; z < 13; z++) bit(x * 0.86, 0.9, z, "#9a835c", 0.22);
  }
  K.glow("lantern", -2, 3.8, 7, "#f5a524", null, 0.55);
  K.glow("lantern", 2, 3.8, 13, "#f5a524", null, 0.55);
  // the milestone, on the far side
  K.box(-2, 1, 15, -2, 2, 15, "#6a6e70", gate);
  K.put(-2, 3, 15, "#7b8082", gate);
  K.glow("paper", -2, 2.2, 15.46, "#e0553f", gate, 0.4);

  // --- the campfire ---
  const fire = "sea";
  for (let a = 0; a < 10; a++) {
    const x = Math.round(Math.cos((a / 10) * 6.283) * 1.7),
      z = Math.round(Math.sin((a / 10) * 6.283) * 1.7);
    K.glow(
      "coin",
      x * 0.93,
      0.7,
      z * 0.93,
      r.pick(["#5b5e60", "#4c4f52"]),
      fire,
      0.5,
    );
  }
  for (let x = -1; x <= 1; x++)
    for (let z = -1; z <= 1; z++) {
      floor(x, z, ["#2a211b", "#33271f"]);
      K.del(x, 1, z);
    }
  K.put(-1, 1, 0, "#3a2718", fire);
  K.put(1, 1, 0, "#3a2718", fire);
  K.put(0, 1, 1, "#3a2718", fire);
  K.put(0, 1, -1, "#3a2718", fire);
  K.glow("fire", 0, 1, 0, "#ffb04a", fire, 1.5);
  K.glow("fire", 0, 2.1, 0, "#ff8a3a", fire, 1.15);
  K.glow("fire", 0.1, 2.9, 0, "#f0603a", fire, 0.8);
  K.glow("fire", -0.1, 3.8, 0.1, "#e0553f", fire, 0.36);
  K.glow("fire", 0.8, 1.4, 0.2, "#f0603a", fire, 0.5);
  K.glow("fire", -0.7, 1.5, -0.3, "#f0603a", fire, 0.5);
  // logs, and the travellers on them
  K.box(-4, 1, -1, -4, 1, 1, G.wood);
  K.box(-1, 1, -4, 1, 1, -4, G.wood);
  sitter(K, -4, 1.5, 0, Math.PI / 2, { coat: "#2a6fb0", hair: "#1d1815" });
  sitter(K, 0.8, 1.5, -4, 0, { coat: "#a8463a", hair: "#1d1815", hat: true });
  sitter(K, -0.8, 1.5, -4, 0, { coat: "#8a7656", hair: "#1d1815" });
  man(-3, -3, "#4f7a5c", true);

  // --- wagons: a bed on wheels under a hooped canvas ---
  const wagon = (
    t: string,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    o: { canvas?: string[]; rib?: string; tall?: number } = {},
  ) => {
    const c = o.canvas ?? G.canvas,
      rib = o.rib ?? G.rib;
    K.box(x0, 2, z0, x1, 2, z1, G.wood, t);
    K.box(x0, 3, z0, x1, 3, z1, "#5a422c", t);
    const w = z1 - z0,
      tall = o.tall ?? 3;
    for (let y = 0; y < tall + 1; y++) {
      const inset =
        y < tall - 1 ? 0 : y === tall - 1 ? (w > 3 ? 1 : 0) : w > 3 ? 2 : 1;
      K.box(
        x0,
        4 + y,
        z0 + inset,
        x1,
        4 + y,
        z1 - inset,
        (x) => ((x - x0) % 2 ? r.pick(c) : rib),
        t,
      );
    }
    const wheel = (x: number, z: number) => {
      for (let a = -1; a <= 1; a++)
        for (let y = 1; y <= 3; y++) {
          const hub = a === 0 && y === 2,
            rim = a !== 0 && y !== 2;
          const col = hub ? "#b08a3e" : rim ? "#4a3524" : "#3a2a1d";
          K.put(x + a, y, z, col, t);
        }
    };
    wheel(x0 + 1, z1 + 1);
    wheel(x1 - 1, z1 + 1);
    K.put(x0 + 1, 1, z0, G.wood, t);
    K.put(x1 - 1, 1, z0, G.wood, t);
  };

  // your wagon — right, where the house stood; door at the near end
  const home = "house";
  wagon(home, 6, 0, 11, 3, { tall: 3 });
  K.box(8, 3, 3, 8, 5, 3, G.dark, home); // the way in, between the wheels
  K.box(8, 1, 4, 8, 1, 4, G.wood, home);
  K.box(8, 2, 4, 8, 2, 4, G.wood, home);
  for (const x of [6, 10]) {
    K.del(x, 5, 3);
    K.glow("window", x, 5, 3, "#f0c27a", home, 0.9);
  }
  K.del(11, 5, 1);
  K.glow("window", 11, 5, 1, "#f0c27a", home, 0.9);
  K.box(9, 8, 1, 9, 10, 1, G.iron, home);
  K.glow("lantern", 7, 4.4, 3.9, "#e0553f", home, 0.6);

  // gu wagon — dark canvas, jars along its side
  const gu = "gu";
  wagon(gu, 7, -10, 11, -7, { canvas: ["#638b74", "#5a806b"], rib: "#3f5f50" });
  for (const [x, c] of [
    [8, "#b7dcb4"],
    [9, "#9ec3e0"],
    [10, "#e6b8c8"],
  ] as const)
    K.glow("lamp", x, 3.2, -5.6, c, gu, 0.42);
  K.box(8, 1, -6, 10, 2, -6, G.wood, gu);

  // book wagon — back corner
  const lib = "library";
  wagon(lib, -11, -11, -7, -8, {
    canvas: ["#849cbd", "#7a92b3"],
    rib: "#5a708d",
    tall: 4,
  });
  K.del(-7, 5, -9);
  K.glow("window", -7, 5, -9, "#f0c27a", lib, 0.9);
  K.box(-9, 1, -6, -8, 1, -6, G.wood, lib);
  K.put(-9, 2, -6, "#c9b98f", lib);
  K.put(-8, 2, -6, "#7f3428", lib);

  // a lantern at the corner of each, so the back row stays apart after dark
  for (const [x, y, z] of [
    [6.3, 5.6, -6.3],
    [-6.3, 6.2, -7.3],
    [-7.2, 5.4, 2.6],
  ]) {
    K.glow("lantern", x, y, z, "#f5a524", null, 0.5);
    bit(x, y + 0.45, z, G.iron, 0.4);
  }

  // the pack beetle — black, broad, a load roped to its back
  const b = "counting";
  const cz = -2.5,
    cx = -10;
  for (let x = -13; x <= -7; x++)
    for (let z = -7; z <= 2; z++)
      for (let y = 2; y <= 5; y++) {
        const d =
          ((x - cx) / 2.7) ** 2 + ((z - cz) / 4.4) ** 2 + ((y - 2) / 3.5) ** 2;
        if (d <= 1)
          K.put(
            x,
            y,
            z,
            x === cx && y > 3
              ? "#14171b"
              : y === 2
                ? "#6b4a30"
                : (z + 20) % 3 === 0
                  ? "#2a343c"
                  : ["#3f4f5a", "#384650", "#46586a"],
            b,
          );
      }
  K.box(-11, 2, 2, -9, 3, 3, "#6b4a30", b);
  K.box(-11, 4, 2, -9, 4, 2, "#384650", b);
  for (const q of [-1, 1])
    for (let k = 0; k < 5; k++)
      bit(
        -10 + q * (0.6 + k * 0.22),
        4 + k * 0.42,
        3.4 + k * 0.4,
        "#8a6a48",
        0.26,
      );
  K.glow("coin", -11, 3, 3.5, "#f5c86a", b, 0.32);
  K.glow("coin", -9, 3, 3.5, "#f5c86a", b, 0.32);
  for (const z of [-5, -3, -1]) {
    bit(-6.9, 2, z, "#5a3f2a", 0.6);
    bit(-6.5, 1.4, z, "#5a3f2a", 0.5);
    bit(-6.3, 0.8, z, "#4a3322", 0.45);
  }
  K.box(-11, 6, -4, -9, 6, -1, "#7a5f42", b);
  K.box(-11, 7, -4, -10, 7, -3, "#b08a3e", b);
  K.box(-10, 7, -2, -9, 8, -1, "#7f3428", b);
  K.put(-9, 7, -4, "#c9b98f", b);
  K.glow("coin", -8.9, 7.4, -3, "#eed069", b, 0.5);

  // guard post — spears and a red banner
  const post = "post";
  K.box(-5, 1, -6, -5, 7, -6, "#5a422c", post);
  K.box(-4, 5, -6, -3, 7, -6, ["#c0392f", "#b0332a"], post);
  K.put(-4, 4, -6, "#c0392f", post);
  for (const q of [-6, -6.7]) {
    for (let k = 0; k < 9; k++) bit(q, 0.8 + k * 0.45, -5, "#7b5d40", 0.24);
    bit(q, 4.9, -5, "#d8d2c4", 0.34);
  }
  man(-4, -5, "#5a2a24", false);

  // notice board
  const bd = "board";
  K.box(2, 1, -5, 2, 3, -5, G.wood, bd);
  K.box(5, 1, -5, 5, 3, -5, G.wood, bd);
  K.box(2, 4, -5, 5, 4, -5, "#4a3524", bd);
  K.box(3, 2, -5, 4, 3, -5, "#836648", bd);
  for (const [x, y] of [
    [3, 3],
    [4, 2],
    [3, 2],
  ])
    K.glow("paper", x, y, -4.45, "#e8e2d4", bd, 0.7);

  // mahjong — a low table by the road, tiles out
  const mj = "parlour";
  K.box(3, 1, 7, 5, 1, 8, "#3f6a44", mj);
  for (const [x, z] of [
    [3, 7],
    [4, 7],
    [5, 8],
    [3, 8],
  ])
    K.glow("paper", x, 1.62, z, "#efe8e0", mj, 0.34);
  man(6, 8, "#6a5a8e", true);
  man(4, 6, "#7a6a4a", false);

  // ward stones — the array, set for one night
  for (let x = -10; x <= -4; x++)
    for (let z = 2; z <= 8; z++) {
      const d = Math.hypot(x + 7, z - 5.0);
      if (K.has(x, 0, z) && (Math.abs(d - 2.3) < 0.45 || d < 0.6)) {
        K.del(x, 0, z);
        K.glow("array", x, 0, z, "#f5a524", "array");
      }
    }
  for (const [x, z, h] of [
    [-10, 3, 2],
    [-4, 2, 2],
    [-10, 8, 2],
    [-4, 8, 1],
  ]) {
    K.box(x, 1, z, x, h, z, G.slate, "array");
    K.glow("array", x, h + 0.2, z + 0.42, "#f5a524", "array", 0.3);
  }

  // wayside shrine
  const sh = "shrine";
  K.box(-3, 1, -12, 0, 1, -10, G.slate, sh);
  K.box(-3, 2, -12, -3, 4, -10, "#3a3634", sh);
  K.box(0, 2, -12, 0, 4, -10, "#3a3634", sh);
  K.box(-3, 2, -12, 0, 4, -12, "#3a3634", sh);
  K.box(-4, 5, -12, 1, 5, -9, "#26282b", sh);
  K.box(-3, 6, -12, 0, 6, -10, "#26282b", sh);
  K.box(-2, 7, -11, -1, 7, -11, "#26282b", sh);
  K.glow("mind", -1.5, 2.6, -10.8, "#c0392f", sh, 1.3);

  // --- the mountain: outcrops, pines, maples ---
  const rock = (x0: number, z0: number, rad: number, h: number) => {
    for (let x = x0 - rad; x <= x0 + rad; x++)
      for (let z = z0 - rad; z <= z0 + rad; z++) {
        const top = Math.round(
          h * (1 - Math.hypot(x - x0, z - z0) / (rad + 0.8)) + r.next(),
        );
        if (is.has([x, z].join()))
          for (let y = 1; y <= top; y++)
            if (!K.has(x, y, z))
              K.put(x, y, z, y === top && r.next() < 0.4 ? G.grass : G.slate);
      }
  };
  rock(-13, -13, 3, 7);
  rock(3, -13, 2, 3);
  rock(12, -5, 1, 2);
  rock(-13, 6, 1, 3);
  rock(-12, 9, 1, 2);
  rock(4, 17, 1, 2);
  const pine = (x: number, z: number, h: number) => {
    if (!is.has([x, z].join())) return;
    K.box(x, 1, z, x, h, z, "#46362a");
    for (let y = 2; y <= h + 1; y++) {
      const up = h + 1 - y,
        rad = Math.max(
          0,
          up > 5
            ? 2 + (up % 2 ? 0 : 1)
            : Math.floor((up + 1) / 2) - (up % 2 ? 0 : 1) + (up > 1 ? 1 : 0),
        );
      for (let a = -rad; a <= rad; a++)
        for (let c = -rad; c <= rad; c++)
          if (Math.abs(a) + Math.abs(c) <= rad && !K.has(x + a, y, z + c))
            K.put(x + a, y, z + c, G.pine);
    }
    K.put(x, h + 2, z, G.pine);
  };
  pine(5, -12, 7);
  pine(-6, -13, 6);
  pine(12, -11, 6);
  pine(-12, -10, 6);
  pine(-12, 7, 5);
  pine(1, -13, 6);
  const maple = (x: number, z: number) => {
    if (!is.has([x, z].join())) return;
    K.box(x, 1, z, x, 3, z, "#4b3b2a");
    for (let a = -2; a <= 2; a++)
      for (let c = -2; c <= 2; c++)
        for (let y = 0; y <= 2; y++)
          if (
            Math.abs(a) + Math.abs(c) + y < 4 &&
            r.next() < 0.86 &&
            !K.has(x + a, 4 + y, z + c)
          )
            K.put(x + a, 4 + y, z + c, G.maple, null, true);
  };
  maple(4, -10);
  maple(3, 18);
  // fallen leaves, crates, and one more traveller's tent
  const clear = (x: number, z: number) => K.has(x, 0, z) && !K.has(x, 1, z);
  for (let i = 0; i < 46; i++) {
    const x = -13 + Math.floor(r.next() * 25),
      z = -13 + Math.floor(r.next() * 32);
    if (clear(x, z))
      K.glow(
        "flower",
        x + r.next() - 0.5,
        0.56,
        z + r.next() - 0.5,
        r.pick(["#c96a34", "#b5532e", "#d98842", "#e0553f"]),
        null,
        0.24,
      );
  }
  for (const [x, z, h] of [
    [4, -8, 2],
    [5, -8, 1],
    [4, -7, 1],
    [-6, 1, 1],
    [12, 0, 1],
  ])
    if (clear(x, z)) K.box(x, 1, z, x, h, z, ["#7a5f42", "#6f5539"]);
  return K;
}
