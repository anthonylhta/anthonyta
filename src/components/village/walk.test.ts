import { describe, expect, it } from "vitest";
import { HOUSE_PLACES, LOOKS, VILLAGE_PLACES } from "@/lib/village";
import { approach, lifeOf, wayOut, type Doing } from "@/lib/villagelife";
import { buildVillage } from "./guyue";
import { buildHouse } from "./house";
import { houseGround, squareGround, type Walk } from "./walk";

/** How far the clear cell he'd use is from the one asked for: a stone or a
 *  flower may sit on it, a wall may not stand between. */
const off = (walk: Walk, cell: readonly [number, number]) => {
  const [x, z] = walk.nearest(...cell);
  return Math.hypot(x - cell[0], z - cell[1]);
};

const DOINGS: Doing[] = [
  "locked",
  "work",
  "event",
  "training",
  "asleep",
  "meal",
  "stroll",
];

describe("the ground", () => {
  const { essence } = LOOKS[1];
  const square = squareGround(buildVillage(essence));
  const house = houseGround(buildHouse(essence));

  it("has a way to every place in the square and the house", () => {
    for (const [walk, places, from] of [
      [square, VILLAGE_PLACES, wayOut("village", undefined)],
      [house, HOUSE_PLACES, wayOut("house", "work")],
    ] as const)
      for (const p of places) {
        const cell = approach(p.id);
        expect(cell, p.id).not.toBeNull();
        if (!cell) continue;
        expect(off(walk, cell), p.id).toBeLessThanOrEqual(1);
        expect(walk.path(from, cell), p.id).not.toBeNull();
      }
  });

  it("holds every spot of his day", () => {
    for (const doing of DOINGS) {
      const life = lifeOf(doing);
      for (const [walk, spots] of [
        [square, life.village],
        [house, life.house],
      ] as const)
        for (const s of spots ?? []) {
          if (s.pose === "sleep" || s.pose === "perch") continue; // on furniture
          expect(off(walk, s.cell), `${doing} ${s.cell}`).toBeLessThanOrEqual(
            1,
          );
        }
      expect(square.at(...wayOut("village", doing))).toBeDefined();
      expect(house.at(...wayOut("house", doing))).toBeDefined();
    }
  });

  it("crosses the water only by the stones and the bridge", () => {
    const wet = new Set(
      buildVillage(essence)
        .glows.filter((g) => g.kind === "pool" || g.kind === "fall")
        .map((g) => `${g.x},${g.z}`),
    );
    const way = square.path([-6, 1], [7, 5]);
    expect(way).not.toBeNull();
    for (const [x, z] of way ?? []) expect(wet.has(`${x},${z}`)).toBe(false);
  });

  it("never walks through anything", () => {
    const way = square.path([7, 5], approach("library") ?? [0, 0]);
    let [x, z] = [7, 5];
    for (const [nx, nz] of way ?? []) {
      expect(square.at(nx, nz)).toBeDefined();
      expect(Math.max(Math.abs(nx - x), Math.abs(nz - z))).toBe(1);
      [x, z] = [nx, nz];
    }
  });
});
