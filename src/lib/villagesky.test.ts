import { describe, expect, it } from "vitest";
import {
  DRAWN_SUN,
  IDLE_AFTER_MS,
  clockHour,
  drawnHour,
  frameDue,
  seasonOf,
  skyLook,
  sydneySun,
} from "./villagesky";

/** Within three minutes of a published time. */
const near = (hour: number, clock: string) =>
  expect(Math.abs(hour - clockHour(clock))).toBeLessThan(3 / 60);

describe("sydneySun", () => {
  it("matches the published times at the solstices, daylight saving and all", () => {
    const june = sydneySun("2026-06-21");
    near(june.rise, "07:00");
    near(june.set, "16:54");
    const december = sydneySun("2026-12-22");
    near(december.rise, "05:41");
    near(december.set, "20:05");
  });
  it("moves an hour when the clocks do", () => {
    // daylight saving ended on 5 April 2026
    const before = sydneySun("2026-04-04");
    const after = sydneySun("2026-04-06");
    expect(before.rise - after.rise).toBeGreaterThan(0.9);
    expect(before.set - after.set).toBeGreaterThan(0.9);
  });
});

describe("drawnHour", () => {
  const winter = { rise: 7, set: 17 };
  it("puts the real sunrise and sunset on the drawn ones", () => {
    expect(drawnHour(7, winter)).toBeCloseTo(DRAWN_SUN.rise);
    expect(drawnHour(12, winter)).toBeCloseTo(13);
    expect(drawnHour(17, winter)).toBeCloseTo(DRAWN_SUN.set);
  });
  it("runs from 0 to 24 and never goes backwards", () => {
    let last = -1;
    for (let h = 0; h <= 24; h += 0.1) {
      const d = drawnHour(h, winter);
      expect(d).toBeGreaterThan(last);
      last = d;
    }
    expect(drawnHour(0, winter)).toBe(0);
    expect(drawnHour(24, winter)).toBeCloseTo(24);
  });
});

describe("skyLook", () => {
  it("groups the weather codes into three skies", () => {
    for (const c of [0, 1, 2]) expect(skyLook(c)).toBe("clear");
    for (const c of [3, 45, 48, 71, 86]) expect(skyLook(c)).toBe("cloud");
    for (const c of [51, 57, 61, 67, 80, 82, 95, 99])
      expect(skyLook(c)).toBe("rain");
  });
});

describe("frameDue", () => {
  const perSecond = (hz: number, touchedAgo: number) => {
    let last = 0;
    let drawn = 0;
    for (let i = 1; i <= hz * 10; i++) {
      const now = 1e6 + (i * 1000) / hz;
      if (!frameDue(now, last, now - touchedAgo)) continue;
      last = now;
      drawn++;
    }
    return drawn / 10;
  };
  it("draws every frame while the scene is being touched", () => {
    expect(perSecond(60, 100)).toBe(60);
    expect(perSecond(144, 100)).toBe(144);
  });
  it("settles near 30 a second once left alone, whatever the screen", () => {
    for (const hz of [60, 120, 144]) {
      const fps = perSecond(hz, IDLE_AFTER_MS + 1);
      expect(fps).toBeGreaterThanOrEqual(27);
      expect(fps).toBeLessThanOrEqual(31);
    }
  });
});

describe("seasonOf", () => {
  it("turns on the first of March, June, September and December", () => {
    for (const [day, season] of [
      ["2027-02-28", "summer"],
      ["2027-03-01", "autumn"],
      ["2027-05-31", "autumn"],
      ["2027-06-01", "winter"],
      ["2027-08-31", "winter"],
      ["2027-09-01", "spring"],
      ["2027-11-30", "spring"],
      ["2027-12-01", "summer"],
    ])
      expect(seasonOf(day), day).toBe(season);
  });
});
