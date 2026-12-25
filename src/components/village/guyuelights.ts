/**
 * The light round Gu Yue Village: the lamps by the houses, the hearth inside, and
 * the mountains on the horizon. Each returns the function that moves it each frame.
 */
import * as THREE from "three";
import type { Rng } from "./voxels";

/** Warm lamps by the houses after dark. */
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
      p.intensity = i === 0 && dark ? 0 : p.userData.k * night * 0.9;
    });
}
/** Qing Mao Mountain's other peaks, and the two rival villages' lights. */
export function addHorizon(scene: THREE.Scene, r: Rng) {
  const group = new THREE.Group(),
    cube = new THREE.BoxGeometry(1, 1, 1),
    body: [number, number, number, string][] = [],
    lit: [number, number, number][] = [],
    S = 0.3;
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
        1,
      ]);
  const m4 = new THREE.Matrix4(),
    col = new THREE.Color(),
    lm = new THREE.MeshBasicMaterial({ transparent: true });
  const A = new THREE.InstancedMesh(
      cube,
      new THREE.MeshBasicMaterial(),
      body.length,
    ),
    B = new THREE.InstancedMesh(cube, lm, lit.length);
  body.forEach(([x, y, z, c], k) => {
    A.setMatrixAt(k, m4.makeScale(S, S, S).setPosition(x * S, y * S, z));
    A.setColorAt(k, col.set(c).multiplyScalar(0.92 + r.next() * 0.16));
  });
  lit.forEach(([x, y, z], k) => {
    const s = S * (0.28 + r.next() * 0.2);
    B.setMatrixAt(k, m4.makeScale(s, s, s).setPosition(x * S, y * S, z * 0.3));
    B.setColorAt(k, col.set(r.pick(["#f5a524", "#f0c27a"])));
  });
  A.frustumCulled = B.frustumCulled = false;
  group.add(A, B);
  scene.add(group);
  const to = new THREE.Vector3(
      Math.SQRT1_2 * Math.cos(0.6),
      Math.sin(0.6),
      Math.SQRT1_2 * Math.cos(0.6),
    ),
    right = new THREE.Vector3(1, 0, -1).normalize(),
    up = new THREE.Vector3().crossVectors(to, right);
  return (camera: THREE.Camera, night: number) => {
    group.quaternion.copy(camera.quaternion);
    group.position
      .copy(to)
      .multiplyScalar(-26)
      .addScaledVector(right, 15.5)
      .addScaledVector(up, -0.6);
    lm.color.setScalar(0.35 + night * 1.5);
    lm.opacity = 0.2 + night * 0.8;
  };
}

/** Inside: the same room and the same things, in bamboo, round a hearth. */

/** The hearth and the hanging lanterns inside the house. */
export function addHearthLight(scene: THREE.Scene) {
  const p = (x: number, y: number, z: number, c: string, d: number) => {
    const l = new THREE.PointLight(c, 0, d, 1.5);
    l.position.set(x / 2, y / 2, z / 2);
    scene.add(l);
    return l;
  };
  const hearth = p(0, 2.6, -0.4, "#ff9a55", 9),
    a = p(-1, 5, 4, "#ffb45e", 6),
    b = p(-1, 5.4, -4, "#ffb45e", 6);
  return (night: number, t: number, dark: boolean) => {
    const k = dark ? 0.25 : 1;
    hearth.intensity =
      (4 + night * 7) *
      (0.93 + Math.sin(t * 9) * 0.05 + Math.sin(t * 5.3) * 0.04) *
      (dark ? 0.45 : 1);
    a.intensity = b.intensity = (1 + night * 3) * k;
  };
}
