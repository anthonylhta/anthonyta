import { describe, expect, it } from "vitest";
import {
  absorbedThisWeek,
  buildFullSeries,
  buildStepSeries,
  burnWeekly,
  cashAt,
  committedWeeklyCents,
  debitDays,
  debtBalanceAt,
  debtsAt,
  assetsAt,
  assetBalanceAt,
  upsertAsset,
  removeAsset,
  debitDueDay,
  debitLogKey,
  debitNextDay,
  importPortfolioCsv,
  indexBaseline,
  investedAt,
  isFinConfig,
  isPortfolioSnapshot,
  lastInvestedDay,
  isSnapIndex,
  latestEntry,
  monthToDateBaseline,
  normalizeFinConfig,
  pickBaseline,
  quarterStart,
  recoveredThisWeek,
  removeDebit,
  removeDebt,
  upsertDebt,
  payEvents,
  payThisWeek,
  setUsualPay,
  spentThisQuarter,
  weeklyFlow,
  SNAP_INDEX_MAX_DAYS,
  sydneyDaysAgo,
  sydneyToday,
  upsertDebit,
  upsertEntry,
  upsertIncome,
  removeIncome,
  upsertInvested,
  upsertIndexDay,
  type DebitEntry,
  type AssetEntry,
  type DebtEntry,
  type FinConfig,
  type NetWorthPoint,
  type SnapIndex,
  type SnapIndexDay,
} from "./fin";
import type { Portfolio } from "./portfolio";

// Ascending, unique dates from a fixed epoch — for building oversized/full fixtures.
const dayFromEpoch = (i: number) =>
  new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);

/** A v2 config with defaults, overridable per test. */
const cfg2 = (partial: Partial<Omit<FinConfig, "v">> = {}): FinConfig => ({
  v: 2,
  entries: [],
  invested: [],
  portfolio: null,
  ...partial,
});

const SNAPSHOT: Portfolio = {
  asOf: "12 Jul, 14:30",
  holdings: [
    {
      code: "NDQ",
      units: 40,
      last: 50.1,
      value: 2004,
      cost: 1800,
      dayGain: 12.4,
      pnl: 204,
      pnlPct: 11.3,
    },
  ],
  totals: { value: 2004, cost: 1800, dayGain: 12.4, pnl: 204, pnlPct: 11.3 },
};

describe("isFinConfig", () => {
  const valid = cfg2({
    entries: [
      { date: "2026-06-20", cash: 100, hisa: 200, rate: 4.5 },
      { date: "2026-06-25", cash: 150, hisa: 0, rate: null },
    ],
    invested: [{ date: "2026-06-22", investedCents: 200400 }],
    portfolio: SNAPSHOT,
  });
  it("accepts a well-formed config, including an empty one", () => {
    expect(isFinConfig(valid)).toBe(true);
    expect(isFinConfig(cfg2())).toBe(true);
  });
  it("rejects a wrong version or a non-object (v1 goes through normalize)", () => {
    expect(isFinConfig({ v: 1, entries: [] })).toBe(false);
    expect(isFinConfig(null)).toBe(false);
    expect(isFinConfig("nope")).toBe(false);
    expect(isFinConfig({ ...cfg2(), entries: "no" })).toBe(false);
    expect(isFinConfig({ ...cfg2(), invested: "no" })).toBe(false);
  });
  it("rejects a bad date shape", () => {
    const bad = (date: unknown) =>
      cfg2({
        entries: [{ date: date as string, cash: 1, hisa: 1, rate: null }],
      });
    expect(isFinConfig(bad("2026-6-1"))).toBe(false);
    expect(isFinConfig(bad("not-a-date"))).toBe(false);
    expect(isFinConfig(bad(20260601))).toBe(false);
  });
  it("rejects negative, NaN, or Infinity numbers", () => {
    const one = (extra: object) =>
      cfg2({
        entries: [{ date: "2026-06-20", cash: 0, hisa: 0, rate: 0, ...extra }],
      });
    expect(isFinConfig(one({ cash: -1 }))).toBe(false);
    expect(isFinConfig(one({ hisa: NaN }))).toBe(false);
    expect(isFinConfig(one({ cash: Infinity }))).toBe(false);
    expect(isFinConfig(one({ rate: -2 }))).toBe(false);
    expect(isFinConfig(one({ rate: undefined }))).toBe(false); // must be number|null
  });
  it("rejects non-ascending or duplicate dates in either series", () => {
    const entrySeq = (a: string, b: string) =>
      cfg2({
        entries: [
          { date: a, cash: 1, hisa: 1, rate: null },
          { date: b, cash: 1, hisa: 1, rate: null },
        ],
      });
    expect(isFinConfig(entrySeq("2026-06-25", "2026-06-20"))).toBe(false);
    expect(isFinConfig(entrySeq("2026-06-20", "2026-06-20"))).toBe(false);
    const investedSeq = (a: string, b: string) =>
      cfg2({
        invested: [
          { date: a, investedCents: 1 },
          { date: b, investedCents: 2 },
        ],
      });
    expect(isFinConfig(investedSeq("2026-06-25", "2026-06-20"))).toBe(false);
    expect(isFinConfig(investedSeq("2026-06-20", "2026-06-20"))).toBe(false);
  });
  it("rejects bad invested cents (negative, fractional, NaN)", () => {
    const one = (investedCents: number) =>
      cfg2({ invested: [{ date: "2026-06-20", investedCents }] });
    expect(isFinConfig(one(-1))).toBe(false);
    expect(isFinConfig(one(1.5))).toBe(false);
    expect(isFinConfig(one(NaN))).toBe(false);
  });
  it("rejects oversized series (> 4000)", () => {
    const entries = Array.from({ length: 4001 }, (_, i) => ({
      date: dayFromEpoch(i),
      cash: 0,
      hisa: 0,
      rate: null,
    }));
    expect(isFinConfig(cfg2({ entries }))).toBe(false);
    const invested = Array.from({ length: 4001 }, (_, i) => ({
      date: dayFromEpoch(i),
      investedCents: 0,
    }));
    expect(isFinConfig(cfg2({ invested }))).toBe(false);
  });
});

describe("isPortfolioSnapshot", () => {
  it("accepts a well-formed snapshot, with or without holdings", () => {
    expect(isPortfolioSnapshot(SNAPSHOT)).toBe(true);
    expect(isPortfolioSnapshot({ ...SNAPSHOT, holdings: [] })).toBe(true);
  });
  it("allows negative gains and P&L (losses are numbers too)", () => {
    expect(
      isPortfolioSnapshot({
        ...SNAPSHOT,
        totals: { ...SNAPSHOT.totals, dayGain: -50, pnl: -100, pnlPct: -5.2 },
      }),
    ).toBe(true);
  });
  it("rejects a bad code, a non-finite figure, or oversized shapes", () => {
    const withHolding = (extra: object) => ({
      ...SNAPSHOT,
      holdings: [{ ...SNAPSHOT.holdings[0], ...extra }],
    });
    expect(isPortfolioSnapshot(withHolding({ code: "" }))).toBe(false);
    expect(isPortfolioSnapshot(withHolding({ code: "X".repeat(21) }))).toBe(
      false,
    );
    expect(isPortfolioSnapshot(withHolding({ value: NaN }))).toBe(false);
    expect(isPortfolioSnapshot(withHolding({ pnl: Infinity }))).toBe(false);
    expect(isPortfolioSnapshot({ ...SNAPSHOT, asOf: "x".repeat(101) })).toBe(
      false,
    );
    expect(
      isPortfolioSnapshot({
        ...SNAPSHOT,
        holdings: Array.from({ length: 501 }, () => SNAPSHOT.holdings[0]),
      }),
    ).toBe(false);
    expect(isPortfolioSnapshot(null)).toBe(false);
  });
});

