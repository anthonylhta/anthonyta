/**
 * What the figure on /village is doing, and where. Pure rules over what the page
 * already knows — the clock, the sealed routine, the agenda and the meal log —
 * with no guess past them: whatever can't be read is left out, and a locked vault
 * leaves him sitting with his eyes closed.
 */
import type { AgendaConfig } from "@/lib/agenda";
import type { MealsConfig } from "@/lib/meals";
import { atWork, inSpan, mealsFrom, type RoutineConfig } from "@/lib/routine";
import { HOUSE_PLACES, VILLAGE_PLACES, kitchenSteams } from "@/lib/village";

export type Cell = readonly [x: number, z: number];

export type Pose =
  | "stand"
  | "walk"
  | "run"
  | "sit"
  | "cook"
  | "lift"
  | "forms"
  | "read"
  | "perch"
  | "sleep";

export interface Spot {
  cell: Cell;
  pose: Pose;
  /** Which way he faces, in radians from +z towards +x. */
  face?: number;
  /** How high he is there, in voxels, when it is furniture. */
  up?: number;
}

export type Doing =
  | "locked"
  | "work"
  | "event"
  | "training"
  | "asleep"
  | "meal"
  | "stroll";

/** How close an event has to be before he goes to wait for it. */
export const EVENT_SOON_MIN = 60;

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** Minutes to the next timed event of the day, or null when there is none. */
export function minutesToEvent(
  cfg: AgendaConfig | null,
  today: string,
  now: string,
): number | null {
  const starts = (cfg?.events ?? [])
    .filter((e) => e.date === today && e.start !== undefined && e.start >= now)
    .map((e) => minutes(e.start as string) - minutes(now));
  return starts.length ? Math.min(...starts) : null;
}

export function whatHeDoes(input: {
  locked: boolean;
  today: string;
  /** "HH:MM" in Sydney. */
  now: string;
  routine: RoutineConfig | null;
  agenda: AgendaConfig | null;
  meals: MealsConfig | null;
}): Doing {
  const { today, now, routine } = input;
  if (input.locked) return "locked";
  if (routine && atWork(routine, today, now)) return "work";
  const soon = minutesToEvent(input.agenda, today, now);
  if (soon !== null && soon <= EVENT_SOON_MIN) return "event";
  if (routine?.training && inSpan(routine.training, now)) return "training";
  if (routine?.sleep && inSpan(routine.sleep, now)) return "asleep";
  if (kitchenSteams(input.meals, today, now, mealsFrom(routine))) return "meal";
  return "stroll";
}

// --- where you left him ---------------------------------------------------------------

/** Opening a page from the village notes the place, so coming back finds him there.
 *  Per tab (sessionStorage), read once. */
export const LEFT_KEY = "village.left";

export interface LeftAt {
  where: "village" | "house";
  id: string;
}

export function parseLeft(raw: string | null): LeftAt | null {
  if (!raw) return null;
  const [where, id] = raw.split(":");
  if (where !== "village" && where !== "house") return null;
  const places = where === "house" ? HOUSE_PLACES : VILLAGE_PLACES;
  return places.some((p) => p.id === id) ? { where, id } : null;
}
export const formatLeft = (l: LeftAt) => `${l.where}:${l.id}`;
