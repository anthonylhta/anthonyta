/**
 * The places the village page can be: where the story stands at each rank. A
 * rank-up changes the whole setting, never what it holds — every place has the
 * same doors under its own names. This is the plain half of a place (names, and
 * where the figure stands); how it is drawn is `components/village/settings`.
 */
import {
  HOUSE_PLACES,
  VILLAGE_PLACES,
  type Place,
  type VillageRank,
} from "@/lib/village";
import type { Cell, Doing, Spot } from "@/lib/villagelife";

/** The ranks with a place of their own. A rank past the last one stays there. */
export type PlaceRank = 1 | 2;

export const placeRank = (rank: VillageRank): PlaceRank => (rank >= 2 ? 2 : 1);

/** Cells the figure may use, corner to corner. */
export interface Area {
  x: readonly [number, number];
  z: readonly [number, number];
}

/** His spots for one thing he does. Several are a stroll between them; null is
 *  out of sight. */
type Day = Record<Doing, readonly Spot[] | null>;

export interface VillagePlace {
  name: string;
  /** Its name on the rank wall. */
  wall: string;
  /** The way back out, on the button and the door. */
  back: string;
  /** What the house is called here. */
  home: string;
  square: readonly Place[];
  house: readonly Place[];
  squareArea: Area;
  houseArea: Area;
  /** Where he stands to use a place, by id — in the open, never behind a roof. */
  approach: Readonly<Record<string, Cell>>;
  squareDay: Day;
  houseDay: Day;
  /** Where he goes out of sight, and comes back from: `work` when he leaves for
   *  the day, `rest` for everything else. */
  squareExit: { work: Cell; rest: Cell };
  houseExit: { work: Cell; rest: Cell };
}

/** Facing the camera's diagonal. */
const CAMERA = Math.PI / 4;

const named = (
  places: readonly Place[],
  names: Record<string, string>,
  door?: string,
): Place[] =>
  places.map((p) => ({
    ...p,
    name: names[p.id] ?? p.name,
    hint: door && p.kind === "exit" ? door : p.hint,
  }));

const GU_YUE: VillagePlace = {
  name: "gu yue village",
  wall: "gu yue",
  back: "← village",
  home: "your house",
  square: VILLAGE_PLACES,
  house: HOUSE_PLACES,
  squareArea: { x: [-12, 12], z: [-12, 12] },
  houseArea: { x: [-7, 6], z: [-6, 5] },
  approach: {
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
  },
  squareDay: {
    locked: [{ cell: [-1, 4], pose: "sit", face: CAMERA }],
    work: null,
    event: [{ cell: [2, 9], pose: "stand", face: 0.35 }],
    training: [{ cell: [-8, 6], pose: "forms", face: CAMERA }],
    asleep: null,
    meal: [{ cell: [7, 5], pose: "stand", face: 0.3 }],
    stroll: [
      { cell: [-1, 4], pose: "stand", face: 1.2 },
      { cell: [5, 5], pose: "stand", face: CAMERA },
      { cell: [2, -4], pose: "read", face: CAMERA },
      { cell: [-6, 1], pose: "stand", face: 0.8 },
    ],
  },
  houseDay: {
    locked: [{ cell: [-2, 0], pose: "sit", face: CAMERA }],
    work: null,
    event: [{ cell: [-7, -2], pose: "stand", face: 0.9 }],
    training: [{ cell: [-4, -4], pose: "lift", face: CAMERA }],
    asleep: [{ cell: [-4.7, 3.1], pose: "sleep", face: 0, up: 1.15 }],
    meal: [{ cell: [5, -4], pose: "cook", face: 2.5 }],
    stroll: [
      { cell: [-4, 0], pose: "perch", face: CAMERA },
      { cell: [0, -4], pose: "stand", face: Math.PI },
    ],
  },
  squareExit: { work: [2, 10], rest: [7, 5] },
  houseExit: { work: [-7, -2], rest: [-3, 2] },
};

const CARAVAN: VillagePlace = {
  name: "the caravan road",
  wall: "the caravan",
  back: "← camp",
  home: "your wagon",
  square: named(VILLAGE_PLACES, {
    house: "your wagon",
    sea: "the campfire",
    gu: "gu wagon",
    library: "book wagon",
    parlour: "mahjong table",
    post: "guard post",
    counting: "pack beetle",
    array: "ward stones",
    gate: "the road on",
    shrine: "wayside shrine",
  }),
  house: named(
    HOUSE_PLACES,
    {
      training: "weights",
      kitchen: "iron stove",
      bed: "bunk + scale",
      desk: "folding desk + calendar",
      door: "steps down",
    },
    "← camp",
  ),
  squareArea: { x: [-13, 13], z: [-13, 20] },
  houseArea: { x: [-9, 8], z: [-4, 3] },
  approach: {
    house: [8, 6],
    sea: [2, 3],
    gu: [6, -6],
    library: [-6, -8],
    parlour: [1, 7],
    board: [1, -3],
    post: [-3, -6],
    counting: [-6, -1],
    array: [-6, 4],
    shrine: [-1, -8],
    gate: [0, 14],
    training: [6, -1],
    kitchen: [3, -2],
    bed: [-5, -1],
    desk: [-3, -2],
    todo: [0, -3],
    tray: [2, 1],
    chest: [5, 1],
    door: [-1, 3],
  },
  squareDay: {
    locked: [{ cell: [3, 3], pose: "sit", face: CAMERA }],
    work: null,
    event: [{ cell: [0, 14], pose: "stand", face: 0.35 }],
    training: [{ cell: [-6, 6], pose: "forms", face: CAMERA }],
    asleep: null,
    meal: [{ cell: [2, 3], pose: "stand", face: -2.2 }],
    stroll: [
      { cell: [3, 2], pose: "sit", face: CAMERA },
      { cell: [1, -3], pose: "read", face: CAMERA },
      { cell: [0, 8], pose: "stand", face: 0.2 },
      { cell: [0, 15], pose: "stand", face: 0.2 },
    ],
  },
  houseDay: {
    locked: [{ cell: [0, 0], pose: "sit", face: CAMERA }],
    work: null,
    event: [{ cell: [-1, 3], pose: "stand", face: 0.2 }],
    training: [{ cell: [6, -1], pose: "lift", face: CAMERA }],
    asleep: [{ cell: [-6.7, -2.5], pose: "sleep", face: Math.PI / 2, up: 2 }],
    meal: [{ cell: [3, -2], pose: "cook", face: Math.PI }],
    stroll: [
      { cell: [-3, -1], pose: "perch", face: CAMERA },
      { cell: [0, -2], pose: "stand", face: Math.PI },
    ],
  },
  squareExit: { work: [0, 16], rest: [8, 6] },
  houseExit: { work: [-1, 3], rest: [-5, 0] },
};

export const VILLAGE_AT: Record<PlaceRank, VillagePlace> = {
  1: GU_YUE,
  2: CARAVAN,
};