describe("normalizeFinConfig", () => {
  it("passes a v2 config through untouched", () => {
    const v2 = cfg2({ portfolio: SNAPSHOT });
    expect(normalizeFinConfig(v2)).toBe(v2);
  });
  it("lifts a v1 (cash-only) config to v2 with empty invested + portfolio", () => {
    const entries = [{ date: "2026-06-20", cash: 100, hisa: 0, rate: null }];
    expect(normalizeFinConfig({ v: 1, entries })).toEqual(cfg2({ entries }));
  });
  it("is null for anything unrecognizable — never a guessed shape", () => {
    expect(normalizeFinConfig(null)).toBeNull();
    expect(normalizeFinConfig({ v: 3, entries: [] })).toBeNull();
    expect(normalizeFinConfig({ v: 1, entries: "no" })).toBeNull();
    expect(
      normalizeFinConfig({ v: 2, entries: [], invested: [], portfolio: 42 }),
    ).toBeNull();
  });
});

describe("isSnapIndex", () => {
  const valid: SnapIndex = {
    v: 1,
    days: [
      { date: "2026-06-20", readingChapters: 3 },
      { date: "2026-06-21", readingChapters: 5 },
    ],
  };
  it("accepts a well-formed index, including an empty one", () => {
    expect(isSnapIndex(valid)).toBe(true);
    expect(isSnapIndex({ v: 1, days: [] })).toBe(true);
  });
  it("rejects a wrong version or non-array days", () => {
    expect(isSnapIndex({ v: 0, days: [] })).toBe(false);
    expect(isSnapIndex({ v: 1, days: {} })).toBe(false);
    expect(isSnapIndex(null)).toBe(false);
  });
  it("rejects a bad date or a non-integer chapter count", () => {
    const one = (extra: object) => ({
      v: 1,
      days: [{ date: "2026-06-20", readingChapters: 0, ...extra }],
    });
    expect(isSnapIndex(one({ date: "6/20" }))).toBe(false);
    expect(isSnapIndex(one({ readingChapters: -1 }))).toBe(false);
    expect(isSnapIndex(one({ readingChapters: 2.5 }))).toBe(false);
    expect(isSnapIndex(one({ readingChapters: Infinity }))).toBe(false);
  });
  it("rejects non-ascending days", () => {
    expect(
      isSnapIndex({
        v: 1,
        days: [
          { date: "2026-06-21", readingChapters: 1 },
          { date: "2026-06-20", readingChapters: 1 },
        ],
      }),
    ).toBe(false);
  });
  it("rejects an index past the 500-day slack cap", () => {
    const days = Array.from({ length: 501 }, (_, i) => ({
      date: dayFromEpoch(i),
      readingChapters: 0,
    }));
    expect(isSnapIndex({ v: 1, days })).toBe(false);
  });
});

describe("upsertEntry / upsertInvested", () => {
  const base = cfg2({
    entries: [
      { date: "2026-06-10", cash: 1, hisa: 1, rate: null },
      { date: "2026-06-30", cash: 3, hisa: 3, rate: null },
    ],
    invested: [{ date: "2026-06-15", investedCents: 100 }],
    portfolio: SNAPSHOT,
  });
  it("inserts a middle entry keeping ascending order", () => {
    const out = upsertEntry(base, {
      date: "2026-06-20",
      cash: 2,
      hisa: 2,
      rate: 4,
    });
    expect(out.entries.map((e) => e.date)).toEqual([
      "2026-06-10",
      "2026-06-20",
      "2026-06-30",
    ]);
    expect(isFinConfig(out)).toBe(true);
  });
  it("preserves the other series and the snapshot", () => {
    const out = upsertEntry(base, {
      date: "2026-07-05",
      cash: 5,
      hisa: 5,
      rate: null,
    });
    expect(out.invested).toEqual(base.invested);
    expect(out.portfolio).toBe(base.portfolio);
    const out2 = upsertInvested(base, {
      date: "2026-07-05",
      investedCents: 999,
    });
    expect(out2.entries).toEqual(base.entries);
    expect(out2.portfolio).toBe(base.portfolio);
  });
  it("replaces a same-day entry without growing, in either series", () => {
    const out = upsertEntry(base, {
      date: "2026-06-30",
      cash: 9,
      hisa: 9,
      rate: null,
    });
    expect(out.entries).toHaveLength(2);
    expect(out.entries[1].cash).toBe(9);
    const out2 = upsertInvested(base, {
      date: "2026-06-15",
      investedCents: 777,
    });
    expect(out2.invested).toHaveLength(1);
    expect(out2.invested[0].investedCents).toBe(777);
  });
  it("leaves the input untouched", () => {
    const before = JSON.stringify(base);
    upsertEntry(base, { date: "2026-06-20", cash: 2, hisa: 2, rate: null });
    upsertInvested(base, { date: "2026-06-20", investedCents: 5 });
    expect(JSON.stringify(base)).toBe(before);
  });
});

describe("upsertIncome", () => {
  const base = cfg2({
    income: [
      { date: "2026-08-05", amountCents: 119300 },
      { date: "2026-08-19", amountCents: 121000 },
    ],
  });

  it("seeds the series on an envelope that has never logged income", () => {
    const out = upsertIncome(cfg2(), { date: "2026-08-05", amountCents: 1 });
    expect(out.income).toEqual([{ date: "2026-08-05", amountCents: 1 }]);
    expect(isFinConfig(out)).toBe(true);
  });

  it("inserts a middle entry keeping ascending order", () => {
    const out = upsertIncome(base, { date: "2026-08-12", amountCents: 120000 });
    expect(out.income?.map((e) => e.date)).toEqual([
      "2026-08-05",
      "2026-08-12",
      "2026-08-19",
    ]);
    expect(isFinConfig(out)).toBe(true);
  });

  it("replaces a same-day entry without growing", () => {
    const out = upsertIncome(base, { date: "2026-08-19", amountCents: 99 });
    expect(out.income).toHaveLength(2);
    expect(out.income?.[1].amountCents).toBe(99);
  });

  it("leaves the input and the other series untouched", () => {
    const before = JSON.stringify(base);
    const out = upsertIncome(base, { date: "2026-08-12", amountCents: 5 });
    expect(JSON.stringify(base)).toBe(before);
    expect(out.entries).toEqual(base.entries);
    expect(out.invested).toEqual(base.invested);
  });
});

