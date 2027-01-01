import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { CELLS, FACES, bake, type BakedLamp } from "./bake";
import type { Vox } from "./voxels";

const block = (x: number, y: number, z: number): Vox => ({
  x,
  y,
  z,
  c: "#fff",
  t: null,
});
/** One corner of one face of a cube: the open air it sees and its lamplight. */
const read = (
  data: Float32Array,
  cube: number,
  face: number,
  corner: number,
) => {
  const at = (cube * CELLS + face * 4 + corner) * 4;
  return { light: data[at], air: data[at + 3], edge: data[at + 12 * 4 + 3] };
};
const TOP = 1;
/** A floor of blocks from -4 to 4. */
const floor = Array.from({ length: 81 }, (_, i) =>
  block((i % 9) - 4, 0, Math.floor(i / 9) - 4),
);
const middle = 40;

describe("the faces", () => {
  it("are BoxGeometry's own, corner for corner", () => {
    const p = new THREE.BoxGeometry(1, 1, 1).attributes.position;
    FACES.forEach((f, i) =>
      f.corners.forEach((c, k) => {
        const v = i * 8 + k;
        expect([p.getX(v), p.getY(v), p.getZ(v)]).toEqual([...c]);
      }),
    );
  });
});

describe("open air", () => {
  it("is whole on a clear floor and less beside a wall", () => {
    const clear = bake(floor, floor, []);
    expect(read(clear, middle, TOP, 1).air).toBeCloseTo(1);
    // a wall on the +x side: the two corners against it darken, the far ones less
    const wall = [-1, 0, 1].flatMap((z) =>
      [1, 2, 3].map((y) => block(1, y, z)),
    );
    const shaded = bake(floor, [...floor, ...wall], []);
    const near = read(shaded, middle, TOP, 1).air;
    expect(near).toBeLessThan(0.75);
    expect(near).toBeLessThan(read(shaded, middle, TOP, 0).air);
  });

  it("marks only the edges nothing carries on from", () => {
    const data = bake(floor, floor, []);
    // left, right, bottom, top of the first block's top face: x-, x+, z+, z-
    expect([0, 1, 2, 3].map((k) => read(data, 0, TOP, k).edge)).toEqual([
      1, 0, 0, 1,
    ]);
    const soft = bake([{ ...floor[0], soft: true }], floor, []);
    expect(read(soft, 0, TOP, 0).edge).toBe(0);
  });
});

describe("lamplight", () => {
  const lamp: BakedLamp = {
    at: [3, 1.5, 0],
    colour: [1, 1, 1],
    reach: 6,
    home: false,
  };
  it("falls off, and stops at a wall", () => {
    const data = bake(floor, floor, [lamp]);
    const here = read(data, middle, TOP, 1).light;
    expect(here).toBeGreaterThan(0);
    expect(read(data, middle + 2, TOP, 1).light).toBeGreaterThan(here);
    const wall = [-2, -1, 0, 1, 2].flatMap((z) =>
      [1, 2, 3].map((y) => block(1, y, z)),
    );
    const cut = bake(floor, [...floor, ...wall], [lamp]);
    expect(read(cut, middle - 1, TOP, 1).light).toBe(0);
  });

  it("keeps the home's own lamps apart", () => {
    const data = bake(floor, floor, [{ ...lamp, home: true }]);
    expect(read(data, middle, TOP, 1).light).toBe(0);
    expect(data[(middle * CELLS + 12 + TOP * 4 + 1) * 4]).toBeGreaterThan(0);
  });
});
