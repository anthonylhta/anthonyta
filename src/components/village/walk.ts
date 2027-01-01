/**
 * Where the figure can walk. The voxel kit already knows what is solid, so the
 * ground is read off it: a cell counts when there is floor under it and room for
 * him above, and a low step (the house's plinth, the pavilion's base) can be
 * climbed. Pure, so every place's reachability is testable without WebGL.
 */
import type { Cell } from "@/lib/villagelife";
import type { Area } from "@/lib/villageplace";
import { cellsInTheWay, type Piece } from "./pieces";

export interface Ground {
  has: (x: number, y: number, z: number) => boolean;
  get: (x: number, y: number, z: number) => { t: string | null } | undefined;
  glows: readonly { kind: string; x: number; z: number }[];
  /** Things finer than a voxel, in the way all the same. */
  pieces: readonly Piece[];
}

export interface Walk {
  /** The floor's height at a cell (0, or 1 on a step); undefined where he can't be. */
  at: (x: number, z: number) => number | undefined;
  /** The walkable cell closest to a point. */
  nearest: (x: number, z: number) => Cell;
  /** The way from one point to another, cell by cell; null when there is none. */
  path: (from: Cell, to: Cell) => Cell[] | null;
}

/** What he may step up onto; everything else one voxel high is in the way. */
const STEPS = new Set(["house", "library", "shrine"]);

function makeWalk(K: Ground, bounds: Area, steps: boolean): Walk {
  const key = (x: number, z: number) => `${x},${z}`;
  const cells = new Map<string, { x: number; z: number; y: number }>();
  // the formation array is glow laid into the ground: solid enough to stand on
  const inlaid = new Set(
    K.glows.filter((g) => g.kind === "array").map((g) => key(g.x, g.z)),
  );
  const taken = cellsInTheWay(K.pieces);
  for (let x = bounds.x[0]; x <= bounds.x[1]; x++)
    for (let z = bounds.z[0]; z <= bounds.z[1]; z++) {
      if (taken.has(key(x, z))) continue;
      const low = K.get(x, 1, z);
      if (low && !(steps && STEPS.has(low.t ?? ""))) continue;
      if (!low && !K.has(x, 0, z) && !inlaid.has(key(x, z))) continue;
      const y = low ? 1 : 0;
      if (K.has(x, y + 1, z) || K.has(x, y + 2, z)) continue;
      cells.set(key(x, z), { x, z, y });
    }

  const at = (x: number, z: number) =>
    cells.get(key(Math.round(x), Math.round(z)))?.y;
  const nearest = (x: number, z: number): Cell => {
    let best: Cell = [0, 0];
    let least = Infinity;
    for (const c of cells.values()) {
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < least) {
        least = d;
        best = [c.x, c.z];
      }
    }
    return best;
  };
  const path = (from: Cell, to: Cell): Cell[] | null => {
    const start = key(...nearest(...from));
    const goal = key(...nearest(...to));
    const cost = new Map([[start, 0]]);
    const back = new Map<string, string>();
    const open = new Set([start]);
    const done = new Set<string>();
    while (open.size) {
      let here = "";
      let least = Infinity;
      for (const k of open) {
        const c = cost.get(k) ?? Infinity;
        if (c < least) {
          least = c;
          here = k;
        }
      }
      if (here === goal) {
        const way: Cell[] = [];
        for (let k: string | undefined = here; k && k !== start; ) {
          const c = cells.get(k);
          if (c) way.unshift([c.x, c.z]);
          k = back.get(k);
        }
        return way;
      }
      open.delete(here);
      done.add(here);
      const c = cells.get(here);
      if (!c) continue;
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) {
          if (!dx && !dz) continue;
          const k = key(c.x + dx, c.z + dz);
          const n = cells.get(k);
          if (!n || done.has(k)) continue;
          // corners aren't cut, and a step is climbed straight on
          if (
            dx &&
            dz &&
            (n.y !== c.y ||
              at(c.x + dx, c.z) !== c.y ||
              at(c.x, c.z + dz) !== c.y)
          )
            continue;
          const total = least + Math.hypot(dx, dz);
          if (total >= (cost.get(k) ?? Infinity)) continue;
          cost.set(k, total);
          back.set(k, here);
          open.add(k);
        }
    }
    return null;
  };
  return { at, nearest, path };
}

export const squareGround = (K: Ground, area: Area) => makeWalk(K, area, true);

export const houseGround = (K: Ground, area: Area) => makeWalk(K, area, false);
