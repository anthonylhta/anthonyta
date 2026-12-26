/**
 * The light on the caravan road: the lanterns on the wagons, the stove and lanterns
 * inside, and the city the caravan is making for, on its mountain in the distance.
 */
import * as THREE from "three";
import { addHorizon, flicker, warmLight, type Horizon } from "./horizon";
import type { Rng } from "./voxels";

/** The mountain city: a dark peak, terraces of lights after dark. */
export function addCity(
  scene: THREE.Scene,
  r: Rng,
  at: Pick<Horizon, "right" | "up" | "scale">,
) {
  const body: Horizon["body"] = [];
  const lit: Horizon["lit"] = [];
  const hill = (i: number, height: number, middle: number, width: number) =>
    height * Math.exp(-(((i - middle) / width) ** 2));
  for (let i = -22; i <= 22; i++) {
    const top = Math.max(
      0,
      Math.round(
        hill(i, 17, 0, 7.5) +
          hill(i, 6, 11, 5) +
          hill(i, 5, -12, 5) +
          Math.sin(i * 1.7) * 0.9,
      ),
    );
    for (let j = -2; j <= top; j++) {
      if (j < 3 && r.next() < (3 - j) * 0.22) continue;
      body.push([
        i,
        j,
        0,
        j > 12 ? "#343b46" : j > 7 ? "#2b313a" : j > 3 ? "#20252c" : "#17191c",
      ]);
      const terrace = (j % 3 === 1 ? 0.6 : 0.16) - Math.abs(i) * 0.022;
      if (j > 0 && j < top && Math.abs(i) < 11 && r.next() < terrace)
        lit.push([i, j]);
    }
  }
  return addHorizon(scene, r, {
    body,
    lit,
    lights: ["#f5a524", "#f0c27a", "#e98a4a"],
    ...at,
  });
}

/** The lanterns at the wagons' corners: the back row, and the owner's own. */
export function addWagonLamps(scene: THREE.Scene) {
  const own = warmLight(scene, [7.5, 4.4, 5], "#ffa65a", 5);
  const back = [
    warmLight(scene, [6.6, 6.4, -4.6], "#ffb46a", 6.5),
    warmLight(scene, [-5.4, 6.6, -6], "#ffc98a", 6.5),
    warmLight(scene, [-6, 5, 4], "#ffb46a", 5),
  ];
  return (night: number, dark: boolean) => {
    own.intensity = dark ? 0 : night * 5;
    for (const l of back) l.intensity = night * 8;
  };
}

/** Inside the wagon. By day the sun comes in low from the open side and lays the
 *  hoops' shadows over the floor; after dark it is the stove and the lanterns. */
export function lightWagon(scene: THREE.Scene, sun: THREE.DirectionalLight) {
  sun.position.set(9, 9, 12);
  Object.assign(sun.shadow.camera, {
    left: -11,
    right: 11,
    top: 11,
    bottom: -11,
  });
  const stove = warmLight(scene, [3, 2.4, -2], "#ff8a45", 8);
  const lanterns = [
    warmLight(scene, [7, 5.4, -0.3], "#ffb45e", 6),
    warmLight(scene, [1, 5.4, 0.2], "#ffb45e", 7),
    warmLight(scene, [-4.4, 5, -0.3], "#ffb45e", 6),
  ];
  const campfire = warmLight(scene, [-8, -3, 9], "#ff9a55", 10);
  const moon = warmLight(scene, [-8, 5, -2.5], "#8fb4e0", 5);
  return (night: number, t: number, dark: boolean) => {
    sun.intensity *= 1 + (1 - night) * 1.1;
    stove.intensity = (2 + night * 6) * flicker(t) * (dark ? 0.6 : 1);
    for (const l of lanterns)
      l.intensity = (0.2 + night * 3) * (dark ? 0.12 : 1);
    campfire.intensity = (1.5 + night * 13) * flicker(t);
    moon.intensity = night * 2.5;
  };
}
