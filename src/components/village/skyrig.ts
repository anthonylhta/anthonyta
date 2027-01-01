/**
 * The village's living sky: the light, the backdrop, the stars, the rain and the
 * windows, moved to the hour and the weather `lib/villagesky` works out. 13:00 on
 * a clear day is the look the village was first tuned in.
 */
import * as THREE from "three";
import {
  drawnHour,
  sydneySun,
  type SkyLook,
  type SunTimes,
} from "@/lib/villagesky";

interface Light {
  hemi: number;
  hemiColour: THREE.Color;
  sun: number;
  sunColour: THREE.Color;
  top: THREE.Color;
  bottom: THREE.Color;
  /** 0 in full day, 1 in full night. */
  night: number;
  from: THREE.Vector3;
}

/** The light through the drawn day: hour, sky light + colour, sun (or moon) +
 *  colour, backdrop top + bottom, how much it is night. */
type Key = [number, number, string, number, string, string, string, number];
const NIGHT = ["#8fa3cc", 0.6, "#9db6e0", "#090c14", "#10110f", 1] as const;
const KEYS: Key[] = [
  [0, 0.5, ...NIGHT],
  [4.8, 0.5, ...NIGHT],
  [6, 0.75, "#dcbcae", 1.0, "#ffb488", "#191923", "#2c1c15", 0.6],
  [8, 1.0, "#f3e6cc", 1.4, "#ffdcae", "#171613", "#211b14", 0.1],
  [13, 1.05, "#f3e6cc", 1.4, "#ffe2b0", "#151411", "#1b1813", 0],
  [17.5, 1.0, "#f0dcc0", 1.45, "#ffcb8c", "#181411", "#261a11", 0.2],
  [19.6, 0.72, "#d8a892", 1.35, "#ff8a4e", "#1a141d", "#381b10", 0.75],
  [21, 0.5, ...NIGHT],
  [24, 0.5, ...NIGHT],
];

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

function lightAt(hour: number, sun: SunTimes, look: SkyLook): Light {
  const h = drawnHour(hour, sun);
  let i = 0;
  while (i < KEYS.length - 2 && h >= KEYS[i + 1][0]) i++;
  const [a, b] = [KEYS[i], KEYS[i + 1]];
  const k = Math.min(1, Math.max(0, (h - a[0]) / (b[0] - a[0])));
  const mix = (x: string, y: string) =>
    new THREE.Color(x).lerp(new THREE.Color(y), k);
  // the sun stays on the camera's side, so the faces you see are the lit ones
  const p = (h - 5.2) / (20.3 - 5.2);
  const day = p >= 0 && p <= 1;
  const az = day ? 0.15 + p * 1.25 : 0.95;
  const el = day ? 0.24 + Math.sin(p * Math.PI) * 0.72 : 0.9;
  const l: Light = {
    hemi: lerp(a[1], b[1], k),
    hemiColour: mix(a[2], b[2]),
    sun: lerp(a[3], b[3], k),
    sunColour: mix(a[4], b[4]),
    top: mix(a[5], b[5]),
    bottom: mix(a[6], b[6]),
    night: lerp(a[7], b[7], k),
    from: new THREE.Vector3(
      Math.cos(az) * Math.cos(el),
      Math.sin(el),
      Math.sin(az) * Math.cos(el),
    ).multiplyScalar(26),
  };
  if (look !== "clear") {
    const grey = new THREE.Color("#9fb0bd");
    const rain = look === "rain";
    l.sun *= rain ? 0.25 : 0.4;
    l.hemi *= 0.92;
    l.hemiColour.lerp(grey, 0.6);
    l.sunColour.lerp(grey, 0.6);
    l.top.lerp(new THREE.Color("#15191c"), 0.6);
    l.bottom.lerp(new THREE.Color("#1b1e1f"), 0.6);
    l.night = Math.min(1, l.night + (rain ? 0.35 : 0.15));
  }
  return l;
}

export interface SkyParts {
  village: THREE.Scene;
  house: THREE.Scene;
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  pool: THREE.PointLight;
  houseHemi: THREE.HemisphereLight;
  houseSun: THREE.DirectionalLight;
  /** The village's lit windows, and the house's one onto the sky. */
  windows?: THREE.InstancedMesh;
  houseWindow?: THREE.InstancedMesh;
  /** Half the land's width, in world units. */
  half: number;
  /** A seeded 0..1 generator, so the same stars come out every night. */
  random: () => number;
  /** prefers-reduced-motion: the light moves with the hour, the rain hangs still. */
  still: boolean;
}

export interface SkyRig {
  set: (day: string, hour: number, look: SkyLook) => void;
  frame: (dt: number) => void;
  dispose: () => void;
  readonly night: number;
  readonly raining: boolean;
}

const BACK_W = 1024;
const BACK_H = 512;
const STARS = 130;
const DROPS = 420;

