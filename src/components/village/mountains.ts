/**
 * The mountains round Gu Yue and the cloud they stand in: one picture behind
 * everything and a few wisps before the cliff's foot, both square to the camera and
 * drawn in blocks. The village's words and list have to stay readable over it, so it
 * is low behind the walls and dim at every hour.
 */
import * as THREE from "three";

export interface MountainMoment {
  camera: THREE.Camera;
  t: number;
  /** 0 in full day, 1 in full night. */
  night: number;
  /** The sun's (or moon's) colour now. */
  sun: THREE.Color;
  /** 1 in the cold season. */
  snow: number;
}

export interface Mountains {
  /** Stand them in a scene; `drop` lowers the wisps, for a place seen closer up. */
  show: (scene: THREE.Scene, drop: number) => void;
  frame: (m: MountainMoment) => void;
}

/** How far along the camera's line each picture hangs: the camera is 70 out. */
const BEHIND = 122;
const BEFORE = 52;

/** Each range from the back to the front: its peaks as [across, height, half-width]
 *  in world units. The two villages' lights sit on the front two. */
const RANGES: readonly (readonly (readonly [number, number, number])[])[] = [
  [
    [-15, 15.5, 8],
    [4.5, 9, 8],
    [20.5, 17, 7.5],
    [-27, 13, 8],
    [31, 12, 7],
  ],
  [
    [-20.5, 15, 6.5],
    [14.5, 13.5, 5.5],
    [-10, 8, 5.5],
    [26, 13, 6.5],
  ],
  [
    [-14, 9, 5.2],
    [18.5, 9.5, 5.6],
    [-24, 10, 6],
    [29, 8, 6],
  ],
  [
    [-19, 5, 5],
    [13.5, 4.6, 4.4],
    [23, 6, 5],
    [-28, 6, 5],
  ],
];

const float = (n: number) => n.toFixed(2);
const PEAKS = RANGES.map(
  (peaks, i) =>
    `  if (i == ${i}) { ${peaks
      .map((p) => `h = max(h, peak(x, ${p.map(float).join(", ")}));`)
      .join(" ")} }`,
).join("\n");

const VERTEX = `
varying vec2 vP;
void main() {
  vP = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SHARED = `
