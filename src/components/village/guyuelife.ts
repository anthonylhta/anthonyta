/**
 * Who and what moves in Gu Yue Village besides the resident: five of the clan on
 * their rounds, the bamboo and the blossom shedding, birds, fireflies.
 */
import * as THREE from "three";
import type { Cell } from "@/lib/villagelife";
import { createBrush } from "./brush";
import { fireflies, float, flock, shed, type Tree } from "./drift";
import { BAMBOO, BLOSSOM, streamMiddle } from "./guyue";
import { YEAR } from "./seasons";
import type { AddLife } from "./settings";
import { draw, isAbout, place, step, type Villager } from "./villagers";

/** Their stops keep clear of the spots the resident uses. */
export const CLAN: readonly Villager[] = [
  {
    id: "water carrier",
    coat: "#2f6ea8",
    trim: "#1d3f63",
    head: "hat",
    size: 1,
    pace: 1.7,
    hours: [5.5, 20.5],
    door: [4, -7],
    carries: "buckets",
    hardy: true,
    round: [
      [[3, -2], "fill", 7],
      [[4, -7], "pour", 5],
      [[4, -3], "look", 4],
      [[3, -2], "fill", 7],
      [[8, 6], "pour", 5],
    ],
  },
  {
    id: "sweeper",
    coat: "#9a4a6a",
    trim: "#5b2b40",
    head: "bun",
    size: 0.96,
    pace: 1.2,
    hours: [6, 22.5],
    door: [0, -6],
    carries: "broom",
    round: [
      [[0, -6], "sweep", 12],
      [[-4, -1], "sweep", 11],
      [[3, 3], "sweep", 10],
      [[2, 7], "sweep", 12],
      [[-3, 7], "look", 6],
    ],
  },
  {
    id: "child",
    coat: "#d08a3a",
    trim: "#7a4a1c",
    head: "bare",
    size: 0.7,
    pace: 3.6,
    hours: [7, 20],
    door: [7, 5],
    round: [
      [[-4, 2], "hop", 4],
      [[-6, 7], "hop", 5],
      [[2, 9], "look", 2],
      [[4, 3], "hop", 3],
      [[3, -4], "look", 3],
      [[-7, 1], "look", 5],
    ],
  },
  {
    id: "night watch",
    coat: "#4a5a4a",
    trim: "#28332a",
    head: "hat",
    size: 1.04,
    pace: 1.5,
    hours: [19.5, 5.5],
    door: [2, 10],
    carries: "lantern",
    hardy: true,
    round: [
      [[2, 9], "look", 8],
      [[-4, 6], "look", 4],
      [[-7, -2], "look", 7],
      [[0, -6], "look", 6],
      [[6, -5], "look", 7],
      [[8, 6], "look", 5],
    ],
  },
  {
    id: "evening walker",
    coat: "#7466a0",
    trim: "#433a63",
    head: "bun",
    size: 0.98,
    pace: 1.1,
    hours: [17, 1.5],
    door: [-6, 1],
    carries: "lantern",
    round: [
      [[-4, 7], "look", 16],
      [[4, 6], "look", 9],
      [[4, -3], "look", 12],
      [[-5, 3], "look", 10],
    ],
  },
];

const HAUNTS: readonly Cell[] = [
  [8, -10],
  [10, -3],
  [-3, -7],
  [-4, 4],
  [-9, 9],
  [3, -3],
  [4, 8],
  [-7, -2],
];

const TREES: readonly Tree[] = BAMBOO.map(([x, z, , h]) => [x, z, h]);
/** The stream's middle, hidden while it runs under the bridge. */
const bed = (s: number) => (s > 7.6 && s < 12.4 ? null : streamMiddle(s));

/** A clock that jumps this far (hours) puts everyone where the new hour has them. */
const JUMP_H = 0.4;

export const addClan: AddLife = ({ group, walk, voxel, essence, still }) => {
  const solid = createBrush(
    group,
    340,
    new THREE.MeshStandardMaterial({ roughness: 0.9 }),
  );
  const glow = createBrush(group, 40, new THREE.MeshBasicMaterial(), 1.8);
  const lights = CLAN.map((who) => {
    if (who.carries !== "lantern") return undefined;
    const l = new THREE.PointLight("#ffb859", 0, 4.2, 1.5);
    group.add(l);
    return l;
  });
  let folk: ReturnType<typeof place>[] = [];
  let last = NaN;
  return ({ dt, t, hour, night, rain, season }) => {
    const out = (who: Villager) => isAbout(who, hour) && (!rain || !!who.hardy);
    const moved = Math.abs(hour - last);
    if (!(Math.min(moved, 24 - moved) < JUMP_H))
      folk = CLAN.map((who, i) => place(who, i, walk, out(who)));
    last = hour;
    solid.start();
    glow.start();
    folk.forEach((g, i) => {
      if (still) folk[i] = g = place(g.who, i, walk, out(g.who));
      else step(g, dt, walk, out(g.who));
      draw(g, { t, night, rain, voxel, essence }, solid, glow, lights[i]);
    });
    if (!still) {
      const { falling } = YEAR[season];
      shed(solid, t, voxel, walk, TREES, BLOSSOM, falling);
      float(solid, t, voxel, bed, falling.petals[0]);
      if (!rain) flock(solid, t, voxel, hour);
    }
    if (night > 0.5 && !rain) fireflies(glow, t, voxel, HAUNTS);
    solid.finish();
    glow.finish();
  };
};
