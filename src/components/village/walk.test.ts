import { describe, expect, it } from "vitest";
import { LOOKS } from "@/lib/village";
import type { Doing } from "@/lib/villagelife";
import { VILLAGE_AT, type PlaceRank } from "@/lib/villageplace";
import { buildVillage } from "./guyue";
import { SETTINGS } from "./settings";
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

const PLACE_RANKS: PlaceRank[] = [1, 2];

describe.each(PLACE_RANKS)("the ground at rank %i", (rank) => {
  const { essence } = LOOKS[rank];
  const place = VILLAGE_AT[rank];
  const square = squareGround(
    SETTINGS[rank].buildSquare(essence),
    place.squareArea,
  );
  const house = houseGround(
    SETTINGS[rank].buildHouse(essence),
    place.houseArea,
  );

  it("has a way to every place in the square and the house", () => {
    for (const [walk, places, from] of [
      [square, place.square, place.squareExit.rest],
      [house, place.house, place.houseExit.work],
    ] as const)
      for (const p of places) {
        const cell = place.approach[p.id];
        expect(cell, p.id).toBeDefined();
        expect(off(walk, cell), p.id).toBeLessThanOrEqual(1);
        expect(walk.path(from, cell), p.id).not.toBeNull();
      }
  });

  it("holds every spot of his day", () => {
    for (const [walk, day, exit] of [
      [square, place.squareDay, place.squareExit],
      [house, place.houseDay, place.houseExit],
    ] as const) {
      for (const doing of DOINGS)
        for (const s of day[doing] ?? []) {
          if (s.pose === "sleep" || s.pose === "perch") continue; // on furniture
          expect(off(walk, s.cell), `${doing} ${s.cell}`).toBeLessThanOrEqual(
            1,
          );
          expect(walk.path(exit.rest, s.cell), doing).not.toBeNull();
        }
      expect(walk.at(...exit.work)).toBeDefined();
      expect(walk.at(...exit.rest)).toBeDefined();
    }
  });

  it("never walks through anything", () => {
    const from = place.squareExit.rest;
    let [x, z] = from;
    for (const [nx, nz] of square.path(from, place.approach.library) ?? []) {
      expect(square.at(nx, nz)).toBeDefined();
      expect(Math.max(Math.abs(nx - x), Math.abs(nz - z))).toBe(1);
      [x, z] = [nx, nz];
    }
  });
});

describe("the stream in gu yue", () => {
  it("is crossed only by the stones and the bridge", () => {
    const K = buildVillage(LOOKS[1].essence);
    const wet = new Set(
      K.glows
        .filter((g) => g.kind === "pool" || g.kind === "fall")
        .map((g) => `${g.x},${g.z}`),
    );
    const way = squareGround(K, VILLAGE_AT[1].squareArea).path([-6, 1], [7, 5]);
    expect(way).not.toBeNull();
    for (const [x, z] of way ?? []) expect(wet.has(`${x},${z}`)).toBe(false);
  });
});