describe("removeIncome", () => {
  const base = cfg2({
    income: [
      { date: "2026-08-05", amountCents: 100000 },
      { date: "2026-08-09", amountCents: 100 },
    ],
  });

  it("drops the row on that date and keeps the rest in order", () => {
    const out = removeIncome(base, "2026-08-09");
    expect(out.income).toEqual([{ date: "2026-08-05", amountCents: 100000 }]);
    expect(isFinConfig(out)).toBe(true);
  });

  it("is a no-op on a date with no row, and never mutates the input", () => {
    const before = JSON.stringify(base);
    expect(removeIncome(base, "2026-08-06").income).toEqual(base.income);
    expect(JSON.stringify(base)).toBe(before);
  });
});

describe("recoveredThisWeek / absorbedThisWeek", () => {
  const cfg = cfg2({
    income: [
      { date: "2026-07-29", amountCents: 100000 },
      { date: "2026-08-05", amountCents: 119300 },
    ],
    invested: [
      { date: "2026-07-29", investedCents: 400000 },
      { date: "2026-08-05", investedCents: 460000 },
    ],
  });

  it("reads the newest pay-in inside the trailing week", () => {
    expect(recoveredThisWeek(cfg, "2026-08-05")).toBe(119300);
    // Seven days back, today included — the 7/29 row is the last day that counts.
    expect(recoveredThisWeek(cfg, "2026-08-04")).toBe(100000);
    expect(recoveredThisWeek(cfg, "2026-08-05")).not.toBe(100000);
  });

  it("returns null rather than zero when the week logged nothing", () => {
    // "nothing logged" and "nothing earned" are different facts; only one of
    // them is knowable here, so the reading declines to guess.
    expect(recoveredThisWeek(cfg, "2026-08-20")).toBeNull();
    expect(recoveredThisWeek(cfg2(), "2026-08-05")).toBeNull();
  });

  it("ignores a pay-in dated ahead of today", () => {
    expect(recoveredThisWeek(cfg, "2026-08-01")).toBe(100000);
  });

  it("reads the newest invested step inside the week as a delta", () => {
    expect(absorbedThisWeek(cfg, "2026-08-05")).toBe(60000);
    expect(absorbedThisWeek(cfg, "2026-08-04")).toBe(400000); // first step ever
  });

  it("returns null for a week with no import at all", () => {
    expect(absorbedThisWeek(cfg, "2026-08-20")).toBeNull();
    expect(absorbedThisWeek(cfg2(), "2026-08-05")).toBeNull();
  });
});

describe("weeklyFlow", () => {
  // Three weekly anchors back from 2026-08-19: 08-19, 08-12, 08-05.
  const TODAY = "2026-08-19";

  it("walks the trailing weeks oldest → newest", () => {
    const cfg = cfg2({
      income: [
        { date: "2026-08-05", amountCents: 100000 },
        { date: "2026-08-12", amountCents: 110000 },
        { date: "2026-08-19", amountCents: 120000 },
      ],
      invested: [
        { date: "2026-08-05", investedCents: 400000 },
        { date: "2026-08-12", investedCents: 480000 },
        { date: "2026-08-19", investedCents: 570000 },
      ],
    });
    expect(weeklyFlow(cfg, TODAY, 3)).toEqual({
      recovered: [100000, 110000, 120000],
      // 400000/100000 (the first step is wholly absorbed), 80000/110000,
      // 90000/120000 — rounded to whole percent.
      rate: [400, 73, 75],
    });
  });

  it("has nothing to draw from an empty ledger", () => {
    expect(weeklyFlow(cfg2(), TODAY)).toEqual({ recovered: [], rate: [] });
  });

  it("skips a week outright rather than padding it with a zero", () => {
    const cfg = cfg2({
      income: [
        { date: "2026-08-05", amountCents: 100000 },
        { date: "2026-08-19", amountCents: 120000 },
      ],
      invested: [
        { date: "2026-08-05", investedCents: 400000 },
        { date: "2026-08-19", investedCents: 570000 },
      ],
    });
    // The middle week logged nothing at all — two points, not three with a hole.
    expect(weeklyFlow(cfg, TODAY, 3).recovered).toEqual([100000, 120000]);
  });

  it("gives a week with pay but no import a recovered point and no rate", () => {
    const cfg = cfg2({
      income: [
        { date: "2026-08-12", amountCents: 110000 },
        { date: "2026-08-19", amountCents: 120000 },
      ],
      invested: [{ date: "2026-08-19", investedCents: 90000 }],
    });
    expect(weeklyFlow(cfg, TODAY, 3)).toEqual({
      recovered: [110000, 120000],
      rate: [75],
    });
  });

  it("reads the same figures the ledger prints for each anchor", () => {
    // The strip and the stat above it are one function — a week's point must
    // equal what `recoveredThisWeek` says at that anchor, or they could disagree.
    const cfg = cfg2({
      income: [
        { date: "2026-08-12", amountCents: 110000 },
        { date: "2026-08-19", amountCents: 120000 },
      ],
    });
    expect(weeklyFlow(cfg, TODAY, 2).recovered).toEqual([
      recoveredThisWeek(cfg, "2026-08-12"),
      recoveredThisWeek(cfg, TODAY),
    ]);
  });

  it("declines to divide by a week that recovered nothing", () => {
    const cfg = cfg2({
      income: [{ date: "2026-08-19", amountCents: 0 }],
      invested: [{ date: "2026-08-19", investedCents: 90000 }],
    });
    expect(weeklyFlow(cfg, TODAY, 1)).toEqual({ recovered: [0], rate: [] });
  });
});

