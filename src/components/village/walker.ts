/**
 * The figure's day: walking him to where `lib/villagelife` says he is, taking the
 * keys and the clicks when the owner would rather steer, and letting him drift
 * back to his day once he's left alone. The scene owns the worlds and the
 * pointer; this owns where he is in them.
 */
import * as THREE from "three";
import type { Place, VillageRank } from "@/lib/village";
import { type Cell, type Doing, type Pose, type Spot } from "@/lib/villagelife";
import type { VillagePlace } from "@/lib/villageplace";
import { createResident } from "./resident";
import type { Walk } from "./walk";

/** One of the places he can be: the square, the house, or the shrine (no ground
 *  to walk there — he only sits). */
export interface Stage {
  where: "village" | "house" | "shrine";
  scene: THREE.Scene;
  group: THREE.Group;
  places: readonly Place[];
  bounds: Record<string, THREE.Box3>;
  walk: Walk | null;
}

export interface WalkerOptions {
  rank: VillageRank;
  place: VillagePlace;
  essence: string;
  /** World units per voxel. */
  voxel: number;
  /** prefers-reduced-motion: he is where he's going, with no walk to it. */
  still: boolean;
  stage: () => Stage;
  /** He has reached the place that was clicked. */
  onArrive: (place: Place) => void;
}

export interface Walker {
  /** What the day has him doing; null while that isn't known yet. */
  setDoing: (d: Doing | null) => void;
  /** Whether the shrine's platform is there, and whether a bar stands on it. */
  setPlatform: (p: { open: boolean } | null) => void;
  /** The scene has moved to another world, from this one. */
  enter: (from: Stage["where"] | null) => void;
  visit: (p: Place) => void;
  strollTo: (c: Cell) => void;
  /** He was left at this place when its page was opened. */
  leftAt: (id: string) => void;
  /** A key went down or up; true when it was his. */
  key: (e: KeyboardEvent, down: boolean) => boolean;
  dropKeys: () => void;
  frame: (dt: number, t: number, sky: { night: number; rain: boolean }) => void;
  /** The place he's standing at, while the owner is steering. */
  readonly nearby: string | null;
  /** Nobody is up at home: asleep, or out. */
  readonly homeDark: boolean;
  dispose: () => void;
}

const STROLL = 3.2; // cells a second, going about his day
const STEERED = 5.5;
/** A clicked place opens within this long, however far away he was. */
const REACH_S = 0.7;
/** Left alone this long, he goes back to his day. */
const IDLE_S = 12;
/** On a stroll, how long he stops at each spot. */
const LINGER_S = 14;
/** How close counts as standing at a place, in cells. */
const NEAR = 1.7;
const AWAY = -Math.PI * 0.75; // his back to the camera

/** Keys → a direction on the screen: up is away from the camera. */
const MOVES: Record<string, Cell> = {
  w: [-1, -1],
  s: [1, 1],
  a: [-1, 1],
  d: [1, -1],
  arrowup: [-1, -1],
  arrowdown: [1, 1],
  arrowleft: [-1, 1],
  arrowright: [1, -1],
};

const typing = (e: KeyboardEvent) => {
  const el = e.target instanceof HTMLElement ? e.target : null;
  return !!el?.closest("input, textarea, select, [contenteditable]");
};

