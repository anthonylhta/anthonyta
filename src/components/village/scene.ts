/**
 * The village scene — the three.js half of /village, loaded only by that page
 * (a dynamic import inside an effect, so `three` never ships in any other bundle).
 *
 * It draws three voxel worlds — the village square, the inside of the house, and
 * the mind shrine's platform (its own module, `./shrine`) —
 * with an isometric orthographic camera, a bloom pass that only the glowing kinds
 * (lanterns, windows, the pool, the array) are bright enough to cross, a small
 * bobbing diamond over everything clickable, and names that fade in near the
 * cursor (hold Alt for all of them). WHAT exists and where it leads is decided in
 * `lib/village`; the React page owns the words, the data and the navigation, and
 * talks to this module only through the handle `createVillageScene` returns.
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import {
  LOOKS,
  VILLAGE_HALF,
  shrinePlaces,
  type Place,
  type ShrineState,
  type VillageRank,
  type VillageWhere,
  type WallLine,
} from "@/lib/village";
import type { Doing, LeftAt } from "@/lib/villagelife";
import { frameDue, seasonOf, type SkyLook } from "@/lib/villagesky";
import {
  SHRINE_BG,
  SHRINE_GAIN,
  buildShrine,
  ringGain,
  type FineVox,
} from "./shrine";
import { VILLAGE_AT, placeRank } from "@/lib/villageplace";
import { createFinish } from "./finish";
import { createMountains } from "./mountains";
import { pieceMesh } from "./piecemesh";
import { YEAR, createSeasons } from "./seasons";
import { SETTINGS } from "./settings";
import { createSky } from "./skyrig";
import { kit, rng, type Glow, type Kit, type Vox } from "./voxels";
import { houseGround, squareGround, type Walk } from "./walk";
import { createWalker, type Stage } from "./walker";

export type Where = VillageWhere;

export interface SceneOptions {
  rank: VillageRank;
  /** The pixel font's CSS family, for the walls and the name tags. */
  fontFamily: string;
  /** prefers-reduced-motion: the scene holds still (no bob, no drift). */
  reducedMotion: boolean;
  /** Where he was left, when this is a way back from a page. */
  leftAt: LeftAt | null;
  /** A place was clicked in the scene, and the figure has walked to it. */
  onPick: (place: Place) => void;
  /** The pointer is over a place, or nothing. */
  onHover: (id: string | null) => void;
  /** The scene finished walking from one world to the other. */
  onWhere: (where: Where) => void;
}

export interface VillageScene {
  setWalls: (left: WallLine[], right: WallLine[]) => void;
  setSignals: (s: { lantern: boolean; steam: boolean }) => void;
  /** The hour and the weather outside: a `YYYY-MM-DD` day, a fractional hour. */
  setSky: (day: string, hour: number, look: SkyLook) => void;
  /** What the figure is doing; null until that is known. */
  setDoing: (d: Doing | null) => void;
  /** What the shrine's platform carries — redrawn whole on every call; `null`
   *  draws it empty (locked, or nothing sealed). */
  setShrine: (s: ShrineState | null) => void;
  /** Highlight a place from outside (the place list), or clear it. */
  highlight: (id: string | null) => void;
  go: (where: Where) => void;
  dispose: () => void;
}

// --- palette ------------------------------------------------------------------------

const V = 0.5; // world units per voxel
const BG = "#0e0d0b";
const MUTED = "#a39a86";
const DOWN = "#e0553f";
const FG = "#e8e2d4";

/** Glow kinds are unlit, their colour pushed past 1.0 so the bloom picks them up. */
const GAIN: Record<string, number> = {
  fire: 2.2,
  lantern: 2.0,
  window: 1.35,
  array: 1.5,
  pool: 1.3,
  mind: 2.0,
  coin: 1.4,
  seal: 1.2,
  paper: 1.0,
  lamp: 1.35,
  screen: 1.3,
  flower: 0,
  ...SHRINE_GAIN,
};

// --- the scene ----------------------------------------------------------------------------

interface Marker {
  id: string;
  mesh: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  base: THREE.Vector3;
  label: HTMLDivElement;
  phase: number;
  scale: number;
  sx: number;
  sy: number;
  w: number;
}

interface World {
  scene: THREE.Scene;
  group: THREE.Group;
  places: readonly Place[];
  look: THREE.Vector3;
  outline: THREE.Box3Helper;
  pickables: THREE.InstancedMesh[];
  glow: Record<string, THREE.InstancedMesh>;
  bounds: Record<string, THREE.Box3>;
  markers: Marker[];
}

/** The corner of a room built of pieces, and its eaves. */
const ROOM = { left: -7.5 * V, back: -6.5 * V, eaves: 8.4 * V };
/** Under a house's floor, where its bit of ground is out in the weather. */
const GROUND_BELOW = -3 * V;
const WALL_H = 18; // voxels
const WALL_PX = 32; // canvas px per voxel