describe("payEvents / usual pay", () => {
  const usual = { amountCents: 120000, everyDays: 7, since: "2026-11-05" };

  it("assumes the usual pay on every payday from `since`", () => {
    const cfg = cfg2({ usualPay: usual });
    expect(payEvents(cfg, "2026-11-01", "2026-11-26")).toEqual([
      { date: "2026-11-05", amountCents: 120000, assumed: true },
      { date: "2026-11-12", amountCents: 120000, assumed: true },
      { date: "2026-11-19", amountCents: 120000, assumed: true },
      { date: "2026-11-26", amountCents: 120000, assumed: true },
    ]);
    // `(from, to]` — a payday on `from` belongs to the span before.
    expect(payEvents(cfg, "2026-11-12", "2026-11-19")).toHaveLength(1);
    expect(payEvents(cfg, "2026-10-01", "2026-11-04")).toEqual([]);
  });

  it("lets a logged row replace its cycle's assumption, a day early or late", () => {
    const cfg = cfg2({
      usualPay: usual,
      income: [
        { date: "2026-11-11", amountCents: 90000 }, // a day early
        { date: "2026-11-20", amountCents: 130000 }, // a day late
      ],
    });
    expect(payEvents(cfg, "2026-11-01", "2026-11-26")).toEqual([
      { date: "2026-11-05", amountCents: 120000, assumed: true },
      { date: "2026-11-11", amountCents: 90000, assumed: false },
      { date: "2026-11-20", amountCents: 130000, assumed: false },
      { date: "2026-11-26", amountCents: 120000, assumed: true },
    ]);
  });

  it("counts only logged rows without a usual pay, as before", () => {
    const cfg = cfg2({ income: [{ date: "2026-11-19", amountCents: 1 }] });
    expect(payEvents(cfg, "2026-11-01", "2026-11-26")).toEqual([
      { date: "2026-11-19", amountCents: 1, assumed: false },
    ]);
  });

  it("feeds the trailing week's pay, so a forgotten log still reads", () => {
    const cfg = cfg2({ usualPay: usual });
    expect(recoveredThisWeek(cfg, "2026-11-26")).toBe(120000);
    expect(payThisWeek(cfg, "2026-11-25")).toEqual({
      date: "2026-11-19",
      amountCents: 120000,
      assumed: true,
    });
    expect(recoveredThisWeek(cfg, "2026-11-04")).toBeNull();
  });

  it("validates and sets/clears the usual pay on the envelope", () => {
    expect(isFinConfig(cfg2({ usualPay: usual }))).toBe(true);
    expect(
      isFinConfig({ ...cfg2(), usualPay: { ...usual, amountCents: 0 } }),
    ).toBe(false);
    expect(
      isFinConfig({ ...cfg2(), usualPay: { ...usual, everyDays: 32 } }),
    ).toBe(false);
    expect(
      isFinConfig({ ...cfg2(), usualPay: { ...usual, since: "2026-02-30" } }),
    ).toBe(false);
    const set = setUsualPay(cfg2(), usual);
    expect(set.usualPay).toEqual(usual);
    expect("usualPay" in setUsualPay(set, null)).toBe(false);
  });
});

describe("burnWeekly (endpoint spend)", () => {
  const entry = (date: string, cash: number, hisa: number) => ({
    date,
    cash,
    hisa,
    rate: null,
  });
  // Paid 1,200 a week, buys 300 of shares a week, spends 800 a week. The market
  // value wanders on its own — it must never show up as spending.
  const TODAY = "2026-11-26";
  const usualPay = { amountCents: 120000, everyDays: 7, since: "2026-10-29" };
  const invested = [
    { date: "2026-10-29", investedCents: 3000000, costCents: 2900000 },
    { date: "2026-11-05", investedCents: 3080000, costCents: 2930000 },
    { date: "2026-11-12", investedCents: 2990000, costCents: 2960000 },
    { date: "2026-11-19", investedCents: 3100000, costCents: 2990000 },
    { date: "2026-11-26", investedCents: 3050000, costCents: 3020000 },
  ];
  const entries = [
    entry("2026-10-29", 1000, 20000),
    entry("2026-11-05", 1100, 20000),
    entry("2026-11-12", 1200, 20000),
    entry("2026-11-19", 1300, 20000),
    entry("2026-11-26", 1400, 20000),
  ];
  const cfg = cfg2({ usualPay, invested, entries });

  it("reads four weeks between two re-reads, market moves left out", () => {
    // 4 × 1,200 pay − 1,200 cost rise − 400 balance rise = 3,200 → 800 /wk.
    expect(burnWeekly(cfg, TODAY)).toEqual({
      cents: 80000,
      weeks: 4,
      totalCents: 320000,
      from: "2026-10-29",
      to: TODAY,
    });
  });

  it("cancels a balance typed before the buy filled", () => {
    // 11-19's HISA was typed with the week's 300 still in it (the buy then
    // filled and the import counted it too) — one week double-counts, the span
    // doesn't, because only its ends are read.
    const stale = cfg2({
      ...cfg,
      entries: entries.map((e) =>
        e.date === "2026-11-19" ? { ...e, hisa: 20300 } : e,
      ),
    });
    expect(burnWeekly(stale, TODAY)?.totalCents).toBe(320000);
  });

  it("counts a one-off spend once, spread over the span", () => {
    const gift = cfg2({
      ...cfg,
      entries: entries.map((e) => (e.date === TODAY ? { ...e, cash: 400 } : e)),
    });
    expect(burnWeekly(gift, TODAY)).toMatchObject({
      totalCents: 420000,
      cents: 105000,
    });
  });

  it("falls back to a shorter span while the history is young", () => {
    const young = cfg2({ ...cfg, entries: entries.slice(-2) });
    expect(burnWeekly(young, TODAY)).toMatchObject({
      weeks: 1,
      totalCents: 80000,
      from: "2026-11-19",
    });
    expect(
      burnWeekly(cfg2({ ...cfg, entries: entries.slice(-1) }), TODAY),
    ).toBeNull();
    expect(burnWeekly(cfg2(), TODAY)).toBeNull();
  });

  it("starts after the last row without a cost basis", () => {
    const legacy = cfg2({
      ...cfg,
      invested: invested.map((e) =>
        e.date <= "2026-11-12"
          ? { date: e.date, investedCents: e.investedCents }
          : e,
      ),
    });
    expect(burnWeekly(legacy, TODAY)).toMatchObject({
      from: "2026-11-19",
      weeks: 1,
    });
  });

  it("counts only logged pay without a usual pay", () => {
    const logged = cfg2({
      invested,
      entries,
      income: [{ date: "2026-11-26", amountCents: 120000 }],
    });
    // One logged pay over four weeks — the other three read as spent from savings.
    expect(burnWeekly(logged, TODAY)?.totalCents).toBe(120000 - 120000 - 40000);
  });
});

describe("absorbedThisWeek (cost basis)", () => {
  it("reads the cost step, not the market step, when both carry one", () => {
    const cfg = cfg2({
      invested: [
        { date: "2026-11-19", investedCents: 3100000, costCents: 2990000 },
        { date: "2026-11-26", investedCents: 3050000, costCents: 3020000 },
      ],
    });
    expect(absorbedThisWeek(cfg, "2026-11-26")).toBe(30000);
  });

  it("falls back to the market step for rows without one", () => {
    const cfg = cfg2({
      invested: [
        { date: "2026-11-19", investedCents: 3100000 },
        { date: "2026-11-26", investedCents: 3050000, costCents: 3020000 },
      ],
    });
    expect(absorbedThisWeek(cfg, "2026-11-26")).toBe(-50000);
  });
});

