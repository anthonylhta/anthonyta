/**
 * The figure who lives in the village: a small jointed body built from boxes, and
 * the poses it eases between. He faces +z and the group's origin is at his feet.
 * Where he goes is the walker's business; this only draws him.
 */
import * as THREE from "three";
import type { VillageRank } from "@/lib/village";
import type { Pose } from "@/lib/villagelife";

/** World units per unit of his own body. */
const U = 0.13;

/** The robe gets better with the rank, as the roofs do. */
const ROBES: Record<
  VillageRank,
  { robe: string; trim: string; under: string }
> = {
  1: { robe: "#8f7c5c", trim: "#5b4a34", under: "#cdbf9f" }, // hemp
  2: { robe: "#3f4d68", trim: "#262f42", under: "#d8cfba" }, // dyed blue
  3: { robe: "#dcd8cc", trim: "#6c7a86", under: "#f2eee2" }, // white silk
  4: { robe: "#2f3540", trim: "#c79f45", under: "#e8e2d4" }, // black and gold
  5: { robe: "#4a3769", trim: "#d6b25a", under: "#f2eee2" }, // purple and gold
};
const HAIR = "#1c1716";
const SKIN = "#dcb592";
const WOOD = "#5e4630";
const PAPER = "#e8e2d4";
const FLAME = "#f5a524";

/** Every joint's angle, and how far his hips have dropped (in U). */
interface Joints {
  drop: number;
  legL: number;
  legR: number;
  splay: number;
  armL: number;
  armR: number;
  outL: number;
  outR: number;
  lean: number;
  nod: number;
  /** The bar's height through a lift, 0 at the chest to 1 overhead. */
  bar: number;
}
const REST: Joints = {
  drop: 0,
  legL: 0,
  legR: 0,
  splay: 0,
  armL: 0,
  armR: 0,
  outL: -0.08,
  outR: 0.08,
  lean: 0,
  nod: 0,
  bar: 0,
};

function joints(pose: Pose, t: number, still: boolean): Joints {
  const breath = still ? 0 : Math.sin(t * 1.7);
  switch (pose) {
    case "stand":
      return {
        ...REST,
        drop: breath * 0.05,
        armL: breath * 0.04,
        armR: breath * 0.04,
      };
    case "walk":
    case "run": {
      const run = pose === "run";
      const swing = Math.sin(t * (run ? 17 : 9)) * (run ? 1 : 0.62);
      return {
        ...REST,
        legL: swing,
        legR: -swing,
        armL: -swing * 0.8,
        armR: swing * 0.8,
        drop: Math.abs(Math.sin(t * (run ? 17 : 9))) * 0.25,
        lean: run ? 0.28 : 0.05,
      };
    }
    case "sit":
      return {
        ...REST,
        drop: -2.25 + breath * 0.05,
        legL: -1.5,
        legR: -1.5,
        splay: 0.55,
        armL: -0.55,
        armR: -0.55,
        outL: 0.28,
        outR: -0.28,
        nod: 0.08,
      };
    case "perch":
      return {
        ...REST,
        drop: -2.35 + breath * 0.04,
        legL: -1.35,
        legR: -1.35,
        splay: 0.12,
        armL: -0.95,
        armR: -0.95,
        outL: 0.25,
        outR: -0.25,
        nod: 0.2,
      };
    case "read":
      return {
        ...REST,
        drop: breath * 0.05,
        armL: -0.95,
        armR: -0.95,
        outL: 0.25,
        outR: -0.25,
        nod: 0.28,
      };
    case "cook":
      return {
        ...REST,
        armR: -1.15 + Math.sin(t * 3.2) * 0.16,
        outR: -0.15 + Math.cos(t * 3.2) * 0.16,
        armL: -0.5,
        nod: 0.22,
      };
    case "lift": {
      const up = still ? 0 : (1 - Math.cos(t * 1.5)) / 2;
      return {
        ...REST,
        armL: -1.5 - up * 1.5,
        armR: -1.5 - up * 1.5,
        outL: -0.15,
        outR: 0.15,
        nod: -0.1,
        bar: up,
      };
    }
    case "forms": {
      // slow, one arm answering the other
      const s = Math.sin(t * 0.8);
      const c = Math.cos(t * 0.8);
      return {
        ...REST,
        drop: -0.35,
        legL: s * 0.4,
        legR: -s * 0.4,
        armL: -1.2 + s * 0.7,
        armR: -1.2 - s * 0.7,
        outL: -0.5 + c * 0.4,
        outR: 0.5 + c * 0.4,
        lean: s * 0.06,
      };
    }
    case "sleep":
      return REST;
  }
}

export interface Surroundings {
  /** 0 in full day, 1 in full night; 0 indoors. */
  night: number;
  /** Rain is falling on him. */
  rain: boolean;
  /** In the square, where a roof can hide him. */
  outdoors: boolean;
}

