/**
 * Small moving boxes, all of one kind in a single draw call: everything that
 * moves about a place is stamped afresh each frame, between `start` and `finish`.
 */
import * as THREE from "three";

type At = readonly [number, number, number];

export interface Brush {
  start: () => void;
  /** A box of a size, at a point of a frame of its own. */
  box: (frame: THREE.Matrix4, at: At, size: At, colour: string) => void;
  finish: () => void;
}

export function createBrush(
  group: THREE.Group,
  room: number,
  material: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial,
  /** Colours pushed past 1.0 glow (see the scene's bloom). */
  gain = 1,
): Brush {
  const solid = material instanceof THREE.MeshStandardMaterial;
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    material,
    room,
  );
  const colour = new THREE.Color();
  const m = new THREE.Matrix4();
  mesh.setColorAt(0, colour);
  mesh.castShadow = mesh.receiveShadow = solid;
  mesh.frustumCulled = false;
  group.add(mesh);
  let n = 0;
  return {
    start: () => (n = 0),
    box(frame, at, size, c) {
      if (n >= room) return;
      m.makeScale(...size)
        .setPosition(...at)
        .premultiply(frame);
      mesh.setMatrixAt(n, m);
      mesh.setColorAt(n++, colour.set(c).multiplyScalar(gain));
    },
    finish() {
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };
}
