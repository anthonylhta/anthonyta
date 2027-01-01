/**
 * The year on Gu Yue: what its grass, trees and flowers wear in each season, what
 * falls from the trees, and the snow. Which season a day is in is `lib/villagesky`.
 */
import * as THREE from "three";
import type { Season } from "@/lib/villagesky";
import { chance } from "./drift";
import { BLOSSOM_SHADES, G, TUFT_SHADES } from "./guyue";
import type { Glow, Vox } from "./voxels";

type Role = "grass" | "tree" | "leaf" | "stalk" | "tuft";

export interface Dress {
  /** The colours of each thing that turns; what isn't named keeps its own. */
  wear: Partial<Record<Role, readonly string[]>>;
  /** What comes off the trees: how many at once, and their colours. */
  falling: {
    count: number;
    petals: readonly string[];
    leaves: readonly string[];
  };
  snow: boolean;
}

const GREENS = ["#3f7d40", "#4c8d49", "#367038", "#5a9a50"];

export const YEAR: Record<Season, Dress> = {
  spring: {
    wear: {
      grass: ["#58803f", "#648c46", "#50763a", "#6e9a4e"],
      tree: BLOSSOM_SHADES,
      leaf: ["#62a552", "#7cba5f", "#54964a"],
      tuft: ["#f4eee0", "#f0c4d4", "#f6cf6a", "#c9a8e0"],
    },
    falling: {
      count: 34,
      petals: ["#f4cbda", "#eebccd", "#e6aac2"],
      leaves: ["#f4cbda", "#9cc46a", "#eebccd"],
    },
    snow: false,
  },
  summer: {
    wear: {
      // green, with a little red fruit
      tree: [...GREENS, ...GREENS, ...GREENS, ...GREENS, "#c2452f"],
    },
    falling: {
      count: 8,
      petals: ["#6ea456", "#5a9a50", "#8fb65a"],
      leaves: ["#8fb65a", "#a9bd62", "#7fae57"],
    },
    snow: false,
  },
  autumn: {
    wear: {
      grass: ["#8a7c3c", "#968645", "#7a7238", "#a08f4a"],
      tree: ["#d2582c", "#e07a32", "#b8412a", "#e6a03c"],
      leaf: ["#8f9a44", "#a8a24a", "#7c8a40"],
      stalk: ["#a39a4c", "#b0a556", "#8f8c44"],
      tuft: ["#e6a03c", "#d2582c", "#c9b45a", "#a8783a"],
    },
    falling: {
      count: 52,
      petals: ["#e07a32", "#d2582c", "#e6a03c"],
      leaves: ["#c9a048", "#b98a3c", "#a8a24a"],
    },
    snow: false,
  },
  winter: {
    wear: {
      grass: ["#56634c", "#606c54", "#4e5b46", "#69745c"],
      tree: ["#c3d4f0", "#b3c6e8", "#d2e0f6"],
      leaf: ["#4f7a52", "#5d8a5e", "#456e4a"],
      stalk: ["#7f9160", "#8a9c6a", "#738558"],
      tuft: ["#dfe6ee"],
    },
    falling: { count: 0, petals: ["#dfe6ee"], leaves: ["#dfe6ee"] },
    snow: true,
  },
};

/** What a voxel or a small piece is, if it turns with the year. */
export function roleOf(v: Vox | Glow): Role | null {
  if (v.soft) return "tree";
  const small = "kind" in v;
  if (!small) return G.grass.includes(v.c) ? "grass" : null;
  if (G.leaf.includes(v.c)) return "leaf";
  if (G.stalk.includes(v.c)) return v.s < 0.3 ? "tuft" : "stalk";
  return v.s < 0.3 && TUFT_SHADES.includes(v.c) ? "tuft" : null;
}

const FLAKES = 260;

export interface SeasonMoment {
  season: Season;
  t: number;
  night: number;
  rain: boolean;
}

/** Dress `meshes` by the season, and let it snow over `scene`. */
export function createSeasons(
  scene: THREE.Scene,
  meshes: readonly THREE.InstancedMesh[],
  still: boolean,
) {
  const turning = meshes.map((mesh) => ({
    mesh,
    coats: (mesh.userData.list as Vox[]).flatMap((v, i) => {
      const role = roleOf(v);
      return role ? [{ i, role, own: v.c }] : [];
    }),
  }));
  const white = new THREE.MeshBasicMaterial();
  const flakes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    white,
    FLAKES,
  );
  flakes.frustumCulled = false;
  flakes.visible = false;
  scene.add(flakes);
  const c = new THREE.Color();
  const m = new THREE.Matrix4();
  let worn: Season | null = null;
  const dress = (season: Season) => {
    worn = season;
    const { wear } = YEAR[season];
    for (const { mesh, coats } of turning) {
      for (const { i, role, own } of coats) {
        const set = wear[role];
        mesh.setColorAt(
          i,
          c.set(set ? set[Math.floor(chance(i, 7) * set.length)] : own),
        );
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  };
  return ({ season, t, night, rain }: SeasonMoment) => {
    if (season !== worn) dress(season);
    flakes.visible = YEAR[season].snow && !rain && !still;
    if (!flakes.visible) return;
    white.color.set("#e6edf6").multiplyScalar(0.95 - night * 0.3);
    for (let i = 0; i < FLAKES; i++) {
      const k = (t * (0.055 + chance(i, 1) * 0.04) + chance(i, 2)) % 1;
      const size = 0.035 + chance(i, 3) * 0.04;
      const s = size * Math.min(1, k * 10, (1 - k) * 12);
      m.makeScale(s, s, s).setPosition(
        (chance(i, 4) - 0.5) * 13 + Math.sin(t * 0.7 + i) * 0.35 - k * 0.8,
        10 - k * 9.6,
        (chance(i, 5) - 0.5) * 13 + Math.cos(t * 0.6 + i * 2) * 0.35,
      );
      flakes.setMatrixAt(i, m);
    }
    flakes.instanceMatrix.needsUpdate = true;
  };
}