export function createWalker(o: WalkerOptions): Walker {
  const V = o.voxel;
  const man = createResident(o.essence, o.rank, o.still);
  const keys = new Set<string>();
  let doing: Doing | null = null;
  let known = false;
  let platform: { open: boolean } | null = null;
  let spot = 0;
  let idle = 0;
  let steered = false;
  let nearby: string | null = null;
  // where he is, in cells
  let x = 3;
  let z = 5;
  let y = 0;
  let face = Math.PI / 4;
  let turn: number | undefined;
  /** How high the bed or the stool he is on holds him. */
  let up = 0;
  let pose: Pose = "stand";
  let path: Cell[] = [];
  let speed = 0;
  let then: (() => void) | null = null;
  /** Where he went out of sight, so he comes back from the same side. */
  let out: Cell | null = null;

  const show = (v: boolean) => (man.group.visible = v);
  const stop = () => {
    path = [];
    then = null;
  };
  const ground = () => o.stage().walk;
  const indoors = () => o.stage().where === "house";
  const approach = (id: string): Cell | null => o.place.approach[id] ?? null;
  const door = (): Cell => {
    const exit = indoors() ? o.place.houseExit : o.place.squareExit;
    return doing === "work" ? exit.work : exit.rest;
  };
  const spots = (): readonly Spot[] | null => {
    if (!doing) return null;
    return (indoors() ? o.place.houseDay : o.place.squareDay)[doing];
  };

  /** Out of sight, or in bed: he steps back into view before he goes anywhere. */
  const appear = () => {
    if (man.group.visible && pose !== "sleep") return;
    [x, z] = out ?? door();
    out = null;
    pose = "stand";
    show(true);
  };
  const walk = (
    to: Cell,
    pace: number | "reach",
    done: (() => void) | null,
  ) => {
    const g = ground();
    if (!g) return;
    appear();
    path = g.path([x, z], to) ?? [];
    then = done;
    turn = undefined;
    pose = "stand";
    if (o.still && path.length) {
      [x, z] = path[path.length - 1];
      path = [];
    }
    let length = 0;
    let from: Cell = [x, z];
    for (const c of path) {
      length += Math.hypot(c[0] - from[0], c[1] - from[1]);
      from = c;
    }
    speed = pace === "reach" ? Math.max(6, length / REACH_S) : pace;
  };

  /** Back to what the day has him doing. `now` puts him there without the walk. */
  const settle = (now: boolean) => {
    steered = false;
    idle = 0;
    const g = ground();
    if (!g) return;
    const list = spots();
    if (!list) {
      const gone = () => {
        out = door();
        show(false);
      };
      if (now || o.still || !man.group.visible) {
        stop();
        gone();
      } else walk(door(), STROLL, gone);
      return;
    }
    const s = list[spot % list.length];
    const arrive = () => {
      // bed and stool are furniture: he's on them, not beside them
      if (s.pose === "sleep" || s.pose === "perch") [x, z] = s.cell;
      pose = s.pose;
      turn = s.face;
      up = s.up ?? (s.pose === "perch" ? 1 : 0);
    };
    if (now || s.pose === "sleep") {
      stop();
      show(true);
      // a bigger land scatters stones and flowers: the clear cell beside them
      [x, z] = g.nearest(...s.cell);
      if (s.face !== undefined) face = s.face;
      arrive();
    } else walk(s.cell, STROLL, arrive);
  };

  /** In the shrine he only sits, his back to the camera: outside the circle, or
   *  inside it while a bar stands. Sealed, the platform is empty of him too. */
  const seat = () => {
    stop();
    show(platform !== null);
    x = z = platform?.open ? 2.9 : 6.7;
    y = 0;
    face = turn = AWAY;
    pose = "sit";
  };

  // a small ring where the ground was clicked
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.17, 0.23, 4),
    new THREE.MeshBasicMaterial({
      color: o.essence,
      transparent: true,
      opacity: 0,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  let ringLife = 0;

  const steer = (dt: number): boolean => {
    let dx = 0;
    let dz = 0;
    for (const k of keys) {
      dx += MOVES[k][0];
      dz += MOVES[k][1];
    }
    const g = ground();
    if (!g || (!dx && !dz)) return false;
    appear();
    stop();
    steered = true;
    idle = 0;
    pose = "stand";
    const far = Math.hypot(dx, dz);
    const sx = (dx / far) * STEERED * dt;
    const sz = (dz / far) * STEERED * dt;
    const open = (a: number, b: number) => g.at(a, b) !== undefined;
    // blocked straight on, he slides along whatever is in the way
    if (open(x + sx, z + sz)) {
      x += sx;
      z += sz;
    } else if (open(x + sx, z)) x += sx;
    else if (open(x, z + sz)) z += sz;
    turn = Math.atan2(dx, dz);
    return true;
  };
  const follow = (dt: number): boolean => {
    if (!path.length) return false;
    let left = speed * dt;
    while (left > 0 && path.length) {
      const [px, pz] = path[0];
      const d = Math.hypot(px - x, pz - z);
      if (d > 0.01) turn = Math.atan2(px - x, pz - z);
      if (d <= left) {
        x = px;
        z = pz;
        path.shift();
        left -= d;
      } else {
        x += ((px - x) / d) * left;
        z += ((pz - z) / d) * left;
        left = 0;
      }
    }
    idle = 0;
    return true;
  };

  const visit = (p: Place) => {
    const cell = approach(p.id);
    if (!ground() || !cell || o.still) return o.onArrive(p);
    steered = true;
    idle = 0;
    walk(cell, "reach", () => {
      const b = o.stage().bounds[p.id];
      if (b) {
        const c = b.getCenter(new THREE.Vector3());
        turn = Math.atan2(c.x / V - x, c.z / V - z);
      }
      o.onArrive(p);
    });
  };

  o.stage().scene.add(man.group, ring);
  show(false);

  return {
    get nearby() {
      return nearby;
    },
    get homeDark() {
      return doing === "asleep" || doing === "work";
    },
    setDoing(d) {
      if (d === doing) return;
      doing = d;
      spot = 0;
      if (d === null || !ground()) return;
      // the first thing we learn is simply where he is; later changes he walks to
      if (known) {
        if (!steered) settle(false);
      } else {
        known = true;
        if (!steered) settle(true);
      }
    },
    setPlatform(p) {
      platform = p;
      if (!ground()) seat();
    },
    enter(from) {
      const stage = o.stage();
      stop();
      keys.clear();
      out = null;
      spot = 0;
      stage.scene.add(man.group, ring);
      if (!stage.walk) return seat();
      if (doing === null) return void show(false);
      if (doing === "asleep" || doing === "work" || doing === "locked")
        return settle(true);
      // a beat at the door he came through, then he goes about his day
      [x, z] =
        approach(
          stage.where === "house"
            ? "door"
            : from === "shrine"
              ? "shrine"
              : "house",
        ) ?? door();
      face = turn = stage.where === "house" ? Math.PI / 2 : 0;
      pose = "stand";
      show(true);
      steered = true;
      idle = IDLE_S - 3;
    },
    visit,
    strollTo(c) {
      const g = ground();
      if (!g) return;
      steered = true;
      idle = 0;
      walk(c, STEERED, null);
      const [cx, cz] = g.nearest(...c);
      ring.position.set(
        cx * V,
        ((g.at(cx, cz) ?? 0) + 0.56) * V + o.stage().group.position.y,
        cz * V,
      );
      ringLife = 1;
    },
    leftAt(id) {
      const cell = approach(id);
      const g = ground();
      if (!g || !cell) return;
      stop();
      out = null;
      [x, z] = g.nearest(...cell);
      pose = "stand";
      face = turn = Math.PI / 4;
      show(true);
      steered = true;
      idle = 0;
    },
    key(e, down) {
      const k = e.key.toLowerCase();
      if (!down) return keys.delete(k);
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e) || !ground())
        return false;
      if (MOVES[k]) {
        e.preventDefault();
        keys.add(k);
        return true;
      }
      if (k !== "e" || e.repeat || !nearby) return false;
      const p = o.stage().places.find((q) => q.id === nearby);
      if (p) visit(p);
      return true;
    },
    dropKeys: () => keys.clear(),
    frame(dt, t, sky) {
      const stage = o.stage();
      const moving: Pose | null = steer(dt)
        ? "walk"
        : follow(dt)
          ? speed > 7
            ? "run"
            : "walk"
          : null;
      if (!path.length && then) {
        const done = then;
        then = null;
        done();
      }
      if (!moving && stage.walk && doing) {
        idle += dt;
        if (steered && idle > IDLE_S) settle(false);
        else if (
          !steered &&
          !o.still &&
          idle > LINGER_S &&
          (spots()?.length ?? 0) > 1
        ) {
          spot++;
          settle(false);
        }
      }

      const doingNow = moving ?? pose;
      const floor =
        doingNow === "sleep" || doingNow === "perch"
          ? up
          : (stage.walk?.at(x, z) ?? 0);
      y =
        doingNow === "sleep"
          ? floor
          : y + (floor - y) * (1 - Math.exp(-dt * 16));
      // laid down with his head to the headboard, never turning into place
      if (doingNow === "sleep" && turn !== undefined) face = turn;
      if (turn !== undefined) {
        const d = Math.atan2(Math.sin(turn - face), Math.cos(turn - face));
        face += d * (o.still ? 1 : 1 - Math.exp(-dt * 12));
      }
      man.group.position.set(
        x * V,
        (y + 0.5) * V + stage.group.position.y,
        z * V,
      );
      man.group.rotation.y = face;
      const outdoors = stage.where === "village";
      man.pose(dt, t, doingNow, {
        night: outdoors ? sky.night : 0,
        rain: outdoors && sky.rain,
        outdoors,
      });

      ringLife = Math.max(0, ringLife - dt * 1.6);
      ring.material.opacity = ringLife * 0.9;
      ring.scale.setScalar(1.6 - ringLife * 0.6);

      nearby = null;
      if (!steered || !stage.walk || !man.group.visible) return;
      let least = NEAR;
      for (const p of stage.places) {
        const c = approach(p.id);
        if (!c) continue;
        const d = Math.hypot(c[0] - x, c[1] - z);
        if (d < least) {
          least = d;
          nearby = p.id;
        }
      }
    },
    dispose() {
      man.dispose();
      ring.geometry.dispose();
      ring.material.dispose();
    },
  };
}
