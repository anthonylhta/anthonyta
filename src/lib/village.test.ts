import { describe, expect, it } from "vitest";
import type { AgendaConfig, AgendaEvent } from "./agenda";
import { EMPTY_MEALS_CONFIG, type MealsConfig } from "./meals";
import type { TodoConfig } from "./todo";
import {
  HOUSE_PLACES,
  LOOKS,
  VILLAGE_PLACES,
  WALL_ROWS,
  agendaWall,
  isPast,
  kitchenSteams,
  lanternLit,
  rankWall,
  villageRank,
  wallDate,
} from "./village";

const TODAY = "2026-12-10"; // a Thursday

const ev = (over: Partial<AgendaEvent> = {}): AgendaEvent => ({
  id: Math.random().toString(36).slice(2),
  date: TODAY,
  title: "something",
  ...over,
});
const agenda = (events: AgendaEvent[]): AgendaConfig => ({ v: 1, events });
const wall = (
  events: AgendaEvent[],
  now: string | null = "13:00",
  seqAlarm = false,
) =>
  agendaWall({
    status: "ready",
    cfg: agenda(events),
    today: TODAY,
    now,
    seqAlarm,
  });

describe("villageRank", () => {
  it("reads no seal as rank 1", () => {
    expect(villageRank(null)).toBe(1);
    expect(villageRank(undefined)).toBe(1);
  });
  it("keeps the mortal ranks as they are", () => {
    for (const r of [1, 2, 3, 4, 5]) expect(villageRank(r)).toBe(r);
  });
  it("gives the immortal ranks rank 5's land", () => {
    expect(villageRank(6)).toBe(5);
    expect(villageRank(9)).toBe(5);
  });
  it("never leaves the table on junk", () => {
    expect(villageRank(0)).toBe(1);
    expect(villageRank(Number.NaN)).toBe(1);
  });
});

describe("the land grows with rank", () => {
  it("never shrinks from one rank to the next", () => {
    for (const r of [1, 2, 3, 4] as const) {
      const a = LOOKS[r];
      const b = LOOKS[(r + 1) as 2 | 3 | 4 | 5];
      expect(b.half).toBeGreaterThanOrEqual(a.half);
      expect(b.pool).toBeGreaterThanOrEqual(a.pool);
      expect(b.trees).toBeGreaterThanOrEqual(a.trees);
    }
  });
});

