import { beforeEach, describe, expect, it, vi } from "vitest";
import { useFin } from "@/app/portfolio/useFin";
import { useAgenda } from "@/components/useAgenda";
import { useMeals } from "@/components/useMeals";
import { useRoutine } from "@/components/useRoutine";
import { useStudy } from "@/components/useStudy";
import { useTodo } from "@/components/useTodo";
import { EMPTY_AGENDA_CONFIG } from "@/lib/agenda";
import type { FinConfig } from "@/lib/fin";
import { EMPTY_MEALS_CONFIG } from "@/lib/meals";
import { EMPTY_ROUTINE } from "@/lib/routine";
import { EMPTY_STUDY } from "@/lib/study";
import { EMPTY_TODO_CONFIG } from "@/lib/todo";

/**
 * The sealed write counter across several saves in one visit: every save must
 * write one more than the last, or an older copy from the same visit could be
 * served back without the rollback check noticing.
 *
 * The hooks run on a few lines of stand-in React (state slots and effects, no
 * DOM), over an in-memory store and a vault that seals nothing.
 */
const react = vi.hoisted(() => {
  const slots: unknown[] = [];
  let at = 0;
  let dirty = false;
  let queue: (() => void)[] = [];
  return {
    reset() {
      slots.length = 0;
      queue = [];
    },
    useState(initial: unknown) {
      const i = at++;
      if (!(i in slots))
        slots[i] = typeof initial === "function" ? initial() : initial;
      const set = (v: unknown) => {
        const next = typeof v === "function" ? v(slots[i]) : v;
        if (Object.is(next, slots[i])) return;
        slots[i] = next;
        dirty = true;
      };
      return [slots[i], set];
    },
    useEffect(run: () => void, deps?: unknown[]) {
      const i = at++;
      const before = slots[i] as unknown[] | undefined;
      if (before && deps?.every((d, k) => Object.is(d, before[k]))) return;
      slots[i] = deps ?? [];
      queue.push(run);
    },
    render<T>(hook: () => T): T {
      for (;;) {
        at = 0;
        dirty = false;
        const out = hook();
        for (const run of queue.splice(0)) run();
        if (!dirty) return out;
      }
    },
  };
});
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useState: react.useState,
  useEffect: react.useEffect,
}));
vi.mock("@/app/files/useVault", () => {
  const vault = {
    status: "unlocked",
    openItem: async (bytes: Uint8Array) => ({ bytes }),
    sealItem: async (_meta: unknown, bytes: Uint8Array) => bytes,
  };
  return { useVault: () => vault };
});
const remembered = vi.hoisted(() => [] as (number | undefined)[]);
vi.mock("@/components/SeqAlarm", () => ({
  checkSeqAndRemember: async () => false,
  rememberSavedSeq: (_store: string, cfg: { seq?: number }) =>
    remembered.push(cfg.seq),
}));

interface Sealed {
  cfg: { seq?: number } | null;
  /** One save that changes nothing but the counter. */
  touch: () => Promise<boolean>;
}
/** A copy, so a hook that skips an unchanged save still writes. */
const copy = <T extends object>(base: T): T => ({ ...base });
const over = <T extends { seq?: number }>(
  cfg: T | null,
  save: (apply: (base: T) => T) => Promise<boolean>,
): Sealed => ({ cfg, touch: () => save(copy) });

const EMPTY_FIN: FinConfig = {
  v: 2,
  entries: [],
  invested: [],
  portfolio: null,
};
const TODAY = "2026-03-02";
const STORES: [string, object, () => Sealed][] = [
  [
    "todo",
    EMPTY_TODO_CONFIG,
    () => {
      const h = useTodo(false);
      return over(h.cfg, h.save);
    },
  ],
  [
    "meals",
    EMPTY_MEALS_CONFIG,
    () => {
      const h = useMeals(false);
      return over(h.cfg, h.save);
    },
  ],
  [
    "study",
    EMPTY_STUDY,
    () => {
      const h = useStudy(false);
      return over(h.cfg, h.save);
    },
  ],
  [
    "agenda",
    EMPTY_AGENDA_CONFIG,
    () => {
      const h = useAgenda(false, TODAY);
      return over(h.cfg, h.saveConfig);
    },
  ],
  [
    "fin",
    EMPTY_FIN,
    () => {
      const h = useFin(false);
      return over(h.cfg, h.save);
    },
  ],
  [
    "routine",
    EMPTY_ROUTINE,
    () => {
      const h = useRoutine(false);
      return over(h.cfg, h.save);
    },
  ],
];

/** The store: one envelope, refusing a blind first write over a standing one. */
let stored: string | null;
const storedSeq = () => (JSON.parse(stored ?? "{}") as { seq?: number }).seq;

beforeEach(() => {
  react.reset();
  remembered.length = 0;
  stored = null;
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    if (init?.method !== "PUT")
      return new Response(stored, { status: stored === null ? 404 : 200 });
    const overwrite = Object.keys(init.headers ?? {}).some((h) =>
      h.endsWith("-overwrite"),
    );
    if (stored !== null && !overwrite)
      return new Response(null, { status: 409 });
    stored = await (init.body as Blob).text();
    return new Response(null, { status: 204 });
  });
});

describe.each(STORES)("the %s store's write counter", (_name, empty, hook) => {
  const load = async () => {
    react.render(hook);
    await vi.waitFor(() => expect(react.render(hook).cfg).not.toBeNull());
  };
  const saveOnce = async () => {
    expect(await react.render(hook).touch()).toBe(true);
    return storedSeq();
  };

  it("goes up by one on every save of a visit", async () => {
    stored = JSON.stringify({ ...empty, seq: 10 });
    await load();
    expect([await saveOnce(), await saveOnce(), await saveOnce()]).toEqual([
      11, 12, 13,
    ]);
    expect(remembered).toEqual([11, 12, 13]);
    expect(react.render(hook).cfg?.seq).toBe(13);
  });

  it("starts at one on a first run", async () => {
    await load();
    expect([await saveOnce(), await saveOnce()]).toEqual([1, 2]);
  });

  it("counts on from another device's save after a conflict", async () => {
    await load();
    stored = JSON.stringify({ ...empty, seq: 20 });
    expect([await saveOnce(), await saveOnce()]).toEqual([21, 22]);
  });
});
