/**
 * The light round Gu Yue Village: the moon, the lamps by the houses, the hearth
 * inside. Each returns the function that moves it each frame.
 */
import * as THREE from "three";
import { flicker, warmLight } from "./horizon";
import type { SquareLights } from "./settings";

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

/** The hearth and the hanging lanterns inside the house. */
export function addHearthLight(scene: THREE.Scene) {
  const hearth = warmLight(scene, [0, 2.9, -0.4], "#ffc08a", 11);
  const near = warmLight(scene, [-4.4, 5.6, 2.9], "#ffc98e", 7);
  const far = warmLight(scene, [-3.2, 5.8, -4.6], "#ffc98e", 7);
  // a little more air than the sky alone gives, so the colours come apart
  const air = new THREE.HemisphereLight("#f3e6cc", "#221c14");
  scene.add(air);
  return (night: number, t: number, dark: boolean) => {
    air.intensity = 0.15 + night * 0.15;
    hearth.intensity = (4 + night * 7) * flicker(t) * (dark ? 0.45 : 1);
    near.intensity = far.intensity = (0.7 + night * 1.7) * (dark ? 0.25 : 1);
  };
}
