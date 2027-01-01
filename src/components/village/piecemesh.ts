/**
 * The kit's pieces as one instanced mesh, with the blocks' finish: shade towards the
 * floor and the walls, a thin lit edge, and snow on what stands out in the open.
 */
import * as THREE from "three";
import { patch, type SnowUniforms } from "./finish";
import type { Piece } from "./pieces";

/** Where the room's corner is, in world units: its left wall, back wall, and the
 *  height its eaves start at. */
export interface Corner {
  left: number;
  back: number;
  eaves: number;
}

const UP = new THREE.Vector3(0, 1, 0);

export function pieceMesh(
  pieces: readonly Piece[],
  voxel: number,
  corner: Corner,
  snow: SnowUniforms,
): THREE.InstancedMesh {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    material,
    pieces.length,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const c = new THREE.Color();
  pieces.forEach((p, i) => {
    if (p.along) q.setFromUnitVectors(UP, new THREE.Vector3(...p.along));
    else q.setFromAxisAngle(UP, -(p.turn ?? 0));
    m.compose(
      new THREE.Vector3(p.x, p.y, p.z).multiplyScalar(voxel),
      q,
      new THREE.Vector3(p.w, p.h, p.d).multiplyScalar(voxel),
    );
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.set(p.c));
  });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      uCorner: {
        value: new THREE.Vector3(corner.left, corner.eaves, corner.back),
      },
      ...snow,
    });
    s.vertexShader = patch(
      patch(
        s.vertexShader,
        "#include <common>",
        `#include <common>
varying vec3 vIn;
varying vec2 vFace;
varying vec2 vSize;
varying float vTop;`,
      ),
      "#include <begin_vertex>",
      `#include <begin_vertex>
vIn = (instanceMatrix * vec4(position, 1.0)).xyz;
vFace = uv;
vTop = step(0.5, normal.y);
vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
vSize = abs(normal.x) > 0.5 ? size.zy : abs(normal.y) > 0.5 ? size.xz : size.xy;`,
    );
    s.fragmentShader = patch(
      patch(
        patch(
          s.fragmentShader,
          "#include <common>",
          `#include <common>
varying vec3 vIn;
varying vec2 vFace;
varying vec2 vSize;
varying float vTop;
uniform vec3 uCorner;
uniform float uSnow;
uniform vec3 uWhite;`,
        ),
        "#include <color_fragment>",
        `#include <color_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, uWhite, vTop * uSnow * step(uCorner.y, vIn.y));`,
      ),
      "#include <aomap_fragment>",
      `#include <aomap_fragment>
float open = mix(0.5, 1.0, smoothstep(0.25, 1.25, vIn.y)) * mix(0.72, 1.0, smoothstep(0.0, 0.8, min(vIn.x - uCorner.x, vIn.z - uCorner.z)));
open = mix(open, 1.0, step(uCorner.y, vIn.y));
reflectedLight.indirectDiffuse *= open;
reflectedLight.directDiffuse *= mix(1.0, open, 0.45);
vec2 rim = min(vFace, 1.0 - vFace) * vSize;
float lip = (1.0 - smoothstep(0.012, 0.028, min(rim.x, rim.y))) * smoothstep(0.08, 0.3, min(vSize.x, vSize.y));
reflectedLight.indirectDiffuse += diffuseColor.rgb * lip * 0.22;`,
    );
  };
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.list = pieces;
  return mesh;
}