export interface Resident {
  group: THREE.Group;
  pose: (dt: number, t: number, pose: Pose, around: Surroundings) => void;
  dispose: () => void;
}

export function createResident(
  essence: string,
  rank: VillageRank,
  still: boolean,
): Resident {
  const wear = ROBES[rank];
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const cube = new THREE.BoxGeometry(1, 1, 1);
  // behind a roof he shows as a dim flat shape in the essence, so he's never lost
  const ghost = new THREE.MeshBasicMaterial({
    color: new THREE.Color(essence).multiplyScalar(0.16),
    depthFunc: THREE.GreaterDepth,
    depthWrite: false,
  });
  const materials: THREE.Material[] = [ghost];
  const ghosts: THREE.Mesh[] = [];

  type V3 = [number, number, number];
  const box = (
    parent: THREE.Object3D,
    size: V3,
    at: V3,
    colour: string,
    { glow = 0, shows = true }: { glow?: number; shows?: boolean } = {},
  ) => {
    const material = glow
      ? new THREE.MeshBasicMaterial({
          color: new THREE.Color(colour).multiplyScalar(glow),
        })
      : new THREE.MeshStandardMaterial({ color: colour, roughness: 0.9 });
    materials.push(material);
    const m = new THREE.Mesh(cube, material);
    m.scale.set(size[0] * U, size[1] * U, size[2] * U);
    m.position.set(at[0] * U, at[1] * U, at[2] * U);
    m.castShadow = m.receiveShadow = !glow;
    m.renderOrder = 2;
    parent.add(m);
    if (shows) {
      const g = new THREE.Mesh(cube, ghost);
      g.scale.copy(m.scale);
      g.position.copy(m.position);
      g.renderOrder = 1; // after the world, before him
      parent.add(g);
      ghosts.push(g);
    }
    return m;
  };
  const joint = (parent: THREE.Object3D, ...at: V3) => {
    const g = new THREE.Group();
    g.position.set(at[0] * U, at[1] * U, at[2] * U);
    parent.add(g);
    return g;
  };

  // --- the body ---
  const leg = (side: number) => {
    const j = joint(body, side * 1.05, 3.2, 0);
    box(j, [1.5, 2.4, 1.8], [0, -1.2, 0], wear.trim);
    box(j, [1.6, 0.9, 2.3], [0, -2.75, 0.2], "#221d1a");
    return j;
  };
  const legL = leg(-1);
  const legR = leg(1);
  const torso = joint(body, 0, 3, 0);
  box(torso, [4.5, 2, 3.1], [0, 0.1, 0], wear.robe);
  box(torso, [4.7, 0.45, 3.3], [0, -1, 0], wear.trim);
  box(torso, [4, 3.6, 2.6], [0, 2.9, 0], wear.robe);
  box(torso, [1, 1.9, 0.2], [0, 3.8, 1.35], wear.under);
  box(torso, [0.45, 2.6, 0.25], [-0.65, 3.4, 1.38], wear.trim);
  box(torso, [0.45, 2.6, 0.25], [0.65, 3.4, 1.38], wear.trim);
  box(torso, [4.3, 0.95, 2.9], [0, 1.4, 0], essence); // the sash
  box(torso, [0.8, 2, 0.25], [0.9, 0.2, 1.62], essence);
  if (rank >= 4) box(torso, [4.4, 5.6, 0.4], [0, 1.6, -1.6], wear.trim); // a cape
  const arm = (side: number) => {
    const j = joint(torso, side * 2.55, 4.4, 0);
    box(j, [1.35, 2.9, 1.9], [0, -1.3, 0], wear.robe);
    box(j, [1.5, 0.4, 2.05], [0, -2.7, 0], wear.trim);
    box(j, [0.9, 0.7, 1], [0, -3.2, 0], SKIN);
    return j;
  };
  const armL = arm(-1);
  const armR = arm(1);
  const head = joint(torso, 0, 4.8, 0);
  box(head, [3.1, 2.9, 2.9], [0, 1.4, 0], SKIN);
  box(head, [3.5, 1, 3.4], [0, 2.95, -0.05], HAIR);
  box(head, [3.5, 3, 0.9], [0, 1.6, -1.35], HAIR);
  box(head, [0.35, 1.8, 1.6], [-1.68, 2, -0.5], HAIR);
  box(head, [0.35, 1.8, 1.6], [1.68, 2, -0.5], HAIR);
  box(head, [1.9, 3.2, 0.6], [0, -0.9, -1.65], HAIR);
  box(head, [1.4, 1.2, 1.4], [0, 3.95, -0.3], HAIR);
  box(head, [2.4, 0.35, 0.35], [0, 3.8, -0.3], rank >= 4 ? "#d6b25a" : essence);
  const eyes = [-0.75, 0.75].map((x) =>
    box(head, [0.5, 0.8, 0.12], [x, 1.35, 1.48], "#1a1512", { shows: false }),
  );

  // --- what he carries ---
  const lamp = (parent: THREE.Object3D, y: number, reach: number) => {
    const l = new THREE.PointLight("#ffb859", 0, reach, 1.5);
    l.position.set(0, y * U, 1.5 * U);
    parent.add(l);
    return l;
  };
  const lantern = joint(armL, 0, -3.4, 0.6);
  box(lantern, [0.15, 1, 0.15], [0, -0.3, 0], WOOD);
  box(lantern, [1.3, 1.5, 1.3], [0, -1.4, 0], FLAME, { glow: 1.7 });
  const lanternLight = lamp(lantern, -1, 4.6);
  // while his hands are busy it stands on the ground beside him
  const setDown = joint(group, 4.6, 0, 2.2);
  box(setDown, [1.3, 1.5, 1.3], [0, 0.9, 0], FLAME, { glow: 1.7 });
  box(setDown, [1.5, 0.3, 1.5], [0, 1.8, 0], WOOD);
  const setDownLight = lamp(setDown, 4, 5);
  const umbrella = joint(torso, 2.3, 2.6, 1.3);
  box(umbrella, [0.25, 8, 0.25], [0, 4, 0], "#6e5a40");
  (
    [
      [9.6, 0.5, 7.2],
      [7.4, 0.5, 7.8],
      [4.8, 0.5, 8.4],
      [1.6, 0.6, 8.9],
    ] as const
  ).forEach(([w, h, y], i) =>
    box(umbrella, [w, h, w], [-1.6, y, -1], i % 2 ? "#a8412f" : "#c4553e", {
      shows: false,
    }),
  );
  const book = joint(torso, 0, 2.6, 2.7);
  box(book, [2.6, 0.3, 1.8], [0, 0, 0], PAPER);
  book.rotation.x = 0.5;
  const bar = joint(torso, 0, 4.6, 1.2);
  box(bar, [11, 0.35, 0.35], [0, 0, 0], "#a39a86");
  for (const s of [-1, 1]) box(bar, [0.7, 3, 3], [s * 4.8, 0, 0], "#242427");
  const quilt = joint(group, 0, 0, 0);
  box(quilt, [6.4, 3.9, 8.2], [0, 1.95, 1.8], essence, { shows: false });
  box(quilt, [6.5, 0.7, 1.1], [0, 3.65, -2.2], PAPER, { shows: false });

  const now: Joints = { ...REST };
  const names = Object.keys(REST) as (keyof Joints)[];
  let blink = 3;
  return {
    group,
    pose(dt, t, pose, { night, rain, outdoors }) {
      const to = { ...joints(pose, t, still) };
      const asleep = pose === "sleep";
      const moving = pose === "walk" || pose === "run";
      const busy = pose === "forms" || pose === "sit";
      const dark = night > 0.55 && !asleep;
      const carried = dark && !busy && pose !== "lift";
      const under = rain && !asleep;
      if (under) {
        to.armR = -1.25;
        to.outR = -0.05;
      }
      if (carried) {
        to.armL = -0.7 + (pose === "walk" ? Math.sin(t * 9) * 0.08 : 0);
        to.outL = -0.12;
      }
      const k = still ? 1 : 1 - Math.exp(-dt * (moving ? 22 : 7));
      for (const n of names) now[n] += (to[n] - now[n]) * k;

      body.rotation.x = asleep ? -Math.PI / 2 : 0;
      body.position.set(0, asleep ? 0.19 : now.drop * U, asleep ? 0.72 : 0);
      legL.rotation.set(now.legL, -now.splay, 0);
      legR.rotation.set(now.legR, now.splay, 0);
      torso.rotation.x = now.lean;
      armL.rotation.set(now.armL, 0, now.outL);
      armR.rotation.set(now.armR, 0, now.outR);
      head.rotation.x = now.nod;

      blink -= dt;
      if (blink < -0.13) blink = 2.5 + ((t * 7) % 3);
      const shut = pose === "sit" || asleep || (blink < 0 && !still);
      for (const e of eyes)
        e.scale.set((shut ? 0.8 : 0.5) * U, (shut ? 0.2 : 0.8) * U, 0.12 * U);

      for (const g of ghosts) g.visible = outdoors;
      lantern.visible = carried;
      lanternLight.intensity = carried ? 2.6 * night : 0;
      setDown.visible = dark && busy;
      setDownLight.intensity = setDown.visible ? 3.4 * night : 0;
      umbrella.visible = under;
      book.visible = pose === "read" || pose === "perch";
      bar.visible = pose === "lift";
      bar.position.y = (4.3 + now.bar * 3.6) * U;
      bar.position.z = (3.1 - now.bar * 2.4) * U;
      quilt.visible = asleep;
    },
    dispose() {
      cube.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
