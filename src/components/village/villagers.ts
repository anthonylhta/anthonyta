/**
 * The other people of a place, each with a small round of their own and the hours
 * they keep: they walk it stop by stop, do what they do there, and go in when
 * their day is over or the rain comes. Where they are is plain numbers over the
 * walking ground; the drawing is at the bottom.
 */
import * as THREE from "three";
import type { Cell } from "@/lib/villagelife";
import type { Brush } from "./brush";
import type { Walk } from "./walk";

/** What someone does at a stop. */
type Chore = "look" | "sweep" | "fill" | "pour" | "hop";

export interface Villager {
  id: string;
  coat: string;
  trim: string;
  head: "hat" | "bun" | "bare";
  /** Height against a grown man's. */
  size: number;
  /** Cells a second. */
  pace: number;
  /** The hours they're about, from and to; past midnight wraps. */
  hours: readonly [number, number];
  /** Where they come out and go in. */
  door: Cell;
  carries?: "buckets" | "broom" | "lantern";
  /** Out in the rain as well. */
  hardy?: boolean;
  /** Each stop: where, what, and for how many seconds. */
  round: readonly (readonly [Cell, Chore, number])[];
}

export const isAbout = ({ hours: [from, to] }: Villager, hour: number) =>
  from < to ? hour >= from && hour < to : hour >= from || hour < to;

/** Where one of them is. */
export interface Going {
  who: Villager;
  /** Tells them apart, so no two move in step. */
  seed: number;
  x: number;
  z: number;
  y: number;
  face: number;
  doing: "in" | "walk" | "stay";
  chore: Chore;
  stop: number;
  path: Cell[];
  wait: number;
  /** On the way to the door. */
  home: boolean;
  /** 0 indoors, 1 out: they shrink away at the door. */
  out: number;
  /** Cells walked, for the legs. */
  steps: number;
  /** The buckets have water in them. */
  full: boolean;
}

const CAMERA = Math.PI / 4;
/** From the far bank, towards the middle of the pool. */
const POOL = -0.98;

/** A person at the stop the hour has them at, with no walk to it. */
export function place(who: Villager, seed: number, walk: Walk, out: boolean) {
  const stop = seed % who.round.length;
  const [x, z] = walk.nearest(...(out ? who.round[stop][0] : who.door));
  const g: Going = {
    who,
    seed,
    x,
    z,
    y: walk.at(x, z) ?? 0,
    face: CAMERA,
    doing: out ? "stay" : "in",
    chore: who.round[stop][1],
    stop,
    path: [],
    wait: 2 + seed,
    home: false,
    out: out ? 1 : 0,
    steps: 0,
    full: false,
  };
  return g;
}

/** Ease an angle round the short way. */
const turn = (from: number, to: number, k: number) =>
  from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
const ease = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);

/** Move one of them on by `dt` seconds. */
export function step(g: Going, dt: number, walk: Walk, out: boolean) {
  const { who } = g;
  const send = (to: Cell) => {
    g.path = walk.path([g.x, g.z], to) ?? [];
    g.doing = "walk";
  };
  if (g.doing === "in") {
    g.out = Math.max(0, g.out - dt * 3);
    if (out) {
      [g.x, g.z] = walk.nearest(...who.door);
      g.doing = "stay";
      g.chore = "look";
      g.wait = 0.5;
    }
    return;
  }
  g.out = Math.min(1, g.out + dt * 3);
  if (g.doing === "walk") {
    const next = g.path[0];
    if (!next) {
      if (g.home) {
        g.home = false;
        g.doing = "in";
        return;
      }
      g.doing = "stay";
      [, g.chore, g.wait] = who.round[g.stop];
      if (g.chore === "fill") g.full = true;
      return;
    }
    const dx = next[0] - g.x;
    const dz = next[1] - g.z;
    const left = Math.hypot(dx, dz);
    const go = who.pace * dt;
    g.steps += go;
    if (left <= go) {
      [g.x, g.z] = next;
      g.path.shift();
    } else {
      g.x += (dx / left) * go;
      g.z += (dz / left) * go;
      g.face = turn(g.face, Math.atan2(dx, dz), ease(dt, 9));
    }
    g.y += ((walk.at(g.x, g.z) ?? 0) - g.y) * ease(dt, 14);
    return;
  }
  if (!out) {
    g.home = true;
    send(who.door);
    return;
  }
  g.wait -= dt;
  if (g.wait <= 0) {
    if (g.chore === "pour") g.full = false;
    g.stop = (g.stop + 1) % who.round.length;
    send(who.round[g.stop][0]);
    return;
  }
  const glance = Math.sin(g.seed * 2 + Math.floor(g.wait / 4)) * 0.8;
  g.face = turn(
    g.face,
    g.chore === "fill" ? POOL : CAMERA + glance,
    ease(dt, 3),
  );
}

// --- drawing ----------------------------------------------------------------------

/** World units per unit of a grown body, a touch under the resident's. */
const U = 0.125;
const SKIN = "#d9b896";
const HAIR = "#1d1815";
const WOOD = "#7d6a3c";
const CORD = "#4b3b2a";
const BOOT = "#221d1a";
const DRY = "#3a2c20";

const joint = (
  parent: THREE.Matrix4,
  at: readonly [number, number, number],
  x = 0,
  y = 0,
  z = 0,
) =>
  new THREE.Matrix4()
    .makeRotationFromEuler(new THREE.Euler(x, y, z))
    .setPosition(...at)
    .premultiply(parent);