describe("places", () => {
  it("every id is unique across both scenes", () => {
    const ids = [...VILLAGE_PLACES, ...HOUSE_PLACES].map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("every link names an internal route", () => {
    for (const p of [...VILLAGE_PLACES, ...HOUSE_PLACES])
      if (p.kind === "link") expect(p.href).toMatch(/^\/[a-z]*$/);
  });
  it("the village has one way in and the house one way out", () => {
    expect(VILLAGE_PLACES.filter((p) => p.kind === "enter")).toHaveLength(1);
    expect(HOUSE_PLACES.filter((p) => p.kind === "exit")).toHaveLength(1);
  });
});

describe("wallDate", () => {
  it("prints weekday, day and month", () => {
    expect(wallDate(TODAY)).toBe("thu 10 dec");
    expect(wallDate("2027-01-01")).toBe("fri 1 jan");
  });
});

describe("isPast", () => {
  it("only today's timed events can be past", () => {
    expect(isPast(ev({ start: "09:00" }), TODAY, "13:00")).toBe(true);
    expect(isPast(ev({}), TODAY, "23:59")).toBe(false);
    expect(
      isPast(ev({ date: "2026-12-11", start: "09:00" }), TODAY, "13:00"),
    ).toBe(false);
  });
  it("an event is past once its END is behind us", () => {
    expect(isPast(ev({ start: "12:00", end: "14:00" }), TODAY, "13:00")).toBe(
      false,
    );
    expect(isPast(ev({ start: "12:00", end: "12:30" }), TODAY, "13:00")).toBe(
      true,
    );
  });
  it("nothing is past before the clock has been read", () => {
    expect(isPast(ev({ start: "00:01" }), TODAY, null)).toBe(false);
  });
});

describe("agendaWall", () => {
  const texts = (lines: { text: string }[]) => lines.map((l) => l.text);

  it("store off → the date alone", () => {
    const lines = agendaWall({
      status: "offline",
      cfg: null,
      today: TODAY,
      now: null,
      seqAlarm: false,
    });
    expect(texts(lines)).toEqual(["thu 10 dec"]);
  });
  it("locked → sealed, never an error", () => {
    const lines = agendaWall({
      status: "locked",
      cfg: null,
      today: TODAY,
      now: null,
      seqAlarm: false,
    });
    expect(texts(lines).join(" ")).toContain("sealed");
    expect(lines.some((l) => l.tone === "down")).toBe(false);
  });
  it("unreachable and tamper say so in red", () => {
    for (const status of ["unreachable", "tamper"] as const) {
      const lines = agendaWall({
        status,
        cfg: null,
        today: TODAY,
        now: null,
        seqAlarm: false,
      });
      expect(lines[1].tone).toBe("down");
    }
  });
  it("an empty schedule reads nothing ahead", () => {
    expect(texts(wall([]))).toEqual(["thu 10 dec", "nothing ahead"]);
  });
  it("dims what is past and marks what is next", () => {
    const lines = wall([
      ev({ start: "09:30", end: "10:15", title: "dentist" }),
      ev({ start: "14:30", title: "call" }),
      ev({ date: "2026-12-11", title: "bins out" }),
    ]);
    const [, dentist, call, bins] = lines;
    expect(dentist.alpha).toBeLessThan(0.5);
    expect(call.text.startsWith("▸")).toBe(true);
    expect(dentist.text.startsWith("▸")).toBe(false);
    expect(bins.text).toContain("tmr");
    expect(bins.text).toContain("all day");
  });
  it("draws five rows and summarises the tail", () => {
    const events = Array.from({ length: 8 }, (_, i) =>
      ev({ start: `1${i}:00`, title: `e${i}` }),
    );
    const lines = wall(events);
    expect(lines).toHaveLength(1 + WALL_ROWS + 1);
    expect(lines.at(-1)?.text).toContain("+3 more within 14d");
  });
  it("ignores what is past the 14-day horizon", () => {
    expect(texts(wall([ev({ date: "2027-01-30" })]))).toEqual([
      "thu 10 dec",
      "nothing ahead",
    ]);
  });
  it("leads with the rollback alarm when the store went backwards", () => {
    const lines = wall([ev({})], "13:00", true);
    expect(lines[1].text).toContain("rollback");
    expect(lines[1].tone).toBe("down");
  });
});

describe("rankWall", () => {
  it("names the tier and the shade", () => {
    expect(
      rankWall({ rank: 1, shade: "black green" }).map((l) => l.text),
    ).toEqual(["the village", "rank 1 · green copper", "black green"]);
  });
  it("says so when there is no seal", () => {
    expect(rankWall({ rank: null, shade: null }).map((l) => l.text)).toEqual([
      "the village",
      "no seal yet",
    ]);
  });
});

describe("ambient signals", () => {
  const todo = (done: boolean[]): TodoConfig => ({
    v: 1,
    items: done.map((d, i) => ({
      id: `${i}`,
      text: "x",
      done: d,
      created: "2026-12-01T00:00:00Z",
      pinned: false,
    })),
  });
  it("the lantern burns while anything is open", () => {
    expect(lanternLit(todo([true, false]))).toBe(true);
    expect(lanternLit(todo([true, true]))).toBe(false);
  });
  it("an unreadable list leaves the lantern dark", () => {
    expect(lanternLit(null)).toBe(false);
  });
  it("the kitchen steams until something is logged today", () => {
    const logged: MealsConfig = {
      ...EMPTY_MEALS_CONFIG,
      entries: [{ id: "m", date: TODAY, foodId: "f", qty: 1 }],
    };
    expect(kitchenSteams(EMPTY_MEALS_CONFIG, TODAY)).toBe(true);
    expect(kitchenSteams(logged, TODAY)).toBe(false);
    expect(kitchenSteams(null, TODAY)).toBe(false);
  });
});
