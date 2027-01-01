/**
 * The finish on the blocks: soft shade in the corners and a thin lit edge on every
 * place, and where a place asks for it the lamps' light on the walls round them,
 * water with the lamps mirrored in it, and foliage that sways. The shading itself
 * is worked out once by `./bake`; this hands it to the materials.
 */
import * as THREE from "three";
import { CELLS, bake, type BakedLamp } from "./bake";
import type { Glow, Kit, Vox } from "./voxels";

export interface FinishMoment {
  camera: THREE.Camera;
  t: number;
  /** 0 in full day, 1 in full night. */
  night: number;
  /** Nobody is up at home: its lamps are out. */
  dark: boolean;
  /** 1 when snow lies. */
  snow: number;
}

/** Whether snow lies (0 or 1), and its colour. */
export interface SnowUniforms {
  uSnow: { value: number };
  uWhite: { value: THREE.Color };
}

export interface Finish {
  /** Shade a place's solid cubes; `lit` has its lamps light them too. Snow lies
   *  on open tops up to `snowTo` (world units): a room has none on its floor. */
  shade: (
    cubes: THREE.InstancedMesh,
    K: Kit,
    lit: boolean,
    snowTo?: number,
  ) => void;
  /** Let the pieces that carry a `sway` move in the wind. */
  sway: (pieces: THREE.InstancedMesh) => void;
  /** For the materials this doesn't patch itself. */
  snow: SnowUniforms;
  water: (pool: THREE.InstancedMesh, K: Kit) => void;
  frame: (m: FinishMoment) => void;
  dispose: () => void;
}

/** Texels across the shading table: whole cubes only. */
const WIDTH = CELLS * 42;

/** How each glowing kind lights what's round it: its colour (or its own, or the
 *  rank's), brightness and reach in voxels. */
const LAMPS: Record<
  string,
  { colour?: string; essence?: boolean; power: number; reach: number }
> = {
  window: { colour: "#ffb054", power: 1.5, reach: 6 },
  lantern: { power: 1.5, reach: 5.5 },
  lamp: { power: 0.8, reach: 4 },
  mind: { colour: "#ff5a3c", power: 1.1, reach: 5 },
  coin: { power: 0.5, reach: 3 },
  array: { colour: "#ffb23e", power: 0.11, reach: 4.5 },
  pool: { essence: true, power: 0.1, reach: 5 },
  fall: { essence: true, power: 0.07, reach: 5 },
};

const MOON_EDGE = new THREE.Color("#8fb2ff");
const SUN_EDGE = new THREE.Color("#ffe2b0");

/** Put `code` in place of (or around) a shader chunk, and say so if three moved it. */
export const patch = (source: string, chunk: string, code: string) => {
  if (!source.includes(chunk)) throw new Error(`no ${chunk} in the shader`);
  return source.replace(chunk, () => code);
};
const COMMON = "#include <common>";
const COLOUR = "#include <color_fragment>";
/** Snow before the light falls on it: bluer by day, or a warm sun turns it to sand. */
const SNOW_DAY = new THREE.Color(0.58, 0.77, 1.12);
const SNOW_NIGHT = new THREE.Color(0.6, 0.67, 0.77);

