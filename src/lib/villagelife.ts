/**
 * What the figure on /village is doing, and where. Pure rules over what the page
 * already knows — the clock, the sealed routine, the agenda and the meal log —
 * with no guess past them: whatever can't be read is left out, and a locked vault
 * leaves him sitting with his eyes closed.
 */
import type { AgendaConfig } from "@/lib/agenda";
import type { MealsConfig } from "@/lib/meals";
import { atWork, inSpan, mealsFrom, type RoutineConfig } from "@/lib/routine";
import { kitchenSteams } from "@/lib/village";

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
}

export type Doing =
  | "locked"
  | "work"
  | "event"
  | "training"
  | "asleep"
  | "meal"
  | "stroll";

export interface Life {
  doing: Doing;
  /** Where he is, seen from the square and from inside the house. Several spots
   *  are a stroll between them; null is out of sight. */
  village: readonly Spot[] | null;
  house: readonly Spot[] | null;
}

/** Facing the camera's diagonal. */
const CAMERA = Math.PI / 4;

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

export function lifeOf(doing: Doing): Life {
  const at = (village: Life["village"], house: Life["house"]): Life => ({
    doing,
    village,
    house,
  });
  switch (doing) {
    case "locked":
      return at(
        [{ cell: [-1, 4], pose: "sit", face: CAMERA }],
        [{ cell: [-1, 0], pose: "sit", face: CAMERA }],
      );
    case "work":
      return at(null, null);
    case "event":
      return at(
        [{ cell: [2, 9], pose: "stand", face: 0.35 }],
        [{ cell: [-7, -2], pose: "stand", face: 0.9 }],
      );
    case "training":
      return at(
        [{ cell: [-8, 6], pose: "forms", face: CAMERA }],
        [{ cell: [-4, -4], pose: "lift", face: CAMERA }],
      );
    case "asleep":
      return at(null, [{ cell: [-4.7, 3.5], pose: "sleep" }]);
    case "meal":
      return at(
        [{ cell: [7, 5], pose: "stand", face: 0.3 }],
        [{ cell: [5, -4], pose: "cook", face: 2.5 }],
      );
    case "stroll":
      return at(
        [
          { cell: [-1, 4], pose: "stand", face: 1.2 },
          { cell: [5, 5], pose: "stand", face: CAMERA },
          { cell: [2, -4], pose: "read", face: CAMERA },
          { cell: [-6, 1], pose: "stand", face: 0.8 },
        ],
        [
          { cell: [-4, 0], pose: "perch", face: CAMERA },
          { cell: [0, -4], pose: "stand", face: Math.PI },
        ],
      );
  }
}

/** Where he stands to use a place — in the open, never behind a roof. */
const APPROACH: Record<string, Cell> = {
  house: [7, 5],
  sea: [-1, 4],
  gu: [7, -5],
  library: [0, -6],
  parlour: [-6, 1],
  board: [2, -4],
  post: [-1, 8],
  counting: [4, -7],
  array: [-5, 5],
  shrine: [-7, -3],
  gate: [2, 9],
  training: [-4, -4],
  kitchen: [5, -4],
  bed: [-3, 3],
  desk: [-5, 0],
  todo: [-5, 1],
  tray: [0, 3],
  chest: [3, 3],
  door: [-7, -2],
};

export const approach = (id: string): Cell | null => APPROACH[id] ?? null;

/** Where he goes out of sight, and comes back from. */
export function wayOut(
  world: "village" | "house",
  doing: Doing | undefined,
): Cell {
  if (world === "house") return doing === "work" ? [-7, -2] : [-3, 2];
  return doing === "work" ? [2, 10] : [7, 5];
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
  if ((where !== "village" && where !== "house") || !id || !approach(id))
    return null;
  return { where, id };
}
export const formatLeft = (l: LeftAt) => `${l.where}:${l.id}`;
