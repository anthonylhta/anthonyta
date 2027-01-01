import { describe, expect, it } from "vitest";
import { LOOKS } from "@/lib/village";
import { VILLAGE_AT } from "@/lib/villageplace";
import { buildVillage } from "./guyue";
import { CLAN } from "./guyuelife";
import { isAbout, place, step } from "./villagers";
import { squareGround } from "./walk";

const walk = squareGround(
  buildVillage(LOOKS[1].essence),
  VILLAGE_AT[1].squareArea,
);

describe("the clan's hours", () => {
  it("wrap past midnight", () => {
    const watch = CLAN.find((v) => v.id === "night watch")!;
    expect([19, 20, 0, 5, 6].map((h) => isAbout(watch, h))).toEqual([
      false,
      true,
      true,
      true,
      false,
    ]);
  });
  it("leave somebody about at every hour", () => {
    for (let h = 0; h < 24; h += 0.25)
      expect(
        CLAN.some((v) => isAbout(v, h)),
        `${h}`,
      ).toBe(true);
  });
});

describe.each(CLAN)("the $id", (who) => {
  it("can walk every stop from the door", () => {
    for (const [cell] of who.round) {
      const [x, z] = walk.nearest(...cell);
      expect(Math.hypot(x - cell[0], z - cell[1]), `${cell}`).toBeLessThan(1.5);
      expect(walk.path(who.door, cell), `${cell}`).not.toBeNull();
    }
  });

  it("goes round all of them on solid ground, and then goes in", () => {
    const g = place(who, 0, walk, true);
    const seen = new Set<number>();
    for (let i = 0; i < 20 * 240; i++) {
      step(g, 0.05, walk, true);
      if (g.doing === "stay") seen.add(g.stop);
      expect(walk.at(g.x, g.z)).toBeDefined();
    }
    expect(seen.size).toBe(who.round.length);
    for (let i = 0; i < 20 * 60; i++) step(g, 0.05, walk, false);
    expect(g.doing).toBe("in");
    expect(g.out).toBe(0);
    step(g, 0.05, walk, true);
    expect(g.doing).toBe("stay");
  });
});