varying vec2 vP;
uniform float uT, uPan, uNight, uSnow, uDrop;
uniform vec3 uHaze, uNear, uCap;
float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n1(float x) {
  float i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(h1(i), h1(i + 1.0), f);
}
float n2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
}
float fog(vec2 p) { return n2(p) * 0.55 + n2(p * 2.1 + 7.3) * 0.3 + n2(p * 4.3 + 1.7) * 0.15; }
vec3 cloud(float m) { return uHaze * mix(1.35, 2.5, uNight) * m; }`;

const BACK = `${SHARED}
float peak(float x, float at, float tall, float wide) {
  float d = abs(x - at) / wide;
  return tall * (1.0 - smoothstep(0.0, 1.0, d) * 0.62 - d * 0.38);
}
float range(int i, float x) {
  float rough = (n1(x * 0.55 + float(i) * 9.0) - 0.5) * 2.2 + (n1(x * 1.7 + float(i) * 5.0) - 0.5) * 0.9;
  float h = -30.0;
${PEAKS}
  return h + rough - 7.6;
}
void main() {
  vec3 col = uHaze * 0.5;
  float a = smoothstep(9.0, -7.0, vP.y) * 0.5;
  for (int i = 0; i < ${RANGES.length}; i++) {
    float f = float(i), block = 0.26 + f * 0.03;
    // the far ranges slide more as the camera sways
    vec2 p = vec2(vP.x + uPan * (4.0 - f) * 3.0, vP.y) / block;
    vec2 c = (floor(p) + 0.5) * block;
    float top = floor(range(i, c.x) / block) * block, inside = step(c.y, top);
    vec3 rock = mix(uNear, uHaze, 0.82 - f * 0.22) * (0.93 + h2(c + f) * 0.14);
    float snowline = top - max(0.0, top + 2.5 - f) * (0.12 + 0.5 * n1(c.x * 1.1 + f * 3.0));
    rock = mix(rock, mix(uCap, uHaze, 0.55 - f * 0.12), step(snowline, c.y) * uSnow * 0.8);
    rock *= mix(1.0, 1.22, step(top - block, c.y));
    if (f > 1.5) {
      // windows of the other villages, clustered under three of the peaks
      float near = min(min(abs(c.x - 17.6), abs(c.x - 13.2)), abs(c.x + 14.5));
      float lit = step(0.93, h2(floor(p) + 3.1)) * inside * step(near, 1.9) * step(abs(c.y + 3.4 + (f - 2.0) * 1.4), 1.0);
      vec2 q = abs(fract(p) - 0.5);
      rock = mix(rock, vec3(1.25, 0.72, 0.28) * (0.2 + uNight), lit * step(max(q.x, q.y), 0.3) * (0.25 + 0.75 * uNight));
    }
    float m = fog(vec2(c.x * 0.1 - uT * 0.05 * (1.0 + f * 0.5), c.y * 0.26 + f * 11.0));
    float veil = floor(clamp((m * 10.0 - 2.4 - (c.y + 6.4 + f * 0.9)) / 4.5, 0.0, 1.0) * 7.0) / 7.0;
    col = mix(mix(col, rock, inside), cloud(0.7 + 0.75 * m + 0.1 * f), veil * 0.8);
    a = max(max(a, inside), veil * 0.9);
  }
  gl_FragColor = vec4(col, a);
}`;

const FRONT = `${SHARED}
void main() {
  vec2 c = (floor(vec2(vP.x - uPan * 2.0, vP.y) / 0.3) + 0.5) * 0.3;
  float m = fog(vec2(c.x * 0.13 - uT * 0.075, c.y * 0.3 - uT * 0.01));
  float v = smoothstep(0.0, 1.0, clamp((m * 11.0 - 5.2 - (c.y + 7.9 + uDrop)) / 5.0, 0.0, 1.0));
  v = floor(v * 14.0 + h2(c) * 0.9) / 14.0;
  if (v <= 0.0) discard;
  gl_FragColor = vec4(cloud(0.85 + m * 0.75), min(v, 1.0) * 0.72);
}`;

const DAY = {
  haze: new THREE.Color("#46524f"),
  near: new THREE.Color("#26332c"),
  cap: new THREE.Color("#8e9aa6"),
};
const NIGHT = {
  haze: new THREE.Color("#232c42"),
  near: new THREE.Color("#101820"),
  cap: new THREE.Color("#4a5a7c"),
};
const LOW_SUN = new THREE.Color("#5a3f40");

export function createMountains(): Mountains {
  const u = {
    uT: { value: 0 },
    uPan: { value: 0 },
    uNight: { value: 0 },
    uSnow: { value: 0 },
    uDrop: { value: 0 },
    uHaze: { value: new THREE.Color() },
    uNear: { value: new THREE.Color() },
    uCap: { value: new THREE.Color() },
  };
  const hang = (fragmentShader: string, order: number) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(90, 70),
      new THREE.ShaderMaterial({
        uniforms: u,
        vertexShader: VERTEX,
        fragmentShader,
        transparent: true,
        depthWrite: false,
      }),
    );
    mesh.renderOrder = order;
    mesh.frustumCulled = false;
    return mesh;
  };
  // over the stars, under everything else that is see-through
  const back = hang(BACK, -5);
  const front = hang(FRONT, 20);
  const ahead = new THREE.Vector3();
  return {
    show(scene, drop) {
      if (back.parent !== scene) scene.add(back, front);
      u.uDrop.value = drop;
    },
    frame({ camera, t, night, sun, snow }) {
      camera.getWorldDirection(ahead);
      for (const [mesh, far] of [
        [back, BEHIND],
        [front, BEFORE],
      ] as const) {
        mesh.quaternion.copy(camera.quaternion);
        mesh.position.copy(camera.position).addScaledVector(ahead, far);
      }
      u.uT.value = t;
      u.uNight.value = night;
      u.uSnow.value = snow;
      u.uPan.value = Math.atan2(-ahead.x, -ahead.z) - Math.PI / 4;
      // the cloud takes the colour of a low sun, and lets go of it by full night
      const warm = Math.max(0, sun.r - sun.b) * Math.min(1, 0.35 + night * 0.9);
      const dusk = Math.min(0.6, warm * 0.7) * Math.min(1, (1 - night) * 10);
      u.uHaze.value.copy(DAY.haze).lerp(NIGHT.haze, night).lerp(LOW_SUN, dusk);
      u.uNear.value.copy(DAY.near).lerp(NIGHT.near, night);
      u.uCap.value.copy(DAY.cap).lerp(NIGHT.cap, night);
    },
  };
}