export function createSky(p: SkyParts): SkyRig {
  const { random } = p;
  const matrix = new THREE.Matrix4();

  // --- the backdrop: a soft gradient, dithered so it never bands ---
  const canvas = document.createElement("canvas");
  canvas.width = BACK_W;
  canvas.height = BACK_H;
  const backdrop = new THREE.CanvasTexture(canvas);
  backdrop.colorSpace = THREE.SRGBColorSpace;
  p.village.background = backdrop;
  p.house.background = backdrop;
  const noise = Float32Array.from(
    { length: BACK_W * BACK_H },
    () => (random() - 0.5) * 1.6,
  );
  let painted = "";
  const paint = (l: Light) => {
    const id = l.top.getHexString() + l.bottom.getHexString();
    if (id === painted) return;
    const c = canvas.getContext("2d");
    if (!c) return;
    painted = id;
    const image = c.createImageData(BACK_W, BACK_H);
    const a = l.top.clone().convertLinearToSRGB().multiplyScalar(255);
    const b = l.bottom.clone().convertLinearToSRGB().multiplyScalar(255);
    for (let y = 0; y < BACK_H; y++) {
      const k = Math.pow(y / (BACK_H - 1), 1.4);
      const row = [lerp(a.r, b.r, k), lerp(a.g, b.g, k), lerp(a.b, b.b, k)];
      for (let x = 0; x < BACK_W; x++) {
        const at = y * BACK_W + x;
        image.data[at * 4] = row[0] + noise[at];
        image.data[at * 4 + 1] = row[1] + noise[at];
        image.data[at * 4 + 2] = row[2] + noise[at];
        image.data[at * 4 + 3] = 255;
      }
    }
    c.putImageData(image, 0, 0);
    backdrop.needsUpdate = true;
  };

  // --- stars, behind the land as the camera looks at it ---
  const starMat = new THREE.MeshBasicMaterial({
    color: "#cfd8ea",
    transparent: true,
    opacity: 0,
  });
  const stars = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.055, 0.055, 0.055),
    starMat,
    STARS,
  );
  stars.frustumCulled = false;
  stars.renderOrder = -6; // before the mountains, which stand over them
  {
    const toCamera = new THREE.Vector3(
      Math.SQRT1_2 * Math.cos(0.6),
      Math.sin(0.6),
      Math.SQRT1_2 * Math.cos(0.6),
    );
    const right = new THREE.Vector3(1, 0, -1).normalize();
    const up = new THREE.Vector3().crossVectors(toCamera, right);
    for (let i = 0; i < STARS; i++) {
      const a = (random() - 0.5) * 60;
      const b = (random() - 0.35) * 30;
      // none behind the walls: they would sit on the words
      const size = Math.abs(a) < p.half * 1.5 && b > -8 ? 0 : 0.6 + random();
      const at = toCamera
        .clone()
        .multiplyScalar(-60)
        .addScaledVector(right, a)
        .addScaledVector(up, b);
      stars.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(at));
    }
  }
  p.village.add(stars);

  // --- rain over the land ---
  const rain = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.022, 0.5, 0.022),
    new THREE.MeshBasicMaterial({
      color: "#a9bccb",
      transparent: true,
      opacity: 0.4,
    }),
    DROPS,
  );
  rain.frustumCulled = false;
  rain.visible = false;
  p.village.add(rain);
  const drops = Array.from({ length: DROPS }, () => ({
    x: (random() - 0.5) * 2 * p.half,
    y: 0.4 + random() * 10.6,
    z: (random() - 0.5) * 2 * p.half,
    speed: 9 + random() * 4,
  }));
  const fall = (dt: number) => {
    drops.forEach((d, i) => {
      d.y -= d.speed * dt;
      if (d.y < 0.4) d.y += 10.6;
      rain.setMatrixAt(i, matrix.makeTranslation(d.x, d.y, d.z));
    });
    rain.instanceMatrix.needsUpdate = true;
  };
  fall(0);

  // --- the light, easing to wherever the clock has got to ---
  let target = lightAt(13, sydneySun("2026-01-01"), "clear");
  const now = lightAt(13, sydneySun("2026-01-01"), "clear");
  let started = false;
  let raining = false;
  return {
    get night() {
      return now.night;
    },
    get raining() {
      return raining;
    },
    set(day, hour, look) {
      target = lightAt(hour, sydneySun(day), look);
      raining = look === "rain";
      rain.visible = raining;
      starMat.visible = look === "clear";
    },
    frame(dt) {
      // the first light is simply there; after that it eases
      const k = started ? 1 - Math.exp(-dt * 4) : 1;
      started = true;
      now.hemi = lerp(now.hemi, target.hemi, k);
      now.sun = lerp(now.sun, target.sun, k);
      now.night = lerp(now.night, target.night, k);
      now.hemiColour.lerp(target.hemiColour, k);
      now.sunColour.lerp(target.sunColour, k);
      now.top.lerp(target.top, k);
      now.bottom.lerp(target.bottom, k);
      now.from.lerp(target.from, k);
      paint(now);
      const { night } = now;
      p.hemi.intensity = now.hemi;
      p.hemi.color.copy(now.hemiColour);
      p.sun.intensity = now.sun;
      p.sun.color.copy(now.sunColour);
      p.sun.position.copy(now.from);
      p.pool.intensity = 8.4 + night * 14.7;
      p.houseHemi.intensity = 0.95 - night * 0.35;
      p.houseHemi.color.copy(now.hemiColour);
      p.houseSun.intensity = 0.15 + (1 - night) * 1.1;
      p.houseSun.color.copy(now.sunColour);
      if (p.windows)
        (p.windows.material as THREE.MeshBasicMaterial).color.setScalar(
          0.45 + night * 1.15,
        );
      if (p.houseWindow)
        (p.houseWindow.material as THREE.MeshBasicMaterial).color
          .copy(now.hemiColour)
          .multiplyScalar(0.12 + (1 - night) * 1.15);
      starMat.opacity = Math.max(0, night - 0.45) * 1.3;
      if (raining && !p.still) fall(dt);
    },
    dispose: () => backdrop.dispose(),
  };
}
