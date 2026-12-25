import { describe, expect, it } from "vitest";
import {
  HOUSE_PLACES,
  LOOKS,
  VILLAGE_PLACES,
  type VillageRank,
} from "@/lib/village";
import { approach, lifeOf, wayOut, type Doing } from "@/lib/villagelife";
import { buildHouse, buildVillage } from "./scene";
import { houseGround, squareGround, type Walk } from "./walk";

/** How far the clear cell he'd use is from the one asked for: a stone or a
 *  flower may sit on it, a wall may not stand between. */
const off = (walk: Walk, cell: readonly [number, number]) => {
  const [x, z] = walk.nearest(...cell);
  return Math.hypot(x - cell[0], z - cell[1]);
};

const RANKS: VillageRank[] = [1, 2, 3, 4, 5];
const DOINGS: Doing[] = [
  "locked",
  "work",
  "event",
  "training",
  "asleep",
  "meal",
  "stroll",
];

describe.each(RANKS)("the ground at rank %i", (rank) => {
  const square = squareGround(buildVillage(rank), LOOKS[rank].half);
  const house = houseGround(buildHouse(rank));

  it("has a way to every place in the square and the house", () => {
    for (const [walk, places, from] of [
      [square, VILLAGE_PLACES, wayOut("village", undefined, rank)],
      [house, HOUSE_PLACES, wayOut("house", "work", rank)],
    ] as const)
      for (const p of places) {
        const cell = approach(p.id, rank);
        expect(cell, p.id).not.toBeNull();
        if (!cell) continue;
        expect(off(walk, cell), p.id).toBeLessThanOrEqual(1);
        expect(walk.path(from, cell), p.id).not.toBeNull();
      }
  });

  it("holds every spot of his day", () => {
    for (const doing of DOINGS) {
      const life = lifeOf(doing, rank);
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
      expect(square.at(...wayOut("village", doing, rank))).toBeDefined();
      expect(house.at(...wayOut("house", doing, rank))).toBeDefined();
    }
  });

  it("never walks through anything", () => {
    const way = square.path([8, 5], approach("library", rank) ?? [0, 0]);
    let [x, z] = [8, 5];
    for (const [nx, nz] of way ?? []) {
      expect(square.at(nx, nz)).toBeDefined();
      expect(Math.max(Math.abs(nx - x), Math.abs(nz - z))).toBe(1);
      [x, z] = [nx, nz];
    }
  });
});
