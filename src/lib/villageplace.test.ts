import { describe, expect, it } from "vitest";
import { HOUSE_PLACES, VILLAGE_PLACES } from "@/lib/village";
import { VILLAGE_AT, placeRank } from "@/lib/villageplace";

describe("placeRank", () => {
  it("changes the place at rank 2 and stays at the last one built", () => {
    expect(([1, 2, 3, 4, 5] as const).map(placeRank)).toEqual([1, 2, 2, 2, 2]);
  });
});

describe("every place", () => {
  it("has the same doors, whatever it calls them", () => {
    const doors = (places: readonly { id: string; href?: string }[]) =>
      places.map((p) => [p.id, p.href]);
    for (const at of Object.values(VILLAGE_AT)) {
      expect(doors(at.square)).toEqual(doors(VILLAGE_PLACES));
      expect(doors(at.house)).toEqual(doors(HOUSE_PLACES));
    }
  });
  it("prints the same way back on the button and the door", () => {
    for (const at of Object.values(VILLAGE_AT))
      expect(at.house.find((p) => p.kind === "exit")?.hint).toBe(at.back);
  });
});
