/**
 * How each place is drawn: its two layouts, its lights, and the few spots the
 * scene animates. The scene itself knows no place by name.
 */
import * as THREE from "three";
import type { PlaceRank } from "@/lib/villageplace";
import type { Season } from "@/lib/villagesky";
import { buildCamp } from "./caravan";
import { addCity, addWagonLamps, lightWagon } from "./caravanlights";
import { buildVillage } from "./guyue";
import { addHearthLight, addLamps, moonlight } from "./guyuelights";
import { addClan } from "./guyuelife";
import { flicker } from "./horizon";
import { buildHouse } from "./house";
import { rng, type Kit } from "./voxels";
import type { Walk } from "./walk";
import { buildWagon } from "./wagon";

/** One frame's light: `dark` is nobody up at home. */
export interface Moment {
  camera: THREE.Camera;
  night: number;
  t: number;
  dark: boolean;
}

/** The square's own lights, already at the hour; `middle` is over the pool or the
 *  fire, `panes` the lit windows. */
export interface SquareLights {
  middle: THREE.PointLight;
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  panes?: THREE.InstancedMesh;
}

/** Whoever and whatever moves about a square besides the resident. */
export type AddLife = (o: {
  group: THREE.Group;
  walk: Walk;
  /** World units per voxel. */
  voxel: number;
  essence: string;
  /** prefers-reduced-motion: everyone stands where the hour has them. */
  still: boolean;
}) => (m: {
  dt: number;
  t: number;
  hour: number;
  night: number;
  rain: boolean;
  season: Season;
}) => void;

/** A position in voxels. */
type At = readonly [number, number, number];

export interface Setting {
  buildSquare: (essence: string) => Kit;
  buildHouse: (essence: string) => Kit;
  /** The square's lamps light the walls round them, and its foliage and water
   *  move. */
  lamplit: boolean;
  /** Mountains and cloud stand round it, and it turns with the year. */
  mountains: boolean;
  lightSquare: (
    scene: THREE.Scene,
    lights: SquareLights,
  ) => (m: Moment) => void;
  addLife?: AddLife;
  lightHouse: (
    scene: THREE.Scene,
    sun: THREE.DirectionalLight,
  ) => (m: Moment) => void;
  /** Where the house's chimney lets its smoke out. */
  chimney: At;
  /** Inside: the desk's lamp, the stove's mouth, the pot. */
  lamp: At;
  stove: At;
  pot: At;
  /** How the camera takes the inside: its middle (world units), the height that
   *  has to fit, and the width that has to fit on a phone. */
  view: { middle: At; tall: number; wide: number };
}

export const SETTINGS: Record<PlaceRank, Setting> = {
  1: {
    buildSquare: buildVillage,
    buildHouse,
    lamplit: true,
    mountains: true,
    lightSquare: (scene, lights) => {
      const lamps = addLamps(scene);
      return ({ night, dark }) => {
        moonlight(lights, night);
        lamps(night, dark);
      };
    },
    addLife: addClan,
    lightHouse: (scene) => {
      const hearth = addHearthLight(scene);
      return ({ night, t, dark }) => hearth(night, t, dark);
    },
    chimney: [9, 10.2, 1],
    lamp: [-6.4, 3, -1],
    stove: [4.9, 1.5, -4],
    pot: [4.15, 3.1, -5.8],
    view: { middle: [-0.3, 1.2, -0.3], tall: 17, wide: 12.6 },
  },
  2: {
    buildSquare: buildCamp,
    buildHouse: buildWagon,
    lamplit: false,
    mountains: false,
    lightSquare: (scene, { middle }) => {
      middle.color.set("#ff9a55");
      middle.position.y = 1.7;
      const city = addCity(scene, rng(9), { right: 15, up: -0.4 });
      const lamps = addWagonLamps(scene);
      return ({ camera, night, t, dark }) => {
        middle.intensity *= (0.5 + night * 0.75) * flicker(t);
        city(camera, night);
        lamps(night, dark);
      };
    },
    lightHouse: (scene, sun) => {
      const city = addCity(scene, rng(9), { right: 9.4, up: 0.6, scale: 0.62 });
      const wagon = lightWagon(scene, sun);
      return ({ camera, night, t, dark }) => {
        city(camera, night);
        wagon(night, t, dark);
      };
    },
    chimney: [9, 10.6, 1],
    lamp: [-4, 4, -3],
    stove: [3.5, 2, -2.2],
    pot: [2.5, 4.4, -4],
    view: { middle: [-0.3, 0, -0.3], tall: 17.2, wide: 16.6 },
  },
};