export function createFinish(voxel: number, essence: string): Finish {
  const time = { value: 0 };
  const night = { value: 0 };
  const view = { value: new THREE.Vector3() };
  const lamplight = { value: 0 };
  const homelight = { value: 0 };
  const moonlight = { value: 0 };
  const snow: SnowUniforms = {
    uSnow: { value: 0 },
    uWhite: { value: SNOW_DAY.clone() },
  };
  const edge = { value: new THREE.Color() };
  const tables: THREE.DataTexture[] = [];

  const lampsOf = (K: Kit): BakedLamp[] =>
    K.glows.flatMap((g) => {
      const l = LAMPS[g.kind];
      // the falls below the cliff light nothing anyone sees
      if (!l || g.y <= -1) return [];
      const size = g.kind === "lantern" ? 0.6 + g.s * 0.6 : 1;
      const c = new THREE.Color(l.essence ? essence : (l.colour ?? g.c));
      c.multiplyScalar(l.power * size);
      return [
        {
          at: [g.x, g.y, g.z] as const,
          colour: [c.r, c.g, c.b] as const,
          reach: l.reach,
          home: g.t === "house",
        },
      ];
    });

  return {
    snow,
    shade(cubes, K, lit, snowTo = Infinity) {
      const list = cubes.userData.list as Vox[];
      const baked = bake(
        list,
        [...K.vox.values(), ...K.glows.filter((g) => g.kind === "window")],
        lit ? lampsOf(K) : [],
      );
      const rows = Math.ceil((list.length * CELLS) / WIDTH);
      const data = new Float32Array(WIDTH * rows * 4);
      data.set(baked);
      const table = new THREE.DataTexture(
        data,
        WIDTH,
        rows,
        THREE.RGBAFormat,
        THREE.FloatType,
      );
      table.needsUpdate = true;
      tables.push(table);
      (cubes.material as THREE.Material).onBeforeCompile = (s) => {
        Object.assign(s.uniforms, {
          uTable: { value: table },
          ...snow,
          uSnowTo: { value: Math.min(snowTo, 1e6) },
          uLamps: lamplight,
          uHome: homelight,
          uEdge: edge,
        });
        // BoxGeometry writes +x -x +y -y +z -z, four vertices each: the even
        // faces are the baked ones
        s.vertexShader = patch(
          patch(
            s.vertexShader,
            COMMON,
            `${COMMON}
flat varying int vCell;
flat varying int vSide;
varying vec2 vFace;
varying float vTall;`,
          ),
          "#include <begin_vertex>",
          `#include <begin_vertex>
int side = gl_VertexID / 4;
vSide = side;
vCell = side % 2 == 1 ? -1 : gl_InstanceID * ${CELLS} + side * 2;
vFace = uv;
vTall = instanceMatrix[3].y;`,
        );
        // snow lies on the tops with open air over them, and hangs a little over
        // the edges below (the third face is +y)
        s.fragmentShader = patch(
          patch(
            patch(
              s.fragmentShader,
              COLOUR,
              `${COLOUR}
if (uSnow > 0.0 && vCell >= 0 && vTall < uSnowTo) {
  float air = across(vCell).a;
  vec2 grain = floor(vFace * 6.0);
  float fleck = fract(sin(dot(grain + float(vCell), vec2(12.9, 78.2))) * 43758.5);
  float drip = fract(sin((grain.x + float(vCell)) * 12.9) * 43758.5);
  float cover = vSide == 2
    ? step(0.42 + fleck * 0.34, air)
    : step(0.5, cell(vCell + ${CELLS / 2 + 3}).a) * step(0.86 - drip * 0.16, vFace.y) * step(0.35, air) * step(-2.0, vTall);
  diffuseColor.rgb = mix(diffuseColor.rgb, uWhite, cover * uSnow);
}`,
            ),
            COMMON,
            `${COMMON}
flat varying int vCell;
flat varying int vSide;
uniform float uSnow, uSnowTo;
uniform vec3 uWhite;
varying vec2 vFace;
varying float vTall;
uniform highp sampler2D uTable;
uniform float uLamps, uHome;
uniform vec3 uEdge;
vec4 cell(int i) { return texelFetch(uTable, ivec2(i % ${WIDTH}, i / ${WIDTH}), 0); }
vec4 across(int i) {
  return mix(mix(cell(i + 2), cell(i + 3), vFace.x), mix(cell(i), cell(i + 1), vFace.x), vFace.y);
}`,
          ),
          "#include <aomap_fragment>",
          `#include <aomap_fragment>
if (vCell >= 0) {
  vec4 air = across(vCell);
  vec3 home = across(vCell + ${CELLS / 2}).rgb;
  float open = 0.22 + 0.86 * smoothstep(0.08, 0.95, air.a);
  reflectedLight.indirectDiffuse *= open;
  reflectedLight.directDiffuse *= mix(1.0, open, 0.55);
  reflectedLight.indirectDiffuse += diffuseColor.rgb * (air.rgb * uLamps + home * uHome);
  ivec4 at = vCell + ${CELLS / 2} + ivec4(0, 1, 2, 3);
  vec4 ends = vec4(cell(at.x).a, cell(at.y).a, cell(at.z).a, cell(at.w).a);
  vec4 near = 1.0 - smoothstep(0.05, 0.1, vec4(vFace.x, 1.0 - vFace.x, vFace.y, 1.0 - vFace.y));
  vec4 lips = near * ends;
  float lip = max(max(lips.x, lips.y), max(lips.z, lips.w));
  reflectedLight.indirectDiffuse += (diffuseColor.rgb * 0.75 + 0.03) * uEdge * lip * open * smoothstep(-2.5, 0.0, vTall);
}`,
        );
      };
    },

    sway(pieces) {
      const list = pieces.userData.list as Glow[];
      // the cube is shared by every mesh: the sway needs a copy of its own
      pieces.geometry = pieces.geometry.clone();
      pieces.geometry.setAttribute(
        "aSway",
        new THREE.InstancedBufferAttribute(
          Float32Array.from(list, (g) => g.sway ?? 0),
          1,
        ),
      );
      (pieces.material as THREE.Material).onBeforeCompile = (s) => {
        Object.assign(s.uniforms, {
          uTime: time,
          uMoon: moonlight,
          ...snow,
        });
        s.vertexShader = patch(
          patch(
            s.vertexShader,
            COMMON,
            `${COMMON}
attribute float aSway;
uniform float uTime;
varying float vCap;`,
          ),
          "#include <project_vertex>",
          `vCap = step(0.5, normal.y) * step(0.3, length(instanceMatrix[0].xyz));
vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
vec3 root = instanceMatrix[3].xyz;
float gust = 0.55 + 0.45 * sin(uTime * 0.37 + root.x * 0.25);
vec2 push = vec2(sin(uTime * 1.5 + root.x * 0.7 + root.z * 0.4), cos(uTime * 1.15 + root.z * 0.8)) * 0.16 + vec2(0.1, -0.06);
mvPosition.xz += push * gust * aSway;
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`,
        );
        s.fragmentShader = patch(
          patch(
            patch(
              s.fragmentShader,
              COLOUR,
              `${COLOUR}
diffuseColor.rgb = mix(diffuseColor.rgb, uWhite, vCap * uSnow);`,
            ),
            COMMON,
            `${COMMON}
uniform float uMoon, uSnow;
uniform vec3 uWhite;
varying float vCap;`,
          ),
          "#include <opaque_fragment>",
          `outgoingLight += diffuseColor.rgb * uMoon;
#include <opaque_fragment>`,
        );
      };
    },

    water(pool, K) {
      const lamps = K.glows.filter(
        (g) => g.kind === "lantern" || g.kind === "lamp",
      );
      const at = lamps.map((g) =>
        new THREE.Vector3(g.x, g.y, g.z).multiplyScalar(voxel),
      );
      const colours = lamps.map((g) => new THREE.Color(g.c));
      (pool.material as THREE.Material).onBeforeCompile = (s) => {
        Object.assign(s.uniforms, {
          uTime: time,
          uNight: night,
          uView: view,
          uBase: { value: new THREE.Color(essence) },
          uAt: { value: at },
          uColour: { value: colours },
        });
        s.vertexShader = patch(
          patch(s.vertexShader, COMMON, `${COMMON}\nvarying vec3 vAt;`),
          "#include <project_vertex>",
          `#include <project_vertex>
vAt = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;`,
        );
        // small square ripples; a lamp shows where its mirror image under the
        // water lines up with the eye
        s.fragmentShader = patch(
          patch(
            s.fragmentShader,
            COMMON,
            `${COMMON}
varying vec3 vAt;
uniform float uTime, uNight;
uniform vec3 uView, uBase, uAt[${lamps.length}], uColour[${lamps.length}];`,
          ),
          "#include <opaque_fragment>",
          `vec2 c = floor(vAt.xz * 8.0) / 8.0;
float far = length(vAt.xz);
float wave = sin(c.x * 5.0 + c.y * 3.1 + uTime * 1.3) + sin(c.y * 6.3 - c.x * 2.2 - uTime * 1.7) + sin(far * 7.0 - uTime * 2.2) * 0.7;
vec3 deep = uBase * mix(0.72, 0.62, uNight);
vec3 crest = mix(uBase, vec3(1.0), 0.28) * 1.2;
vec3 water = mix(deep, crest, smoothstep(-0.9, 2.3, wave) * 0.75 + smoothstep(1.2, 1.9, far) * 0.15);
water += vec3(0.75, 1.0, 0.9) * step(2.15, wave) * 0.25;
vec3 warm = vec3(0.0);
vec3 from = vec3(c.x + sin(uTime * 2.1 + c.y * 9.0) * 0.07, vAt.y, c.y + cos(uTime * 1.8 + c.x * 8.0) * 0.07);
for (int i = 0; i < ${lamps.length}; i++) {
  vec3 off = vec3(uAt[i].x, 2.0 * vAt.y - uAt[i].y, uAt[i].z) - from;
  off -= uView * dot(off, uView);
  warm += uColour[i] * exp(-dot(off, off) * 4.5) * (0.15 + uNight * 1.3);
}
outgoingLight = min(water + min(warm, vec3(0.5, 0.32, 0.12)), vec3(0.9));
#include <opaque_fragment>`,
        );
      };
    },

    frame(m) {
      time.value = m.t;
      night.value = m.night;
      snow.uSnow.value = m.snow;
      snow.uWhite.value.lerpColors(SNOW_DAY, SNOW_NIGHT, m.night);
      m.camera.getWorldDirection(view.value);
      const lit = Math.max(0, (m.night - 0.12) / 0.88);
      lamplight.value = lit * 2.6 * (1 + Math.sin(m.t * 2.3) * 0.03);
      homelight.value = m.dark ? 0 : lamplight.value;
      moonlight.value = lit * 0.16;
      edge.value
        .copy(SUN_EDGE)
        .lerp(MOON_EDGE, m.night)
        .multiplyScalar(0.3 - m.night * 0.06);
    },
    dispose: () => tables.forEach((t) => t.dispose()),
  };
}
