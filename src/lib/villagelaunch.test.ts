import { describe, expect, it } from "vitest";
import { opensVillage } from "./villagelaunch";

describe("opensVillage", () => {
  const base = { flag: "1", search: "?source=pwa", standalone: true };
  it("opens on the installed app's launch of a device that asked", () => {
    expect(opensVillage(base)).toBe(true);
  });
  it("leaves every other case on the ordinary home", () => {
    expect(opensVillage({ ...base, flag: null })).toBe(false);
    expect(opensVillage({ ...base, standalone: false })).toBe(false);
    expect(opensVillage({ ...base, search: "" })).toBe(false);
    expect(opensVillage({ ...base, search: "?source=share" })).toBe(false);
  });
});