describe("quarterStart / spentThisQuarter", () => {
  const entry = (date: string, cash: number, hisa: number) => ({
    date,
    cash,
    hisa,
    rate: null,
  });

  it("reads the calendar quarter's first day", () => {
    expect(quarterStart("2026-01-01")).toBe("2026-01-01");
    expect(quarterStart("2026-03-31")).toBe("2026-01-01");
    expect(quarterStart("2026-05-14")).toBe("2026-04-01");
    expect(quarterStart("2026-09-25")).toBe("2026-07-01");
    expect(quarterStart("2026-10-01")).toBe("2026-10-01");
    expect(quarterStart("2026-12-31")).toBe("2026-10-01");
  });

  const TODAY = "2026-10-22";
  const cfg = cfg2({
    usualPay: { amountCents: 120000, everyDays: 7, since: "2026-09-24" },
    invested: [],
    entries: [
      entry("2026-09-24", 5000, 20000),
      entry("2026-10-01", 5000, 20000),
      entry("2026-10-08", 5200, 20000),
      entry("2026-10-15", 5100, 20000),
      entry("2026-10-22", 5400, 20000),
    ],
  });

  it("reads from the re-read in force at the quarter line to the newest", () => {
    // 10-01 → 10-22: three paydays (10-08, 10-15, 10-22) − a 400 rise.
    expect(spentThisQuarter(cfg, TODAY)).toEqual({ cents: 320000, weeks: 3 });
  });

  it("starts inside the quarter when the line's re-read is unknowable", () => {
    const legacy = cfg2({
      ...cfg,
      invested: [
        { date: "2026-09-24", investedCents: 1 },
        { date: "2026-10-08", investedCents: 1, costCents: 1 },
      ],
    });
    // 10-08 → 10-22: two paydays − a 200 rise.
    expect(spentThisQuarter(legacy, TODAY)).toEqual({
      cents: 220000,
      weeks: 2,
    });
  });

  it("is null before the quarter holds a re-read", () => {
    expect(spentThisQuarter(cfg, "2026-09-30")).toBeNull();
    expect(spentThisQuarter(cfg2(), TODAY)).toBeNull();
  });
});

describe("income + burn (envelope fields)", () => {
  const base = cfg2();

  it("accepts absent, well-formed and rejects malformed", () => {
    expect(isFinConfig(base)).toBe(true);
    expect(
      isFinConfig({
        ...base,
        income: [{ date: "2026-08-05", amountCents: 1 }],
      }),
    ).toBe(true);
    // The retired typed burn still validates — old envelopes carry it.
    expect(isFinConfig({ ...base, burnWeeklyCents: 90000 })).toBe(true);
    // dollars-as-string, a descending series, a non-integer and a zero burn are
    // each a figure the page would have done arithmetic on.
    expect(
      isFinConfig({
        ...base,
        income: [{ date: "2026-08-05", amountCents: "1" }],
      }),
    ).toBe(false);
    expect(
      isFinConfig({
        ...base,
        income: [
          { date: "2026-08-19", amountCents: 2 },
          { date: "2026-08-05", amountCents: 1 },
        ],
      }),
    ).toBe(false);
    expect(isFinConfig({ ...base, burnWeeklyCents: 1.5 })).toBe(false);
    expect(isFinConfig({ ...base, burnWeeklyCents: 0 })).toBe(false);
  });

  it("passes both through normalize verbatim", () => {
    const full = {
      ...base,
      income: [{ date: "2026-08-05", amountCents: 119300 }],
      burnWeeklyCents: 90000,
    };
    expect(normalizeFinConfig(full)).toEqual(full);
  });

  it("normalizes a v1 envelope with neither field", () => {
    const v1 = { v: 1, entries: [] };
    expect(normalizeFinConfig(v1)).toEqual(cfg2());
  });
});

describe("importPortfolioCsv", () => {
  const CSV = [
    "Code,Last,Units Held,Net Avg Price AUD,Cost AUD,Market Value AUD,Day Gain AUD,P&L AUD,P&L %",
    "NDQ,50.10,40,45.00,1800.00,2004.00,12.40,204.00,11.3",
    'TOTALS,,,,"1,800.00","2,004.00",12.40,204.00,11.3',
  ].join("\n");
  const OPTS = { today: "2026-07-12", asOf: "12 Jul, 14:30" };

  it("parses the CSV into the snapshot and upserts today's invested cents", () => {
    const out = importPortfolioCsv(cfg2(), CSV, OPTS);
    expect(out).not.toBeNull();
    expect(out?.portfolio?.asOf).toBe("12 Jul, 14:30");
    expect(out?.portfolio?.holdings[0].code).toBe("NDQ");
    expect(out?.invested).toEqual([
      { date: "2026-07-12", investedCents: 200400, costCents: 180000 },
    ]);
    expect(isFinConfig(out)).toBe(true);
  });
  it("replaces a same-day invested entry and keeps cash untouched", () => {
    const base = cfg2({
      entries: [{ date: "2026-07-01", cash: 50, hisa: 0, rate: null }],
      invested: [{ date: "2026-07-12", investedCents: 1 }],
    });
    const out = importPortfolioCsv(base, CSV, OPTS);
    expect(out?.invested).toEqual([
      { date: "2026-07-12", investedCents: 200400, costCents: 180000 },
    ]);
    expect(out?.entries).toEqual(base.entries);
  });
  it("backfills the previous row's cost basis from the snapshot it wrote", () => {
    const base = cfg2({
      invested: [{ date: "2026-07-05", investedCents: 200400 }],
      portfolio: SNAPSHOT, // value 2004, cost 1800 — the 07-05 import's
    });
    expect(importPortfolioCsv(base, CSV, OPTS)?.invested[0]).toEqual({
      date: "2026-07-05",
      investedCents: 200400,
      costCents: 180000,
    });
    // A snapshot that doesn't match the row's value is not that row's.
    const other = cfg2({
      ...base,
      invested: [{ date: "2026-07-05", investedCents: 1 }],
    });
    expect(importPortfolioCsv(other, CSV, OPTS)?.invested[0]).toEqual({
      date: "2026-07-05",
      investedCents: 1,
    });
  });
  it("is null on an unrecognizable CSV — nothing to seal", () => {
    expect(importPortfolioCsv(cfg2(), "not,a,csv", OPTS)).toBeNull();
    expect(importPortfolioCsv(cfg2(), "", OPTS)).toBeNull();
  });
});

describe("latestEntry / cashAt / investedAt", () => {
  const cfg = cfg2({
    entries: [
      { date: "2026-06-10", cash: 100, hisa: 10, rate: 4 },
      { date: "2026-06-20", cash: 200, hisa: 20, rate: 4.5 },
    ],
    invested: [
      { date: "2026-06-12", investedCents: 100000 },
      { date: "2026-06-22", investedCents: 150000 },
    ],
  });
  const empty = cfg2();

  it("latestEntry is null on empty, else the last (newest) entry", () => {
    expect(latestEntry(empty)).toBeNull();
    expect(latestEntry(cfg)?.date).toBe("2026-06-20");
  });
  it("cashAt is null on empty and before the first entry", () => {
    expect(cashAt(empty, "2026-06-20")).toBeNull();
    expect(cashAt(cfg, "2026-06-01")).toBeNull();
  });
  it("cashAt matches an exact date", () => {
    expect(cashAt(cfg, "2026-06-20")).toEqual({
      cash: 200,
      hisa: 20,
      rate: 4.5,
    });
  });
  it("cashAt between dates picks the earlier entry", () => {
    expect(cashAt(cfg, "2026-06-15")).toEqual({
      cash: 100,
      hisa: 10,
      rate: 4,
    });
  });
  it("investedAt steps: 0 before the first entry, latest ≤ date after", () => {
    expect(investedAt(cfg, "2026-06-11")).toBe(0);
    expect(investedAt(cfg, "2026-06-12")).toBe(100000);
    expect(investedAt(cfg, "2026-06-21")).toBe(100000);
    expect(investedAt(cfg, "2026-06-22")).toBe(150000);
    expect(investedAt(cfg, "2026-07-01")).toBe(150000);
    expect(investedAt(empty, "2026-07-01")).toBe(0);
  });
});

