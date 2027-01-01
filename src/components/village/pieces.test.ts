import { describe, expect, it } from "vitest";
import { LOOKS } from "@/lib/village";
import { VILLAGE_AT } from "@/lib/villageplace";
import { buildHouse } from "./house";
import { cellsInTheWay, pieceTools } from "./pieces";
import { kit, rng } from "./voxels";
import { houseGround } from "./walk";

const blocked = (add: (t: ReturnType<typeof pieceTools>) => void) => {
  const K = kit(rng(1));
  add(pieceTools(K, null));
  return [...cellsInTheWay(K.pieces)].sort();
};

describe("cellsInTheWay", () => {
  it("takes the cells a tall thing stands on", () => {
    expect(blocked(({ on }) => on(2, 3, 0.5, 1, 2, 1, "#fff"))).toEqual([
      "2,3",
    ]);
    expect(blocked(({ on }) => on(2.5, 3, 0.5, 1.4, 2, 1, "#fff"))).toEqual([
      "2,3",
      "3,3",
    ]);
  });
  it("lets him step on a mat and pass under a shelf", () => {
    expect(
      blocked(({ on }) => {
        on(0, 0, 0.5, 3, 0.1, 3, "#fff");
        on(5, 0, 4.5, 3, 0.2, 1, "#fff");
      }),
    ).toEqual([]);
  });
  it("follows a leaning stick along its length", () => {
    expect(
      blocked(({ rod }) => rod([0, 1.5, 0], [2, 1.5, 0], 0.1, "#fff")),
    ).toEqual(["0,0", "1,0", "2,0"]);
  });
});

describe("the house in gu yue", () => {
  const at = VILLAGE_AT[1];
  const K = buildHouse(LOOKS[1].essence);
  it("has something to click for every door", () => {
    const tags = new Set(K.pieces.map((p) => p.t));
    for (const p of at.house) expect(tags, p.id).toContain(p.id);
  });
  it("keeps him out of the fire and the furniture", () => {
    const walk = houseGround(K, at.houseArea);
    for (const [x, z] of [
      [0, -1], // the hearth
      [-5, 4], // the bed
      [5, 3], // the chest
      [5, -6], // the range
    ])
      expect(walk.at(x, z), `${x},${z}`).toBeUndefined();
  });
});
