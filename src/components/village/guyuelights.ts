/**
 * The light round Gu Yue Village: the moon, the lamps by the houses, the hearth
 * inside, and the mountains on the horizon. Each returns the function that moves it each frame.
 */
import * as THREE from "three";
import { addHorizon, flicker, warmLight, type Horizon } from "./horizon";
import type { SquareLights } from "./settings";
import type { Rng } from "./voxels";

const SLATE = new THREE.Color("#7f9bd6");
/** The moon stands to one side, so the roofs and the two walls come apart. */
const MOON_AT = new THREE.Vector3(18, 21, 5);

/** Night over the village, on top of the sky's own light: brighter and bluer from
 *  one side, the panes warm, and the pool no longer washing everything green. */
export const moonlight = (
  { hemi, sun, middle, panes }: SquareLights,
  night: number,
) => {
  hemi.intensity *= 1 + night * 0.55;
  hemi.color.lerp(SLATE, night * 0.5);
  sun.intensity *= 1 + night * 1.1;
  sun.position.lerp(MOON_AT, night * 0.85);
  middle.intensity *= 0.6 - night * 0.3;
  if (panes)
    (panes.material as THREE.MeshBasicMaterial).color.setRGB(
      0.62 + night * 0.6,
      0.58 + night * 0.42,
      0.5 + night * 0.2,
    );
};

/** Warm lamps by the houses after dark. The walls carry the lamps' light already
 *  (`./finish`); these are for whoever walks past. */
export function addLamps(scene: THREE.Scene) {
  const lamps = [
    [6.6, 4.6, 5.4, 9],
    [-7, 3, 4.6, 6],
    [2, 4, 10.6, 6],
    [4, 4, -6.5, 6],
    [8, 4, -4.4, 4],
  ].map(([x, y, z, k]) => {
    const p = new THREE.PointLight("#ffa65a", 0, 5.5, 1.7);
    p.position.set(x / 2, y / 2, z / 2);
    p.userData.k = k;
    scene.add(p);
    return p;
  });
  /** `dark`: nobody is up at home, so the house's own lamp (the first) is out. */
  return (night: number, dark: boolean) =>
    lamps.forEach((p, i) => {
      p.intensity =
        i === 0 && dark ? 0 : p.userData.k * night * (0.9 - night * 0.54);
    });
}
/** The mountain's other peaks, and the two rival villages' lights. */
export function addPeaks(scene: THREE.Scene, r: Rng) {
  const body: Horizon["body"] = [];
  const lit: Horizon["lit"] = [];
  const ridge = (i: number, a: number[][]) =>
    a.reduce((m, [c, h, w]) => Math.max(m, h - Math.abs(i - c) * w), 0);
  const layers = [
    {
      z: -2,
      c: ["#26302c", "#1f2824"],
      a: [
        [-4, 21, 1.5],
        [12, 15, 1.2],
        [-17, 11, 1.1],
      ],
    },
    {
      z: 0,
      c: ["#1c2723", "#17201c"],
      a: [
        [7, 12, 0.9],
        [-12, 9, 0.7],
        [20, 7, 0.7],
      ],
    },
  ];
  for (const l of layers)
    for (let i = -23; i <= 25; i++) {
      const t = Math.round(ridge(i, l.a) + Math.sin(i * 1.9) * 0.8);
      for (let j = -2; j <= t; j++)
        if (j > 3 || r.next() > (4 - j) * 0.2)
          body.push([i, j, l.z, l.c[j > t - 4 ? 0 : 1]]);
    }
  for (const [c, y] of [
    [7, 5],
    [-12, 4],
  ])
    for (let q = 0; q < 17; q++)
      lit.push([
        c + Math.round((r.next() - 0.5) * 9),
        y + Math.round((r.next() - 0.5) * 4),
      ]);
  return addHorizon(scene, r, {
    body,
    lit,
    lights: ["#f5a524", "#f0c27a"],
    right: 15.5,
    up: -0.6,
  });
}

/** The hearth and the hanging lanterns inside the house. */
export function addHearthLight(scene: THREE.Scene) {
  const hearth = warmLight(scene, [0, 2.6, -0.4], "#ff9a55", 9);
  const near = warmLight(scene, [-1, 5, 4], "#ffb45e", 6);
  const far = warmLight(scene, [-1, 5.4, -4], "#ffb45e", 6);
  return (night: number, t: number, dark: boolean) => {
    hearth.intensity = (4 + night * 7) * flicker(t) * (dark ? 0.45 : 1);
    near.intensity = far.intensity = (1 + night * 3) * (dark ? 0.25 : 1);
  };
}
