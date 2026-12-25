import { isValidSeq } from "./seqrule";

/**
 * routine — the owner's ordinary day, as the village needs it: when the figure on
 * /village sleeps, trains and goes out to work. Typed once on that page and
 * sealed at `meta/routine` under the vault master key, so no hour of it is ever
 * in the code or readable by the server.
 *
 * It is a routine, not a record: nothing here claims a day went that way, and
 * nothing reads it but the village. Every part is optional — a missing one is
 * simply something the figure doesn't do.
 */

export const ROUTINE_MAX_BYTES = 8_192;

/** A stretch of the day, "HH:MM" to "HH:MM"; one that ends before it starts runs
 *  over midnight. */
export interface Span {
  from: string;
  to: string;
}

export interface WorkSpan extends Span {
  /** The usual days, 0 = Sunday; an overnight shift belongs to the day it starts. */
  days: number[];
}

export interface RoutineConfig {
  v: 1;
  /** The sealed write counter (ADR 0108's 58b) — see lib/seqrule. */
  seq?: number;
  sleep?: Span;
  training?: Span;
  work?: WorkSpan;
  /** One day that goes against the usual week. Any other date is ignored, so the
   *  switch falls back by itself. */
  today?: { date: string; works: boolean };
}

export const EMPTY_ROUTINE: RoutineConfig = { v: 1 };

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

/** A span worth keeping: two real clock times, some time apart. */
export function isSpan(x: unknown): x is Span {
  return (
    isObj(x) &&
    typeof x.from === "string" &&
    typeof x.to === "string" &&
    TIME_RE.test(x.from) &&
    TIME_RE.test(x.to) &&
    x.from !== x.to
  );
}

/** The whole record → a config, or null. Strict, like every sealed config here. */
export function normalizeRoutine(x: unknown): RoutineConfig | null {
  if (!isObj(x) || x.v !== 1 || !isValidSeq(x.seq)) return null;
  const out: RoutineConfig = { v: 1 };
  if (x.seq !== undefined) out.seq = x.seq as number;
  for (const key of ["sleep", "training"] as const) {
    const span = x[key];
    if (span === undefined) continue;
    if (!isSpan(span)) return null;
    out[key] = { from: span.from, to: span.to };
  }
  if (x.work !== undefined) {
    if (!isSpan(x.work)) return null;
    const { from, to, days } = x.work as WorkSpan;
    if (
      !Array.isArray(days) ||
      !days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)
    )
      return null;
    out.work = { from, to, days: [...new Set(days)].sort() };
  }
  if (x.today !== undefined) {
    const { today } = x;
    if (
      !isObj(today) ||
      typeof today.date !== "string" ||
      !DAY_RE.test(today.date) ||
      typeof today.works !== "boolean"
    )
      return null;
    out.today = { date: today.date, works: today.works };
  }
  return out;
}

/** Whether "HH:MM" falls in a span: its start is in, its end is out. */
export function inSpan(span: Span, now: string): boolean {
  return span.from < span.to
    ? now >= span.from && now < span.to
    : now >= span.from || now < span.to;
}

function weekday(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}
function dayBefore(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/** Whether a day is worked: the usual week, unless that one day was flipped. */
export function worksOn(cfg: RoutineConfig, day: string): boolean {
  if (!cfg.work) return false;
  if (cfg.today?.date === day) return cfg.today.works;
  return cfg.work.days.includes(weekday(day));
}

/** Whether he is at work right now. */
export function atWork(cfg: RoutineConfig, day: string, now: string): boolean {
  const { work } = cfg;
  if (!work || !inSpan(work, now)) return false;
  // past midnight on an overnight shift, it is yesterday's
  const overnight = work.from > work.to && now < work.to;
  return worksOn(cfg, overnight ? dayBefore(day) : day);
}

/** Flip one day between work and off; flipping back leaves nothing behind. */
export function flipDay(cfg: RoutineConfig, day: string): RoutineConfig {
  const usual = { ...cfg };
  delete usual.today;
  const works = !worksOn(cfg, day);
  return worksOn(usual, day) === works
    ? usual
    : { ...usual, today: { date: day, works } };
}

/** When the day's first meal can start to be missed: once he's up, or noon. */
export function mealsFrom(cfg: RoutineConfig | null): string {
  return cfg?.sleep?.to ?? "12:00";
}
