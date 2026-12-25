import { describe, expect, it } from "vitest";
import type { AgendaConfig } from "@/lib/agenda";
import { EMPTY_MEALS_CONFIG, type MealsConfig } from "@/lib/meals";
import type { RoutineConfig } from "@/lib/routine";
import {
  formatLeft,
  minutesToEvent,
  parseLeft,
  whatHeDoes,
} from "./villagelife";

const MON = "2026-03-02";
const agenda = (...starts: string[]): AgendaConfig => ({
  v: 1,
  events: starts.map((start, i) => ({
    id: String(i),
    date: MON,
    title: "thing",
    start,
  })),
});
const fed: MealsConfig = {
  ...EMPTY_MEALS_CONFIG,
  entries: [{ id: "m", date: MON, foodId: "f", qty: 1 }],
};
const routine: RoutineConfig = {
  v: 1,
  sleep: { from: "22:00", to: "06:00" },
  training: { from: "18:00", to: "19:00" },
  work: { from: "09:00", to: "17:00", days: [1] },
};
const at = (
  now: string,
  over: Partial<Parameters<typeof whatHeDoes>[0]> = {},
) =>
  whatHeDoes({
    locked: false,
    today: MON,
    now,
    routine,
    agenda: agenda(),
    meals: fed,
    ...over,
  });

describe("whatHeDoes", () => {
  it("follows the routine through a day", () => {
    expect(at("05:00")).toBe("asleep");
    expect(at("07:00")).toBe("stroll");
    expect(at("10:00")).toBe("work");
    expect(at("18:30")).toBe("training");
    expect(at("20:00")).toBe("stroll");
    expect(at("23:00")).toBe("asleep");
  });
  it("puts them in order: locked, work, an event, training, sleep, a meal", () => {
    expect(at("10:00", { locked: true })).toBe("locked");
    expect(at("10:00", { agenda: agenda("10:30") })).toBe("work");
    expect(at("18:30", { agenda: agenda("19:00") })).toBe("event");
    expect(at("18:30", { meals: EMPTY_MEALS_CONFIG })).toBe("training");
    expect(at("23:00", { meals: EMPTY_MEALS_CONFIG })).toBe("asleep");
    expect(at("20:00", { meals: EMPTY_MEALS_CONFIG })).toBe("meal");
  });
  it("only strolls when nothing is known", () => {
    const blank = { routine: null, agenda: null, meals: null };
    for (const now of ["03:00", "10:00", "18:30"])
      expect(at(now, blank)).toBe("stroll");
  });
  it("waits for an event within the hour, and not before", () => {
    const later = { agenda: agenda("21:00") };
    expect(at("19:59", later)).toBe("stroll");
    expect(at("20:00", later)).toBe("event");
    expect(at("21:00", later)).toBe("event");
    expect(at("21:01", later)).toBe("stroll");
  });
});

describe("minutesToEvent", () => {
  it("takes the nearest one still ahead today", () => {
    const cfg = agenda("09:00", "15:30", "14:15");
    expect(minutesToEvent(cfg, MON, "13:45")).toBe(30);
    expect(minutesToEvent(cfg, MON, "16:00")).toBeNull();
    expect(minutesToEvent(cfg, "2026-03-03", "13:45")).toBeNull();
    expect(minutesToEvent(null, MON, "13:45")).toBeNull();
  });
});

describe("where he was left", () => {
  it("round-trips a place and refuses anything else", () => {
    const left = { where: "house", id: "desk" } as const;
    expect(parseLeft(formatLeft(left))).toEqual(left);
    for (const bad of [null, "", "house", "shrine:x", "house:nowhere"])
      expect(parseLeft(bad)).toBeNull();
  });
});