describe("upsertIndexDay", () => {
  const base: SnapIndex = {
    v: 1,
    days: [
      { date: "2026-06-10", readingChapters: 1 },
      { date: "2026-06-30", readingChapters: 3 },
    ],
  };
  it("replaces a same-day entry", () => {
    const out = upsertIndexDay(base, {
      date: "2026-06-30",
      readingChapters: 9,
    });
    expect(out.days).toHaveLength(2);
    expect(out.days[1].readingChapters).toBe(9);
  });
  it("inserts keeping ascending order", () => {
    const out = upsertIndexDay(base, {
      date: "2026-06-20",
      readingChapters: 2,
    });
    expect(out.days.map((d) => d.date)).toEqual([
      "2026-06-10",
      "2026-06-20",
      "2026-06-30",
    ]);
  });
  it("trims to the last SNAP_INDEX_MAX_DAYS when it overflows", () => {
    const days = Array.from({ length: SNAP_INDEX_MAX_DAYS }, (_, i) => ({
      date: dayFromEpoch(i),
      readingChapters: i,
    }));
    const out = upsertIndexDay(
      { v: 1, days },
      { date: dayFromEpoch(SNAP_INDEX_MAX_DAYS), readingChapters: 999 },
    );
    expect(out.days).toHaveLength(SNAP_INDEX_MAX_DAYS);
    expect(out.days[0].date).toBe(dayFromEpoch(1)); // oldest dropped
    expect(out.days.at(-1)?.readingChapters).toBe(999);
  });
});

describe("indexBaseline", () => {
  const days: SnapIndexDay[] = [
    { date: "2026-06-10", readingChapters: 1 },
    { date: "2026-06-17", readingChapters: 4 },
    { date: "2026-06-24", readingChapters: 8 },
  ];
  it("picks the newest day on or before the cutoff (inclusive)", () => {
    expect(indexBaseline(days, "2026-06-20")?.date).toBe("2026-06-17");
    expect(indexBaseline(days, "2026-06-17")?.date).toBe("2026-06-17");
  });
  it("is null when nothing is old enough", () => {
    expect(indexBaseline(days, "2026-06-01")).toBeNull();
  });
});

describe("buildStepSeries", () => {
  const cfg = cfg2({
    entries: [{ date: "2026-06-20", cash: 3317, hisa: 1000, rate: 4.5 }],
    invested: [
      { date: "2026-06-18", investedCents: 400000 },
      { date: "2026-06-25", investedCents: 500000 },
    ],
  });

  it("samples one point per day across the window, stepping both series", () => {
    const series = buildStepSeries(cfg, 10, "2026-06-26");
    expect(series[0].date).toBe("2026-06-18");
    expect(series.at(-1)?.date).toBe("2026-06-26");
    expect(series).toHaveLength(9); // 06-18 … 06-26 inclusive
    // 06-18/06-19: invested only (no cash entry yet).
    expect(series[0].totalCents).toBe(400000);
    expect(series[1].totalCents).toBe(400000);
    // 06-20 onward: + round(3317*100) + round(1000*100).
    expect(series[2].totalCents).toBe(400000 + 331700 + 100000);
    // 06-25 onward: the new invested figure steps in.
    expect(series[7].totalCents).toBe(500000 + 331700 + 100000);
    expect(series[8].totalCents).toBe(500000 + 331700 + 100000);
  });
  it("clips to the window when data reaches back further", () => {
    const series = buildStepSeries(cfg, 3, "2026-06-26");
    expect(series.map((p) => p.date)).toEqual([
      "2026-06-24",
      "2026-06-25",
      "2026-06-26",
    ]);
  });
  it("starts at the first data point, never padding zeros before it", () => {
    const series = buildStepSeries(cfg, 30, "2026-06-26");
    expect(series[0].date).toBe("2026-06-18");
  });
  it("is empty for an empty config or a non-positive window", () => {
    expect(buildStepSeries(cfg2(), 30, "2026-06-26")).toEqual([]);
    expect(buildStepSeries(cfg, 0, "2026-06-26")).toEqual([]);
  });
  it("uses cash-only data when no invested entries exist (invested = 0)", () => {
    const cashOnly = cfg2({
      entries: [{ date: "2026-06-24", cash: 10.1, hisa: 0, rate: null }],
    });
    const series = buildStepSeries(cashOnly, 5, "2026-06-26");
    expect(series.map((p) => p.date)).toEqual([
      "2026-06-24",
      "2026-06-25",
      "2026-06-26",
    ]);
    expect(series[0].totalCents).toBe(1010); // round(10.1 * 100), no float leak
  });
});

describe("isFinConfig seq (58b)", () => {
  const base = { v: 2, entries: [], invested: [], portfolio: null };
  it("accepts absent or non-negative integer seq, rejects junk", () => {
    expect(isFinConfig(base)).toBe(true);
    expect(isFinConfig({ ...base, seq: 9 })).toBe(true);
    expect(isFinConfig({ ...base, seq: -9 })).toBe(false);
    expect(isFinConfig({ ...base, seq: "9" })).toBe(false);
    // Verbatim passthrough: normalize returns the object with seq intact.
    expect(normalizeFinConfig({ ...base, seq: 9 })).toEqual({
      ...base,
      seq: 9,
    });
  });
});

describe("buildFullSeries", () => {
  const cfg = cfg2({
    entries: [{ date: "2026-06-20", cash: 3317, hisa: 1000, rate: 4.5 }],
    invested: [
      { date: "2026-06-18", investedCents: 400000 },
      { date: "2026-06-25", investedCents: 500000 },
    ],
  });

  it("spans from the very first entry to today, whatever the gap", () => {
    const series = buildFullSeries(cfg, "2026-07-24");
    expect(series[0].date).toBe("2026-06-18"); // the oldest dated entry
    expect(series.at(-1)?.date).toBe("2026-07-24");
    expect(series).toHaveLength(37); // 06-18 … 07-24 inclusive
    expect(series.at(-1)?.totalCents).toBe(500000 + 331700 + 100000);
  });

  it("is empty on a fresh config, and safe when today predates the data", () => {
    expect(buildFullSeries(cfg2({}), "2026-07-24")).toEqual([]);
    expect(buildFullSeries(cfg, "2026-06-01")).toEqual([]);
  });
});

