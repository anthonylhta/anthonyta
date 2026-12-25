import { describe, expect, it } from "vitest";
import {
  atWork,
  EMPTY_ROUTINE,
  flipDay,
  inSpan,
  mealsFrom,
  normalizeRoutine,
  worksOn,
  type RoutineConfig,
} from "./routine";

const MON = "2026-03-02";
const SAT = "2026-03-07";
const office: RoutineConfig = {
  v: 1,
  sleep: { from: "22:00", to: "06:00" },
  work: { from: "09:00", to: "17:00", days: [1, 2, 3, 4, 5] },
};
const nights: RoutineConfig = {
  v: 1,
  work: { from: "20:00", to: "05:00", days: [1] },
};

describe("normalizeRoutine", () => {
  it("round-trips a full record", () => {
    const full = {
      ...office,
      seq: 3,
      training: { from: "18:00", to: "19:00" },
      today: { date: MON, works: false },
    };
    expect(normalizeRoutine(JSON.parse(JSON.stringify(full)))).toEqual(full);
    expect(normalizeRoutine({ v: 1 })).toEqual(EMPTY_ROUTINE);
  });
  it("rejects a bad shape whole", () => {
    for (const bad of [
      null,
      [],
      { v: 2 },
      { v: 1, seq: -1 },
      { v: 1, sleep: { from: "22:00" } },
      { v: 1, sleep: { from: "24:00", to: "06:00" } },
      { v: 1, training: { from: "06:00", to: "06:00" } },
      { v: 1, work: { from: "09:00", to: "17:00" } },
      { v: 1, work: { from: "09:00", to: "17:00", days: [7] } },
      { v: 1, today: { date: "monday", works: true } },
    ])
      expect(normalizeRoutine(bad)).toBeNull();
  });
});

describe("inSpan", () => {
  it("takes the start and leaves the end", () => {
    const s = { from: "09:00", to: "17:00" };
    expect(
      ["08:59", "09:00", "16:59", "17:00"].map((t) => inSpan(s, t)),
    ).toEqual([false, true, true, false]);
  });
  it("runs over midnight", () => {
    const s = { from: "22:00", to: "06:00" };
    expect(
      ["21:59", "22:00", "00:00", "05:59", "06:00"].map((t) => inSpan(s, t)),
    ).toEqual([false, true, true, true, false]);
  });
});

describe("work", () => {
  it("follows the usual week", () => {
    expect(atWork(office, MON, "10:00")).toBe(true);
    expect(atWork(office, MON, "18:00")).toBe(false);
    expect(atWork(office, SAT, "10:00")).toBe(false);
    expect(atWork(EMPTY_ROUTINE, MON, "10:00")).toBe(false);
  });
  it("keeps an overnight shift with the day it started", () => {
    expect(atWork(nights, MON, "02:00")).toBe(false);
    expect(atWork(nights, MON, "21:00")).toBe(true);
    expect(atWork(nights, "2026-03-03", "02:00")).toBe(true);
    expect(atWork(nights, "2026-03-03", "21:00")).toBe(false);
  });
});

describe("flipDay", () => {
  it("changes that day only", () => {
    const off = flipDay(office, MON);
    expect(worksOn(off, MON)).toBe(false);
    expect(worksOn(off, "2026-03-03")).toBe(true);
    expect(worksOn(off, "2026-03-09")).toBe(true);
    expect(worksOn(flipDay(office, SAT), SAT)).toBe(true);
  });
  it("flipped back, leaves the record as it was", () => {
    expect(flipDay(flipDay(office, MON), MON)).toEqual(office);
  });
  it("drops an older flip when a new day is flipped", () => {
    const later = flipDay(flipDay(office, MON), "2026-03-03");
    expect(later.today).toEqual({ date: "2026-03-03", works: false });
  });
});

describe("mealsFrom", () => {
  it("is when he gets up, or noon when nobody said", () => {
    expect(mealsFrom(office)).toBe("06:00");
    expect(mealsFrom(EMPTY_ROUTINE)).toBe("12:00");
    expect(mealsFrom(null)).toBe("12:00");
  });
});