/**
 * Build the scene inside `host` (which it fills) and start drawing. Throws when
 * WebGL is unavailable — the caller falls back to the place list alone.
 */
export function createVillageScene(
  host: HTMLElement,
  opts: SceneOptions,
): VillageScene {
  const look = LOOKS[opts.rank];
  const place = VILLAGE_AT[placeRank(opts.rank)];
  const setting = SETTINGS[placeRank(opts.rank)];
  const font = opts.fontFamily;
  const size = () => ({
    w: Math.max(1, host.clientWidth),
    h: Math.max(1, host.clientHeight),
  });

  // --- renderer + bloom ---
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.display = "block";
  host.append(renderer.domElement);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 300);
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(new THREE.Scene(), camera);
  // only colours pushed past 1.0 (the glow kinds) cross the threshold
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.25, 0.92);
  composer.addPass(renderPass);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // DOM overlays the scene owns: the name tags, the hover tip, the walk fade
  const overlay = document.createElement("div");
  overlay.style.cssText =
    "position:absolute;inset:0;pointer-events:none;overflow:hidden";
  host.append(overlay);
  const fade = document.createElement("div");
  fade.style.cssText = `position:absolute;inset:0;background:${BG};opacity:0;transition:opacity 260ms ease`;
  overlay.append(fade);

  // --- meshes ---
  const cube = new THREE.BoxGeometry(V, V, V);
  const tmpM = new THREE.Matrix4();
  const tmpC = new THREE.Color();
  const instanced = (list: Vox[], material: THREE.Material, cast = true) => {
    const m = new THREE.InstancedMesh(cube, material, list.length);
    list.forEach((v, i) => {
      const s = v.s ?? 1;
      tmpM.makeScale(s, s, s).setPosition(v.x * V, v.y * V, v.z * V);
      m.setMatrixAt(i, tmpM);
      m.setColorAt(i, tmpC.set(v.c));
    });
    m.castShadow = cast;
    m.receiveShadow = true;
    m.userData.list = list;
    return m;
  };

  const makeWorld = (
    places: readonly Place[],
    lookAt: THREE.Vector3,
    bg = BG,
    accent: string = look.essence,
  ): World => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(bg);
    const group = new THREE.Group();
    scene.add(group);
    const outline = new THREE.Box3Helper(new THREE.Box3(), accent);
    outline.visible = false;
    scene.add(outline);
    return {
      scene,
      group,
      places,
      look: lookAt,
      outline,
      pickables: [],
      glow: {},
      bounds: {},
      markers: [],
    };
  };

  const finish = createFinish(V, look.essence);

  /** Turn a kit into instanced meshes: only voxels with an open face are drawn.
   *  `fine` (the shrine's statues and tablets) arrive already culled, at their
   *  own size, and become one more solid mesh. */
  const realise = (world: World, K: Kit, fine: FineVox[] = []) => {
    const visible = [...K.vox.values()].filter((v) =>
      [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
      ].some(([a, b, c]) => !K.has(v.x + a, v.y + b, v.z + c)),
    );
    const solid = instanced(
      visible,
      new THREE.MeshStandardMaterial({ roughness: 0.95 }),
    );
    world.group.add(solid);
    world.pickables.push(solid);
    if (fine.length) {
      const m = instanced(
        fine,
        new THREE.MeshStandardMaterial({ roughness: 0.9 }),
      );
      world.group.add(m);
      world.pickables.push(m);
    }
    const kinds: Record<string, Glow[]> = {};
    for (const g of K.glows) (kinds[g.kind] ??= []).push(g);
    for (const [kind, list] of Object.entries(kinds)) {
      const mat =
        kind === "flower"
          ? new THREE.MeshStandardMaterial({ roughness: 0.8 })
          : new THREE.MeshBasicMaterial();
      if (kind !== "flower") mat.color.setScalar(GAIN[kind] ?? 1);
      const m = instanced(list, mat, kind === "flower");
      m.userData.gain = GAIN[kind] ?? 1;
      world.glow[kind] = m;
      world.group.add(m);
      if (kind !== "flower") world.pickables.push(m);
    }
    const grow = (t: string | null, x: number, y: number, z: number, s = 1) => {
      if (!t) return;
      const b = (world.bounds[t] ??= new THREE.Box3());
      const h = (V * s) / 2;
      b.expandByPoint(new THREE.Vector3(x * V - h, y * V - h, z * V - h));
      b.expandByPoint(new THREE.Vector3(x * V + h, y * V + h, z * V + h));
    };
    K.vox.forEach((v) => grow(v.t, v.x, v.y, v.z));
    K.glows.forEach((g) => grow(g.t, g.x, g.y, g.z, g.s));
    fine.forEach((v) => grow(v.t, v.x, v.y, v.z, v.s));
    if (!K.pieces.length) return;
    const mesh = pieceMesh(K.pieces, V, ROOM, finish.snow);
    world.group.add(mesh);
    world.pickables.push(mesh);
    for (const p of K.pieces)
      for (const s of [-0.5, 0.5])
        grow(p.t, p.x + p.w * s, p.y + p.h * s, p.z + p.d * s, 0);
  };

  const village = makeWorld(place.square, new THREE.Vector3(0, 1.2, 0));
  const house = makeWorld(
    place.house,
    new THREE.Vector3(...setting.view.middle),
  );
  const villageKit = setting.buildSquare(look.essence);
  const houseKit = setting.buildHouse(look.essence);
  realise(village, villageKit);
  realise(house, houseKit);
  // the shrine keeps its flat calm light
  finish.shade(village.pickables[0], villageKit, setting.lamplit);
  finish.shade(house.pickables[0], houseKit, false, GROUND_BELOW);
  if (setting.lamplit) {
    if (village.glow.flower) finish.sway(village.glow.flower);
    if (village.glow.pool) finish.water(village.glow.pool, villageKit);
  }
  const squareWalk = squareGround(villageKit, place.squareArea);
  const houseWalk = houseGround(houseKit, place.houseArea);
  // the shrine: still and calm — a cool light from above, no markers, no names
  const SHRINE_ACCENT = "#9ec3e0";
  const shrine = makeWorld(
    shrinePlaces(null),
    new THREE.Vector3(0, 1.1, 0),
    SHRINE_BG,
    SHRINE_ACCENT,
  );
  let shrineLevel: number | null = null;
  const drawShrine = (state: ShrineState | null) => {
    shrine.group.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.Material | undefined;
      mat?.dispose();
    });
    shrine.group.clear();
    shrine.pickables.length = 0;
    shrine.glow = {};
    shrine.bounds = {};
    shrine.places = shrinePlaces(state);
    shrineLevel = state ? state.level : null;
    const r = rng(31);
    const K = kit(r);
    realise(shrine, K, buildShrine(K, r.next, state));
  };
  drawShrine(null);
  {
    const sHemi = new THREE.HemisphereLight("#cfd9e6", "#15161a", 0.85);
    const moon = new THREE.DirectionalLight("#dfe8f5", 1.25);
    moon.position.set(-8, 22, 10);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    Object.assign(moon.shadow.camera, {
      left: -14,
      right: 14,
      top: 14,
      bottom: -14,
      far: 80,
    });
    moon.shadow.bias = -0.0008;
    shrine.scene.add(sHemi, moon);
  }

  // village light
  const hemi = new THREE.HemisphereLight("#f3e6cc", "#221c14", 1.05);
  const sun = new THREE.DirectionalLight("#ffe2b0", 1.4);
  sun.position.set(12, 20, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -13,
    right: 13,
    top: 13,
    bottom: -13,
    far: 80,
  });
  sun.shadow.bias = -0.0008;
  const poolLight = new THREE.PointLight(look.essence, 10, 13, 1.6);
  poolLight.position.set(0, 1.4, 0);
  village.scene.add(hemi, sun, poolLight);
  const lightSquare = setting.lightSquare(village.scene, {
    middle: poolLight,
    hemi,
    sun,
    panes: village.glow.window,
  });
  const live = setting.addLife?.({
    group: village.group,
    walk: squareWalk,
    voxel: V,
    essence: look.essence,
    still: opts.reducedMotion,
  });
  const mountains = setting.mountains ? createMountains() : null;
  const turnYear = setting.mountains
    ? createSeasons(
        village.scene,
        [village, house].flatMap((w) => [w.pickables[0], w.glow.flower]),
        opts.reducedMotion,
      )
    : null;
  let hour = 13;
  let season = seasonOf("2026-01-01");
  // house light: a dim room, window daylight, the stove and the lamp
  const hHemi = new THREE.HemisphereLight("#f3e6cc", "#221c14", 1.0);
  const hSun = new THREE.DirectionalLight("#cfe0f0", 1.1);
  const lamp = new THREE.PointLight("#ffd27a", 3, 5, 1.6);
  {
    hSun.position.set(-1, 10, 14);
    hSun.castShadow = true;
    hSun.shadow.mapSize.set(2048, 2048);
    Object.assign(hSun.shadow.camera, {
      left: -7,
      right: 7,
      top: 7,
      bottom: -7,
      far: 60,
    });
    hSun.shadow.bias = -0.0008;
    lamp.position.fromArray(setting.lamp).multiplyScalar(V);
    house.scene.add(hHemi, hSun, lamp);
  }
  const stove = new THREE.PointLight("#f5a524", 3, 5, 1.6);
  stove.position.fromArray(setting.stove).multiplyScalar(V);
  house.scene.add(stove);
  const lightHouse = setting.lightHouse(house.scene, hSun);

  const skyRandom = rng(77);
  const sky = createSky({
    village: village.scene,
    house: house.scene,
    hemi,
    sun,
    pool: poolLight,
    houseHemi: hHemi,
    houseSun: hSun,
    windows: village.glow.window,
    houseWindow: house.glow.window,
    half: VILLAGE_HALF * V,
    random: skyRandom.next,
    still: opts.reducedMotion,
  });

  // --- the aperture walls (village only) — an essence grid carrying live words ---
  interface Wall {
    canvas: HTMLCanvasElement;
    tex: THREE.CanvasTexture;
    lines: WallLine[];
    x0: number;
  }
  const H = VILLAGE_HALF;
  const wallLen = 2 * H * V;
  const wallH = WALL_H * V;
  const edge = -H * V - V / 2;
  const ink = (tone: WallLine["tone"]) =>
    tone === "muted"
      ? MUTED
      : tone === "down"
        ? DOWN
        : tone === "fg"
          ? FG
          : look.essence;
  const paint = (w: Wall) => {
    const x = w.canvas.getContext("2d");
    if (!x) return;
    const W = w.canvas.width;
    const Hh = w.canvas.height;
    const px = WALL_PX;
    x.clearRect(0, 0, W, Hh);
    x.fillStyle = look.essence + "0b";
    x.fillRect(0, 0, W, Hh);
    x.strokeStyle = look.essence + "30";
    x.lineWidth = 1;
    for (let i = 1; i < W / px; i++) {
      x.beginPath();
      x.moveTo(i * px + 0.5, 0);
      x.lineTo(i * px + 0.5, Hh);
      x.stroke();
    }
    for (let j = 1; j < WALL_H; j++) {
      x.beginPath();
      x.moveTo(0, j * px + 0.5);
      x.lineTo(W, j * px + 0.5);
      x.stroke();
    }
    x.strokeStyle = look.essence + "bb";
    x.lineWidth = 6;
    x.strokeRect(3, 3, W - 6, Hh - 6);
    x.textBaseline = "top";
    let y = px * 1.2;
    const x0 = Math.max(px * 1.2, W * w.x0);
    const max = W - x0 - px * 1.2;
    for (const line of w.lines) {
      x.font = `${line.size}px ${font}`;
      x.fillStyle = ink(line.tone);
      x.globalAlpha = line.alpha ?? 0.87;
      // too long for the wall → cut with an ellipsis
      let t = line.text;
      if (x.measureText(t).width > max) {
        while (t.length && x.measureText(`${t}…`).width > max)
          t = t.slice(0, -1);
        t += "…";
      }
      x.fillText(t, x0, y);
      y += line.size * 1.08;
    }
    x.globalAlpha = 1;
    w.tex.needsUpdate = true;
  };
  const makeWall = (x0: number): { wall: Wall; mesh: THREE.Mesh } => {
    const canvas = document.createElement("canvas");
    canvas.width = 2 * H * WALL_PX;
    canvas.height = WALL_H * WALL_PX;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const wall: Wall = { canvas, tex, lines: [], x0 };
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(wallLen, wallH),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    return { wall, mesh };
  };
  // the left wall carries the agenda (nothing stands in front of it); the right
  // wall's words start past the library pagoda that rises in front of its left end
  const left = makeWall(0);
  const right = makeWall(0.36);
  left.mesh.rotation.y = Math.PI / 2;
  left.mesh.position.set(edge, V / 2 + wallH / 2, -V / 2);
  right.mesh.position.set(-V / 2, V / 2 + wallH / 2, edge);
  village.group.add(left.mesh, right.mesh);

  // --- markers + name tags ---
  const markerGeo = new THREE.OctahedronGeometry(0.2, 0);
  const buildMarkers = (world: World) => {
    world.places.forEach((p, i) => {
      const b = world.bounds[p.id];
      if (!b) return;
      const base = b.getCenter(new THREE.Vector3());
      base.y = b.max.y + 0.6;
      const colour = new THREE.Color(look.essence).multiplyScalar(1.25);
      const mesh = new THREE.Mesh(
        markerGeo,
        new THREE.MeshBasicMaterial({
          color: colour,
          transparent: true,
          opacity: 0.55,
        }),
      );
      mesh.position.copy(base);
      world.scene.add(mesh);
      const label = document.createElement("div");
      label.textContent = p.name;
      label.style.cssText = `position:absolute;left:0;top:0;font:17px/1 ${font};color:${look.essence};text-shadow:0 0 3px #000,0 0 6px #000;white-space:nowrap;opacity:0;transition:opacity 400ms ease`;
      overlay.append(label);
      world.markers.push({
        id: p.id,
        mesh,
        base,
        label,
        phase: i * 0.9,
        scale: 1,
        sx: 0,
        sy: 0,
        w: 0,
      });
    });
  };
  buildMarkers(village);
  buildMarkers(house);

  // hover tip
  const tip = document.createElement("div");
  tip.style.cssText = `position:absolute;padding:6px 10px;border:1px solid #2a2519;border-left:2px solid ${look.essence};background:rgba(14,13,11,0.92);opacity:0;transition:opacity 120ms;white-space:nowrap;font-size:12px;color:${FG}`;
  overlay.append(tip);

  // the shrine's dust: very slow, very faint
  const dust: THREE.Mesh[] = [];
  for (let i = 0; i < 36; i++) {
    const d = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.05, 0.05),
      new THREE.MeshBasicMaterial({
        color: "#7f8a9c",
        transparent: true,
        opacity: 0.5,
      }),
    );
    const r = rng(101 + i);
    d.userData = {
      r: 4 + r.next() * 10,
      a: r.next() * Math.PI * 2,
      y: -2 + r.next() * 12,
      s: 0.02 + r.next() * 0.04,
    };
    dust.push(d);
    shrine.scene.add(d);
  }

  // --- moving bits: chimney smoke, kitchen steam, motes over the gu house ---
  const smoke: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>[] = [];
  const steam: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>[] = [];
  const motes: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Mesh(
      new THREE.BoxGeometry(V * 0.5, V * 0.5, V * 0.5),
      new THREE.MeshBasicMaterial({
        color: MUTED,
        transparent: true,
        opacity: 0,
      }),
    );
    s.userData.phase = i / 5;
    smoke.push(s);
    village.scene.add(s);
    const st = new THREE.Mesh(
      new THREE.BoxGeometry(V * 0.4, V * 0.4, V * 0.4),
      new THREE.MeshBasicMaterial({
        color: "#d8d2c4",
        transparent: true,
        opacity: 0,
      }),
    );
    st.userData.phase = i / 5;
    steam.push(st);
    house.scene.add(st);
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(V * 0.25, V * 0.25, V * 0.25),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color("#b7dcb4").multiplyScalar(1.6),
      }),
    );
    m.userData.phase = i * 1.26;
    motes.push(m);
    village.scene.add(m);
  }

  // --- camera ---
  let current = village;
  const frame = () => {
    const { w, h } = size();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloom.resolution.set(w, h);
    const a = w / h;
    const f0 =
      current === village ? 23.5 : current === shrine ? 13 : setting.view.tall;
    // the title card sits above the scene: widen a touch and slide the scene
    // down under it
    // a phone fits the land's width instead: nothing is cut off at the sides
    const wide =
      current === village ? 18.6 : current === shrine ? 14 : setting.view.wide;
    const narrow = f0 * 1.14 * a < wide;
    const f = narrow ? wide / a : f0 * 1.14;
    const s = f * (narrow ? 0.03 : 0.075);
    Object.assign(camera, {
      left: (-f * a) / 2,
      right: (f * a) / 2,
      top: f / 2 + s,
      bottom: -f / 2 + s,
    });
    camera.updateProjectionMatrix();
  };
  frame();
  renderPass.scene = village.scene;
  const ro = new ResizeObserver(frame);
  ro.observe(host);

  // --- state the loop reads ---
  let hovered: string | null = null;
  let switching = false;
  let zoomTarget = 1;
  let lantern = false;
  let steaming = false;
  let showAll = false;
  let lastActive = -1e9;
  /** The last time anything was touched — the scene slows down after it. */
  let lastTouch = performance.now();
  let lastFrame = 0;
  const touch = () => (lastTouch = performance.now());
  const cursor = { x: -1e4, y: -1e4 };
  const tilt = { x: 0, y: 0 };

  const setHover = (id: string | null, at: { x: number; y: number } | null) => {
    if (id !== hovered) opts.onHover(id);
    hovered = id;
    renderer.domElement.style.cursor = id ? "pointer" : "default";
    const w = current;
    const b = id ? w.bounds[id] : undefined;
    if (!id || !b) {
      w.outline.visible = false;
      tip.style.opacity = "0";
      return;
    }
    w.outline.box.copy(b).expandByScalar(0.08);
    w.outline.box.min.y += w.group.position.y;
    w.outline.box.max.y += w.group.position.y;
    w.outline.visible = true;
    const p = w.places.find((q) => q.id === id);
    if (!p) return;
    tip.replaceChildren();
    const name = document.createElement("b");
    name.textContent = p.name;
    const hint = document.createElement("span");
    hint.textContent = ` ${p.hint}`;
    hint.style.color = w === shrine ? MUTED : look.essence;
    // a method page is a sentence or two: let it wrap under the name
    const long = p.hint.length > 48;
    if (long) hint.style.display = "block";
    tip.style.whiteSpace = long ? "normal" : "nowrap";
    tip.style.maxWidth = long ? "440px" : "none";
    tip.style.borderLeftColor = w === shrine ? SHRINE_ACCENT : look.essence;
    tip.append(name, hint);
    tip.style.opacity = "1";
    let x: number;
    let y: number;
    if (at) {
      x = at.x + 16;
      y = at.y + 12;
    } else {
      const c = b.getCenter(new THREE.Vector3());
      c.y = b.max.y;
      const v = c.project(camera);
      const { w: sw, h: sh } = size();
      x = ((v.x + 1) / 2) * sw + 12;
      y = ((1 - v.y) / 2) * sh - 36;
    }
    tip.style.transform = `translate(${x}px, ${y}px)`;
  };

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const local = (ev: PointerEvent | MouseEvent) => {
    const r = renderer.domElement.getBoundingClientRect();
    return {
      x: ev.clientX - r.left,
      y: ev.clientY - r.top,
      w: r.width,
      h: r.height,
    };
  };
  const voxAt = (ev: PointerEvent | MouseEvent): Vox | null => {
    const p = local(ev);
    ndc.set((p.x / p.w) * 2 - 1, -(p.y / p.h) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(current.pickables, false)[0];
    if (!hit || hit.instanceId === undefined) return null;
    const list = (hit.object as THREE.InstancedMesh).userData.list as Vox[];
    return list[hit.instanceId] ?? null;
  };
  const pickAt = (ev: PointerEvent | MouseEvent) => voxAt(ev)?.t ?? null;

  // --- the figure ---
  const stage = (): Stage => {
    const { scene, group, places, bounds } = current;
    const where: Where =
      current === house ? "house" : current === shrine ? "shrine" : "village";
    const walk: Walk | null =
      where === "house" ? houseWalk : where === "shrine" ? null : squareWalk;
    return { where, scene, group, places, bounds, walk };
  };
  const walker = createWalker({
    place,
    rank: opts.rank,
    essence: look.essence,
    voxel: V,
    still: opts.reducedMotion,
    stage,
    onArrive: opts.onPick,
  });
  let nearby: string | null = null;
  /** The name of the place he's standing at says which key opens it. */
  const nameNearby = () => {
    if (walker.nearby === nearby) return;
    nearby = walker.nearby;
    for (const world of [village, house])
      for (const m of world.markers) {
        const p = world.places.find((q) => q.id === m.id);
        if (!p) continue;
        m.label.textContent = m.id === nearby ? `${p.name} · E` : p.name;
        m.w = 0;
      }
  };
  let homeDark: boolean | null = null;
  /** Nobody up at home: its windows and the bedside lamp go out. */
  const dimHome = () => {
    if (walker.homeDark === homeDark) return;
    homeDark = walker.homeDark;
    const panes = village.glow.window;
    if (panes) {
      (panes.userData.list as Glow[]).forEach((v, i) =>
        panes.setColorAt(
          i,
          tmpC.set(v.c).multiplyScalar(homeDark && v.t === "house" ? 0.12 : 1),
        ),
      );
      if (panes.instanceColor) panes.instanceColor.needsUpdate = true;
    }
    lamp.intensity = homeDark ? 0.15 : 3;
    if (house.glow.lamp)
      (house.glow.lamp.material as THREE.MeshBasicMaterial).color.setScalar(
        homeDark ? 0.12 : GAIN.lamp,
      );
  };

  const go = (where: Where) => {
    const target =
      where === "house" ? house : where === "shrine" ? shrine : village;
    if (switching || current === target) return;
    touch();
    switching = true;
    setHover(null, null);
    zoomTarget = 1.6;
    fade.style.opacity = "1";
    window.setTimeout(() => {
      const from = stage().where;
      current = target;
      renderPass.scene = current.scene;
      camera.zoom = 1.25;
      zoomTarget = 1;
      frame();
      fade.style.opacity = "0";
      switching = false;
      walker.enter(from);
      opts.onWhere(where);
    }, 280);
  };

  // --- input ---
  const onMove = (ev: PointerEvent) => {
    lastActive = performance.now();
    touch();
    const p = local(ev);
    cursor.x = p.x;
    cursor.y = p.y;
    tilt.x = p.x / p.w - 0.5;
    tilt.y = p.y / p.h - 0.5;
    if (!switching) setHover(pickAt(ev), p);
  };
  const onLeave = () => setHover(null, null);
  const onClick = (ev: MouseEvent) => {
    if (switching) return;
    touch();
    const v = voxAt(ev);
    const p = v?.t ? current.places.find((q) => q.id === v.t) : undefined;
    if (p) walker.visit(p);
    else if (v) walker.strollTo([v.x, v.z]);
  };
  // hold Alt to see every name at once
  const onKeyDown = (e: KeyboardEvent) => {
    touch();
    if (!switching) walker.key(e, true);
    if (e.key === "Alt") {
      e.preventDefault();
      showAll = true;
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    walker.key(e, false);
    if (e.key === "Alt") showAll = false;
  };
  const onBlur = () => {
    showAll = false;
    walker.dropKeys();
  };
  renderer.domElement.addEventListener("pointermove", onMove);
  renderer.domElement.addEventListener("pointerleave", onLeave);
  renderer.domElement.addEventListener("click", onClick);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);

  // --- the loop ---
  const clock = new THREE.Clock();
  let t = 0;
  const tick = () => {
    const dt = Math.min(clock.getDelta(), 0.05);
    t += opts.reducedMotion ? 0 : dt;
    const w = current;
    const ang = Math.PI / 4 + Math.sin(t * 0.06) * 0.1 + tilt.x * 0.07;
    const el = 0.6 - tilt.y * 0.05;
    camera.position.set(
      w.look.x + Math.sin(ang) * Math.cos(el) * 70,
      w.look.y + Math.sin(el) * 70,
      w.look.z + Math.cos(ang) * Math.cos(el) * 70,
    );
    camera.lookAt(w.look);
    camera.zoom += (zoomTarget - camera.zoom) * 0.12;
    camera.updateProjectionMatrix();
    village.group.position.y = Math.sin(t * 0.5) * 0.08;
    shrine.group.position.y = Math.sin(t * 0.35) * 0.1;

    sky.frame(dt);
    if (!switching)
      walker.frame(dt, t, { night: sky.night, rain: sky.raining });
    nameNearby();
    dimHome();
    const snow = turnYear && YEAR[season].snow ? 1 : 0;
    const moment = { camera, night: sky.night, t, dark: !!homeDark, snow };
    turnYear?.({ season, t, night: sky.night, rain: sky.raining });
    if (w !== shrine) {
      mountains?.show(w.scene, w === house ? 1.2 : 0);
      mountains?.frame({ ...moment, sun: sun.color });
    }
    lightSquare(moment);
    lightHouse(moment);
    finish.frame(moment);
    if (w === village)
      live?.({ dt, t, hour, night: sky.night, rain: sky.raining, season });
    const g = w.glow;
    if (g.fall) {
      // the falls: a ripple running down each column
      const list = g.fall.userData.list as Vox[];
      list.forEach((v, i) =>
        g.fall.setColorAt(
          i,
          tmpC
            .set(v.c)
            .multiplyScalar(
              (0.86 + 0.16 * Math.sin(t * 6 + v.y * 1.3 + (v.x - v.z) * 1.9)) *
                (1.05 - sky.night * 0.3),
            ),
        ),
      );
      if (g.fall.instanceColor) g.fall.instanceColor.needsUpdate = true;
    }
    if (g.array)
      (g.array.material as THREE.MeshBasicMaterial).color.setScalar(
        GAIN.array * (0.7 + 0.3 * Math.sin(t * 1.2)),
      );
    if (g.fire) {
      const list = g.fire.userData.list as Glow[];
      list.forEach((v, i) => {
        const k =
          0.85 + Math.sin(t * 13 + i * 2) * 0.12 + Math.sin(t * 7.3 + i) * 0.08;
        tmpM
          .makeScale(v.s, v.s * k, v.s)
          .setPosition(v.x * V, v.y * V + (k - 1) * V * 0.3, v.z * V);
        g.fire.setMatrixAt(i, tmpM);
      });
      g.fire.instanceMatrix.needsUpdate = true;
      stove.intensity = 3 * (0.85 + Math.sin(t * 11) * 0.1);
    }
    // the needs-doing lantern (the house's door in the village, the board's pin inside)
    if (g.lantern) {
      const list = g.lantern.userData.list as Glow[];
      list.forEach((v, i) => {
        const isTodo = v.t === "house" || v.t === "todo";
        // the street lamps (untagged) come on with the dark
        const on = isTodo ? lantern : v.t !== null || sky.night > 0.4;
        g.lantern.setColorAt(
          i,
          tmpC
            .set(v.c)
            .multiplyScalar(
              on ? 1 + (isTodo ? Math.sin(t * 4) * 0.15 : 0) : 0.15,
            ),
        );
      });
      if (g.lantern.instanceColor) g.lantern.instanceColor.needsUpdate = true;
    }
    if (g.mind)
      (g.mind.material as THREE.MeshBasicMaterial).color.setScalar(
        GAIN.mind * (0.75 + 0.25 * Math.sin(t * 0.9)),
      );
    // the shrine: the circle breathes at its level's brightness, the cracks glow
    if (w === shrine) {
      if (g.ring)
        (g.ring.material as THREE.MeshBasicMaterial).color.setScalar(
          ringGain(shrineLevel) * (0.85 + 0.15 * Math.sin(t * 0.6)),
        );
      if (g.crack)
        (g.crack.material as THREE.MeshBasicMaterial).color.setScalar(
          GAIN.crack * (0.8 + 0.2 * Math.sin(t * 0.9)),
        );
      dust.forEach((d) => {
        const u = d.userData;
        u.a += u.s * dt * 0.3;
        d.position.set(
          Math.cos(u.a) * u.r,
          u.y + Math.sin(t * 0.2 + u.r) * 0.3,
          Math.sin(u.a) * u.r,
        );
      });
    }

    smoke.forEach((s) => {
      const k = (s.userData.phase + t * 0.15) % 1;
      s.position.set(
        setting.chimney[0] * V + Math.sin(k * 4 + s.userData.phase * 9) * 0.2,
        village.group.position.y + setting.chimney[1] * V + k * 3,
        setting.chimney[2] * V,
      );
      s.material.opacity = Math.sin(k * Math.PI) * 0.35;
      s.scale.setScalar(0.6 + k * 1.4);
    });
    steam.forEach((s) => {
      const k = (s.userData.phase + t * 0.22) % 1;
      s.position.set(
        setting.pot[0] * V + Math.sin(k * 5 + s.userData.phase * 9) * 0.1,
        setting.pot[1] * V + k * 2,
        setting.pot[2] * V,
      );
      s.material.opacity = steaming ? Math.sin(k * Math.PI) * 0.45 : 0;
    });
    motes.forEach((m) => {
      const ph = m.userData.phase + t * 0.7;
      m.position.set(
        8.5 * V + Math.cos(ph) * 1.4,
        village.group.position.y + 2.4 + Math.sin(ph * 1.7) * 0.4,
        -6.5 * V + Math.sin(ph) * 1.0,
      );
    });

    // markers bob; names show only while the pointer is active, by nearness
    const { w: sw, h: sh } = size();
    const active = performance.now() - lastActive < 2800;
    for (const world of [village, house]) {
      const here = world === current && !switching;
      for (const m of world.markers) {
        const hot = here && hovered === m.id;
        m.scale += ((hot ? 1.6 : 1) - m.scale) * 0.15;
        m.mesh.scale.setScalar(m.scale);
        m.mesh.position.set(
          m.base.x,
          m.base.y +
            world.group.position.y +
            Math.sin(t * 1.8 + m.phase) * 0.09,
          m.base.z,
        );
        m.mesh.rotation.y = t * 0.8 + m.phase;
        m.mesh.material.opacity = hot ? 1 : 0.55;
        if (!here) {
          m.label.style.opacity = "0";
          continue;
        }
        const v = m.mesh.position.clone();
        v.y += 0.35;
        v.project(camera);
        m.sx = ((v.x + 1) / 2) * sw;
        m.sy = ((1 - v.y) / 2) * sh;
        // full within ~70px of the cursor, gone past ~160px
        const near = Math.max(
          0,
          Math.min(
            1,
            1 - (Math.hypot(m.sx - cursor.x, m.sy - cursor.y) - 70) / 90,
          ),
        );
        m.label.style.opacity = String(
          m.id === nearby
            ? 1
            : hot
              ? 0
              : showAll
                ? 0.9
                : active
                  ? 0.9 * near
                  : 0,
        );
      }
    }
    // keep tags from overlapping: walk them bottom-up, lift any that collide
    const placed: { x: number; y: number; w: number }[] = [];
    for (const m of [...current.markers].sort((a, b) => b.sy - a.sy)) {
      if (!m.w) m.w = m.label.offsetWidth || 80;
      let y = m.sy;
      for (let pass = 0; pass < 6; pass++) {
        const hit = placed.find(
          (o) =>
            Math.abs(o.x - m.sx) < (o.w + m.w) / 2 + 6 &&
            Math.abs(o.y - y) < 17,
        );
        if (!hit) break;
        y = hit.y - 18;
      }
      placed.push({ x: m.sx, y, w: m.w });
      m.label.style.transform = `translate(${m.sx}px, ${y}px) translate(-50%, -100%)`;
    }
    composer.render();
  };
  // the app stays open all day: nothing is drawn while the window is hidden, and
  // an untouched scene runs at about half speed
  const paced = () => {
    const now = performance.now();
    if (!frameDue(now, lastFrame, lastTouch)) return;
    lastFrame = now;
    tick();
  };
  const run = () => renderer.setAnimationLoop(document.hidden ? null : paced);
  const onVisibility = () => {
    clock.getDelta();
    run();
  };
  document.addEventListener("visibilitychange", onVisibility);
  if (opts.leftAt) {
    if (opts.leftAt.where === "house") {
      current = house;
      renderPass.scene = house.scene;
      frame();
      walker.enter(null);
      opts.onWhere("house");
    }
    walker.leftAt(opts.leftAt.id);
  }
  run();

  return {
    setWalls(l, r) {
      left.wall.lines = l;
      right.wall.lines = r;
      paint(left.wall);
      paint(right.wall);
    },
    setShrine(s) {
      drawShrine(s);
      if (current === shrine) setHover(null, null);
      walker.setPlatform(s && { open: s.open });
    },
    setSignals(s) {
      lantern = s.lantern;
      steaming = s.steam;
    },
    setSky(day, h, weather) {
      hour = h;
      season = seasonOf(day);
      sky.set(day, h, weather);
    },
    setDoing: walker.setDoing,
    highlight(id) {
      touch();
      if (!switching) setHover(id, null);
    },
    go,
    dispose() {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      for (const world of [village, house, shrine])
        world.scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          const mat = mesh.material as
            | THREE.Material
            | THREE.Material[]
            | undefined;
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else mat?.dispose();
        });
      walker.dispose();
      sky.dispose();
      finish.dispose();
      left.wall.tex.dispose();
      right.wall.tex.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      overlay.remove();
    },
  };
}
