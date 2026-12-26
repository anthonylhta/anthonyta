/**
 * Far land behind a place: a flat picture of blocks that always faces the camera,
 * with lights that come up after dark.
 */
import * as THREE from "three";
import type { Rng } from "./voxels";

export interface Horizon {
  /** Block column, block row, depth, colour. */
  body: [number, number, number, string][];
  lit: [number, number][];
  lights: string[];
  /** Where it stands on the screen, in world units right of and above the middle. */
  right: number;
  up: number;
  scale?: number;
}

const BLOCK = 0.3;

export function addHorizon(scene: THREE.Scene, r: Rng, h: Horizon) {
  const group = new THREE.Group();
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const lights = new THREE.MeshBasicMaterial({ transparent: true });
  const land = new THREE.InstancedMesh(
    cube,
    new THREE.MeshBasicMaterial(),
    h.body.length,
  );
  const lit = new THREE.InstancedMesh(cube, lights, h.lit.length);
  const m4 = new THREE.Matrix4();
  const colour = new THREE.Color();
  h.body.forEach(([x, y, z, c], k) => {
    m4.makeScale(BLOCK, BLOCK, BLOCK).setPosition(x * BLOCK, y * BLOCK, z);
    land.setMatrixAt(k, m4);
    land.setColorAt(k, colour.set(c).multiplyScalar(0.92 + r.next() * 0.16));
  });
  h.lit.forEach(([x, y], k) => {
    const s = BLOCK * (0.28 + r.next() * 0.2);
    lit.setMatrixAt(
      k,
      m4.makeScale(s, s, s).setPosition(x * BLOCK, y * BLOCK, 0.3),
    );
    lit.setColorAt(k, colour.set(r.pick(h.lights)));
  });
  land.frustumCulled = lit.frustumCulled = false;
  group.add(land, lit);
  group.scale.setScalar(h.scale ?? 1);
  scene.add(group);
  const to = new THREE.Vector3(
    Math.SQRT1_2 * Math.cos(0.6),
    Math.sin(0.6),
    Math.SQRT1_2 * Math.cos(0.6),
  );
  const right = new THREE.Vector3(1, 0, -1).normalize();
  const up = new THREE.Vector3().crossVectors(to, right);
  return (camera: THREE.Camera, night: number) => {
    group.quaternion.copy(camera.quaternion);
    group.position
      .copy(to)
      .multiplyScalar(-26)
      .addScaledVector(right, h.right)
      .addScaledVector(up, h.up);
    lights.color.setScalar(0.35 + night * 1.5);
    lights.opacity = 0.2 + night * 0.8;
  };
}

/** A point light placed in voxels, dark until its place turns it up. */
export function warmLight(
  scene: THREE.Scene,
  [x, y, z]: readonly [number, number, number],
  colour: string,
  reach: number,
) {
  const l = new THREE.PointLight(colour, 0, reach, 1.5);
  l.position.set(x / 2, y / 2, z / 2);
  scene.add(l);
  return l;
}

/** Firelight's unsteadiness, round 1. */
export const flicker = (t: number) =>
  0.93 + Math.sin(t * 9) * 0.05 + Math.sin(t * 5.3) * 0.04;