describe("monthToDateBaseline", () => {
  const series: NetWorthPoint[] = [
    { date: "2026-06-12", totalCents: 100 },
    { date: "2026-06-30", totalCents: 200 },
    { date: "2026-07-01", totalCents: 250 },
    { date: "2026-07-15", totalCents: 300 },
  ];

  it("picks where the ledger stood as last month ended", () => {
    expect(monthToDateBaseline(series, "2026-07-24")?.date).toBe("2026-06-30");
    // The 1st itself is IN the month — it must not become its own baseline.
    expect(monthToDateBaseline(series, "2026-07-01")?.date).toBe("2026-06-30");
  });

  it("null during the first month of data — no fake Δ", () => {
    expect(monthToDateBaseline(series, "2026-06-20")).toBeNull();
    expect(monthToDateBaseline([], "2026-07-24")).toBeNull();
  });
});

describe("pickBaseline", () => {
  const series: NetWorthPoint[] = [
    { date: "2026-06-12", totalCents: 100 },
    { date: "2026-06-19", totalCents: 200 },
    { date: "2026-06-26", totalCents: 300 },
  ];
  it("picks the newest point exactly `days` old or older", () => {
    // cutoff = 2026-06-26 − 7 = 2026-06-19; the exact-boundary point counts.
    expect(pickBaseline(series, 7, "2026-06-26")?.date).toBe("2026-06-19");
    // cutoff = 2026-06-26 − 10 = 2026-06-16 → newest ≤ is 2026-06-12.
    expect(pickBaseline(series, 10, "2026-06-26")?.date).toBe("2026-06-12");
  });
  it("is null when nothing is old enough or the series is empty", () => {
    expect(pickBaseline(series, 30, "2026-06-26")).toBeNull();
    expect(pickBaseline([], 7, "2026-06-26")).toBeNull();
  });
});

describe("lastInvestedDay", () => {
  it("is the tail of the ascending invested series, or null when empty", () => {
    const base = { v: 2 as const, entries: [], portfolio: null };
    expect(lastInvestedDay({ ...base, invested: [] })).toBeNull();
    expect(
      lastInvestedDay({
        ...base,
        invested: [
          { date: "2026-08-26", investedCents: 1 },
          { date: "2026-09-02", investedCents: 2 },
        ],
      }),
    ).toBe("2026-09-02");
  });
});

