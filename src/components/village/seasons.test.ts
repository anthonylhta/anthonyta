import { describe, expect, it } from "vitest";
import { LOOKS } from "@/lib/village";
import { seasonOf } from "@/lib/villagesky";
import { buildVillage } from "./guyue";
import { YEAR, roleOf } from "./seasons";

describe("roleOf", () => {
  const K = buildVillage(LOOKS[1].essence);
  const roles = (list: Parameters<typeof roleOf>[0][]) =>
    new Set(list.map(roleOf).filter(Boolean));
  it("finds everything in the village that turns", () => {
    expect(roles([...K.vox.values()])).toEqual(new Set(["grass", "tree"]));
    expect(roles(K.glows.filter((g) => g.kind === "flower"))).toEqual(
      new Set(["leaf", "stalk", "tuft"]),
    );
  });
  it("leaves what belongs to a building alone", () => {
    for (const v of K.vox.values()) if (v.t) expect(roleOf(v)).toBeNull();
  });
});

describe("the year", () => {
  it("snows in winter only", () => {
    expect(
      Object.entries(YEAR)
        .filter(([, d]) => d.snow)
        .map(([s]) => s),
    ).toEqual(["winter"]);
  });
  it("has as many petals as leaves to pick from", () => {
    for (const { falling } of Object.values(YEAR))
      expect(falling.petals.length).toBe(falling.leaves.length);
  });
  it("is green on new year's day in Sydney", () => {
    expect(seasonOf("2027-01-01")).toBe("summer");
  });
});