export interface Around {
  t: number;
  night: number;
  rain: boolean;
  voxel: number;
  essence: string;
}

/** Stamp one of them; a lit lantern goes to `glow`, and its light moves along. */
export function draw(
  g: Going,
  { t, night, rain, voxel: V, essence }: Around,
  solid: Brush,
  glow: Brush,
  light?: THREE.PointLight,
) {
  if (light) light.intensity = 0;
  if (g.out < 0.02) return;
  const { who } = g;
  const going = g.doing === "walk";
  const chore = going ? null : g.chore;
  const swing = going
    ? Math.sin((g.steps * 4.2) / Math.sqrt(who.size)) * 0.65
    : 0;
  const lift =
    chore === "hop"
      ? Math.abs(Math.sin(t * 6)) * 1.6
      : going
        ? Math.abs(swing) * 0.3
        : Math.sin(t * 1.7 + g.seed) * 0.05;
  const stoop = chore === "fill" ? 0.75 : chore === "sweep" ? 0.22 : 0.04;
  const scale = who.size * g.out * U;
  const feet = new THREE.Matrix4()
    .makeRotationY(g.face)
    .scale(new THREE.Vector3(scale, scale, scale))
    .setPosition(g.x * V, g.y * V + V / 2, g.z * V);

  for (const s of [-1, 1]) {
    const leg = joint(feet, [s, 3.2 + lift, 0], swing * s);
    solid.box(leg, [0, -1.2, 0], [1.5, 2.4, 1.7], who.trim);
    solid.box(leg, [0, -2.75, 0.2], [1.6, 0.9, 2.2], BOOT);
  }
  const body = joint(feet, [0, 3 + lift, 0], stoop);
  solid.box(body, [0, 0.1, 0], [4.4, 2, 3], who.coat);
  solid.box(body, [0, 2.9, 0], [3.9, 3.7, 2.5], who.coat);
  solid.box(body, [0, 1.4, 0], [4.2, 0.8, 2.8], who.trim);
  solid.box(body, [0, 4.3, 1.3], [1, 1, 0.2], "#d8cfba");
  solid.box(body, [0, 6.2, 0], [3.1, 2.9, 2.9], SKIN);
  for (const s of [-0.75, 0.75])
    solid.box(body, [s, 6.1, 1.48], [0.5, 0.7, 0.12], "#1a1512");
  if (who.head === "hat" || rain) {
    solid.box(body, [0, 7.7, 0], [5.6, 0.5, 5.6], "#a98f54");
    solid.box(body, [0, 8.2, 0], [3.8, 0.6, 3.8], "#b79a5a");
    solid.box(body, [0, 8.7, 0], [1.8, 0.6, 1.8], "#c4a968");
  } else {
    solid.box(body, [0, 7.7, -0.1], [3.5, 1, 3.4], HAIR);
    solid.box(body, [0, 6.5, -1.35], [3.5, 2.8, 0.9], HAIR);
    if (who.head === "bun")
      solid.box(body, [0, 8.7, -0.5], [1.6, 1.3, 1.6], HAIR);
  }

  const { carries } = who;
  const brushing = carries === "broom" && chore === "sweep";
  const stroke = brushing ? Math.sin(t * 2.6) : 0;
  const arm = (s: number, angle: number) => {
    const m = joint(body, [s * 2.5, 4.4, 0], angle);
    solid.box(m, [0, -1.3, 0], [1.3, 2.9, 1.8], who.coat);
    solid.box(m, [0, -3.1, 0], [0.9, 0.8, 1], SKIN);
    return m;
  };
  if (carries === "buckets") {
    arm(-1, -2.2);
    arm(1, -2.2);
    solid.box(body, [0, 5, -0.2], [13, 0.4, 0.4], WOOD);
    for (const s of [-1, 1]) {
      const z = -0.2 + (going ? Math.sin(g.steps * 4 + s) * 0.25 : 0);
      solid.box(body, [s * 6.1, 3.3, z], [0.2, 3, 0.2], CORD);
      solid.box(body, [s * 6.1, 1, z], [2.5, 2.2, 2.5], "#8a6a48");
      solid.box(body, [s * 6.1, 2.1, z], [2, 0.15, 2], g.full ? essence : DRY);
    }
  } else if (carries === "broom") {
    arm(-1, brushing ? -0.9 + stroke * 0.25 : swing * 0.8);
    arm(1, brushing ? -0.7 + stroke * 0.25 : -0.5);
    const broom = joint(
      feet,
      [1.2 + stroke * 1.6, 6.5, 2.6],
      brushing ? 0.35 : 0,
      0,
      stroke * 0.35,
    );
    solid.box(broom, [0, -2.6, 0], [0.35, 7, 0.35], WOOD);
    solid.box(broom, [0, -6, 0], [1.7, 1.8, 0.9], "#c4ae6c");
  } else {
    const holds = carries === "lantern" && night > 0.4;
    const hand = arm(-1, holds ? -0.75 : swing * 0.8);
    arm(1, -swing * 0.8);
    if (holds) {
      solid.box(hand, [0, -3.9, 0.4], [0.2, 0.9, 0.2], CORD);
      glow.box(hand, [0, -5, 0.4], [1.5, 1.5, 1.5], "#f5a524");
      if (light) {
        light.position.set(
          g.x * V + Math.sin(g.face) * 0.35,
          g.y * V + 0.75,
          g.z * V + Math.cos(g.face) * 0.35,
        );
        light.intensity = 1.6 * night * g.out;
      }
    }
  }
}