describe("sydneyToday / sydneyDaysAgo", () => {
  it("formats as YYYY-MM-DD", () => {
    expect(sydneyToday()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(sydneyDaysAgo(3)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it("shifts a UTC instant onto the right Sydney day (DST-aware)", () => {
    // Winter — AEST (UTC+10): 20:00Z is 06:00 the next day in Sydney.
    expect(sydneyToday(new Date("2026-07-09T20:00:00Z"))).toBe("2026-07-10");
    // Summer — AEDT (UTC+11): 13:30Z is 00:30 the next day in Sydney.
    expect(sydneyToday(new Date("2026-01-15T13:30:00Z"))).toBe("2026-01-16");
  });
  it("treats daysAgo(0) as today and daysAgo(7) as 7 calendar days back", () => {
    const now = new Date(); // one instant, so no midnight race between calls
    const today = sydneyToday(now);
    expect(sydneyDaysAgo(0, now)).toBe(today);
    const [y, m, d] = today.split("-").map(Number);
    const back = new Date(Date.UTC(y, m - 1, d - 7)).toISOString().slice(0, 10);
    expect(sydneyDaysAgo(7, now)).toBe(back);
  });
  it("crosses a month boundary correctly", () => {
    expect(sydneyDaysAgo(7, new Date("2026-07-03T02:00:00Z"))).toBe(
      "2026-06-26",
    );
  });
});

describe("recurring debits", () => {
  // The premium: fortnightly, Fridays, last seen Fri 2026-09-11.
  const premium: DebitEntry = {
    name: "private health insurance",
    amountCents: 6420,
    everyDays: 14,
    last: "2026-09-11",
  };
  const phone: DebitEntry = {
    name: "Phone",
    amountCents: 3000,
    everyDays: 30,
    last: "2026-09-01",
  };

  it("validates: absent is fine, a well-formed list passes", () => {
    expect(isFinConfig(cfg2())).toBe(true);
    expect(isFinConfig(cfg2({ debits: [] }))).toBe(true);
    expect(isFinConfig(cfg2({ debits: [phone, premium] }))).toBe(true);
  });

  it("rejects malformed rows, bad order, duplicates and oversize lists", () => {
    const bad = (debits: unknown) =>
      isFinConfig({ ...cfg2(), debits } as unknown);
    expect(bad("x")).toBe(false);
    expect(bad([{ ...premium, name: "" }])).toBe(false);
    expect(bad([{ ...premium, name: " padded" }])).toBe(false);
    expect(bad([{ ...premium, name: "x".repeat(61) }])).toBe(false);
    expect(bad([{ ...premium, name: "x".repeat(60) }])).toBe(true);
    expect(bad([{ ...premium, amountCents: -1 }])).toBe(false);
    expect(bad([{ ...premium, amountCents: 1.5 }])).toBe(false);
    expect(bad([{ ...premium, everyDays: 0 }])).toBe(false);
    expect(bad([{ ...premium, everyDays: 367 }])).toBe(false);
    expect(bad([{ ...premium, everyDays: 366 }])).toBe(true);
    expect(bad([{ ...premium, last: "2026-02-30" }])).toBe(false);
    expect(bad([{ ...premium, last: "11/09/2026" }])).toBe(false);
    expect(bad([premium, phone])).toBe(false); // out of name order
    expect(bad([phone, { ...phone, name: "phone" }])).toBe(false); // dup
    const many = Array.from({ length: 51 }, (_, i) => ({
      ...premium,
      name: `d${String(i).padStart(2, "0")}`,
    }));
    expect(bad(many)).toBe(false);
    expect(bad(many.slice(0, 50))).toBe(true);
  });

  it("upserts by name case-insensitively, trims, keeps name order", () => {
    let c = upsertDebit(cfg2(), premium);
    c = upsertDebit(c, { ...phone, name: "  Phone " });
    expect(c.debits?.map((d) => d.name)).toEqual([
      "Phone",
      "private health insurance",
    ]);
    c = upsertDebit(c, { ...premium, name: "Private Health Insurance" });
    expect(c.debits).toHaveLength(2);
    expect(c.debits?.[1].name).toBe("Private Health Insurance");
    expect(isFinConfig(c)).toBe(true);
    const before = cfg2({ debits: [premium] });
    upsertDebit(before, phone);
    expect(before.debits).toEqual([premium]); // never mutates
  });

  it("removes by name case-insensitively", () => {
    const c = removeDebit(cfg2({ debits: [phone, premium] }), "PHONE");
    expect(c.debits).toEqual([premium]);
    expect(removeDebit(cfg2(), "x").debits).toEqual([]);
  });

  it("dates the latest due day on the grid, and the next one after today", () => {
    expect(debitDueDay(premium, "2026-09-11")).toBe("2026-09-11");
    expect(debitDueDay(premium, "2026-09-24")).toBe("2026-09-11");
    expect(debitDueDay(premium, "2026-09-25")).toBe("2026-09-25");
    expect(debitDueDay(premium, "2026-10-12")).toBe("2026-10-09");
    expect(debitNextDay(premium, "2026-09-11")).toBe("2026-09-25");
    expect(debitNextDay(premium, "2026-09-25")).toBe("2026-10-09");
    // Before the anchor: the anchor is both the due and the next day.
    expect(debitDueDay(premium, "2026-09-01")).toBe("2026-09-11");
    expect(debitNextDay(premium, "2026-09-01")).toBe("2026-09-11");
    // Across a year and a DST edge (Sydney springs forward 2026-10-04).
    expect(debitDueDay(premium, "2026-12-31")).toBe("2026-12-18");
    expect(debitDueDay(premium, "2027-01-01")).toBe("2027-01-01");
  });

  it("keys each debit's due day by its log name", () => {
    expect(debitLogKey("  Private Health Insurance ")).toBe(
      "debit:private health insurance",
    );
    expect(debitDays(cfg2({ debits: [phone, premium] }), "2026-09-25")).toEqual(
      {
        "debit:phone": "2026-09-01",
        "debit:private health insurance": "2026-09-25",
      },
    );
    expect(debitDays(cfg2(), "2026-09-25")).toEqual({});
  });

  it("sums the week's committed cents, rounding per row", () => {
    expect(committedWeeklyCents(cfg2())).toBe(0);
    // 6420 × 7 / 14 = 3210; 3000 × 7 / 30 = 700
    expect(committedWeeklyCents(cfg2({ debits: [phone, premium] }))).toBe(3910);
  });
});

describe("debts", () => {
  const held: DebtEntry = {
    name: "loan a",
    balances: [{ date: "2026-08-20", balanceCents: 2000000 }],
  };
  const planned: DebtEntry = {
    name: "loan b",
    balances: [{ date: "2026-12-01", balanceCents: 120000 }],
    plan: { amountCents: 30000, everyDays: 14, next: "2026-12-15" },
  };

  it("reads 0 before the first balance, then the typed balance", () => {
    expect(debtBalanceAt(held, "2026-08-19")).toBe(0);
    expect(debtBalanceAt(held, "2026-08-20")).toBe(2000000);
    expect(debtBalanceAt(held, "2027-01-01")).toBe(2000000);
  });

  it("steps a planned debt down on each payment day, never below zero", () => {
    expect(debtBalanceAt(planned, "2026-12-14")).toBe(120000);
    expect(debtBalanceAt(planned, "2026-12-15")).toBe(90000);
    expect(debtBalanceAt(planned, "2026-12-28")).toBe(90000);
    expect(debtBalanceAt(planned, "2026-12-29")).toBe(60000);
    expect(debtBalanceAt(planned, "2027-02-23")).toBe(0); // 5 payments > 4 owed
  });

  it("counts only payments after a re-typed balance", () => {
    const retyped: DebtEntry = {
      ...planned,
      balances: [
        ...planned.balances,
        { date: "2026-12-20", balanceCents: 95000 },
      ],
    };
    // 12-15 is before the 12-20 re-type, so only 12-29 comes off it
    expect(debtBalanceAt(retyped, "2026-12-29")).toBe(65000);
  });

  it("sums every debt on a day", () => {
    expect(debtsAt(cfg2({ debts: [held, planned] }), "2026-12-15")).toBe(
      2090000,
    );
    expect(debtsAt(cfg2(), "2026-12-15")).toBe(0);
  });

  it("upserts by name: new in name order, existing gets a dated balance", () => {
    let c = upsertDebt(cfg2(), "loan b", "2026-12-01", 120000, planned.plan);
    c = upsertDebt(c, "loan a", "2026-08-20", 2000000);
    expect(c.debts?.map((d) => d.name)).toEqual(["loan a", "loan b"]);
    c = upsertDebt(c, "Loan B", "2026-12-20", 95000);
    const p = c.debts?.find((d) => d.name === "loan b");
    expect(p?.balances).toHaveLength(2);
    expect(p?.plan).toEqual(planned.plan); // undefined keeps the plan
    c = upsertDebt(c, "loan b", "2026-12-20", 95000, null);
    expect(c.debts?.find((d) => d.name === "loan b")?.plan).toBeUndefined();
    expect(isFinConfig(c)).toBe(true);
    expect(removeDebt(c, "LOAN B").debts?.map((d) => d.name)).toEqual([
      "loan a",
    ]);
  });

  it("validates the envelope field", () => {
    expect(isFinConfig(cfg2({ debts: [held, planned] }))).toBe(true);
    // out of name order, an empty history, a zero plan, a fake day
    expect(isFinConfig(cfg2({ debts: [planned, held] }))).toBe(false);
    expect(isFinConfig(cfg2({ debts: [{ ...held, balances: [] }] }))).toBe(
      false,
    );
    expect(
      isFinConfig(
        cfg2({
          debts: [{ ...planned, plan: { ...planned.plan!, amountCents: 0 } }],
        }),
      ),
    ).toBe(false);
    expect(
      isFinConfig(
        cfg2({
          debts: [
            { ...held, balances: [{ date: "2026-02-30", balanceCents: 1 }] },
          ],
        }),
      ),
    ).toBe(false);
  });
});

describe("other assets", () => {
  const fund: AssetEntry = {
    name: "fund a",
    balances: [
      { date: "2026-07-01", balanceCents: 1500000 },
      { date: "2026-08-01", balanceCents: 1545000 },
    ],
  };

  it("reads 0 before the first balance, then the newest typed one", () => {
    expect(assetBalanceAt(fund, "2026-06-30")).toBe(0);
    expect(assetBalanceAt(fund, "2026-07-15")).toBe(1500000);
    expect(assetBalanceAt(fund, "2026-12-01")).toBe(1545000);
    expect(assetsAt(cfg2({ assets: [fund] }), "2026-08-01")).toBe(1545000);
    expect(assetsAt(cfg2(), "2026-08-01")).toBe(0);
  });

  it("upserts by name: a past day backfills the history in order", () => {
    let c = upsertAsset(cfg2(), "fund a", "2026-08-01", 1545000);
    c = upsertAsset(c, "Fund A", "2026-07-01", 1500000);
    c = upsertAsset(c, "fund a", "2026-08-01", 1550000); // same-day replace
    expect(c.assets).toEqual([
      {
        name: "fund a",
        balances: [
          { date: "2026-07-01", balanceCents: 1500000 },
          { date: "2026-08-01", balanceCents: 1550000 },
        ],
      },
    ]);
    expect(isFinConfig(c)).toBe(true);
    expect(removeAsset(c, "FUND A").assets).toEqual([]);
  });

  it("validates the envelope field — and refuses a plan on an asset", () => {
    expect(isFinConfig(cfg2({ assets: [fund] }))).toBe(true);
    expect(isFinConfig(cfg2({ assets: [{ ...fund, balances: [] }] }))).toBe(
      false,
    );
    expect(
      isFinConfig(
        cfg2({
          assets: [
            {
              ...fund,
              plan: { amountCents: 1, everyDays: 7, next: "2026-08-01" },
            } as AssetEntry,
          ],
        }),
      ),
    ).toBe(false);
  });
});
