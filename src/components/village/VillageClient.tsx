"use client";

import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter } from "next/navigation";
import { useVault } from "@/app/files/useVault";
import { MeSealed } from "@/components/MeSealed";
import { useAgenda } from "@/components/useAgenda";
import { useMeals } from "@/components/useMeals";
import { useTodo } from "@/components/useTodo";
import { sydneyToday } from "@/lib/fin";
import type { RiQuote } from "@/lib/quotes";
import { LAUNCH_KEY } from "@/lib/villagelaunch";
import {
  HOUSE_PLACES,
  VILLAGE_PLACES,
  agendaWall,
  kitchenSteams,
  lanternLit,
  rankWall,
  villageRank,
  type AgendaWallStatus,
  type Place,
} from "@/lib/village";
import type { VillageScene, Where } from "./scene";

/** "HH:MM" on the Sydney wall clock — what the agenda wall dims the past against. */
const SYDNEY_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Australia/Sydney",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// The per-device launch switch lives in localStorage; React reads it through an
// external-store subscription so the server render (no storage) and the first
// client render agree, and a flip re-renders.
const launchListeners = new Set<() => void>();
const launchStore = {
  subscribe(fn: () => void) {
    launchListeners.add(fn);
    return () => launchListeners.delete(fn);
  },
  get: () => window.localStorage.getItem(LAUNCH_KEY),
  set(on: boolean) {
    if (on) window.localStorage.setItem(LAUNCH_KEY, "1");
    else window.localStorage.removeItem(LAUNCH_KEY);
    launchListeners.forEach((fn) => fn());
  },
};

/**
 * The village's React half: the title card (the me-block in its title variant),
 * the place list, the unlock box, and the data the scene draws — the agenda on the
 * left wall, the rank on the right, the needs-doing lantern and the kitchen steam.
 * The scene itself is a dynamic import, so three.js loads with this page only.
 *
 * Locked, every sealed thing reads as unknown — dots, a sealed wall, a dark
 * lantern, no steam — never as "all fine".
 */
export function VillageClient({
  offline,
  name,
  rankWord,
  quote,
  glance,
  today: serverToday,
  pixelFont,
}: {
  offline: boolean;
  name: string;
  rankWord: string | null;
  quote: RiQuote | null;
  glance: { rank: number; stage: string } | null;
  today: string;
  pixelFont: string;
}) {
  const router = useRouter();
  const vault = useVault(offline);

  // The app stays open all day: the clock (and with it the day) is re-read every
  // half minute rather than trusted from the server render.
  const [clock, setClock] = useState<{ today: string; now: string | null }>({
    today: serverToday,
    now: null,
  });
  useEffect(() => {
    const read = () => {
      const d = new Date();
      setClock({ today: sydneyToday(d), now: SYDNEY_TIME.format(d) });
    };
    const first = window.setTimeout(read, 0);
    const every = window.setInterval(read, 30_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(every);
    };
  }, []);
  const { today, now } = clock;

  const agenda = useAgenda(offline, today);
  const todo = useTodo(offline);
  const meals = useMeals(offline);

  // --- what the scene draws ---
  const agendaStatus: AgendaWallStatus = offline ? "offline" : agenda.status;
  const leftWall = useMemo(
    () =>
      agendaWall({
        status: agendaStatus,
        cfg: agenda.cfg,
        today,
        now,
        seqAlarm: agenda.seqAlarm,
      }),
    [agendaStatus, agenda.cfg, today, now, agenda.seqAlarm],
  );
  const rightWall = useMemo(
    () => rankWall({ rank: glance?.rank ?? null, shade: rankWord }),
    [glance, rankWord],
  );
  const lantern = lanternLit(todo.cfg);
  const steam = kitchenSteams(meals.cfg, today);

  // --- the scene ---
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<VillageScene | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [where, setWhere] = useState<Where>("village");
  const [hovered, setHovered] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const rank = villageRank(glance?.rank);

  // --- going places ---
  const go = (to: Where) => {
    if (sceneRef.current) sceneRef.current.go(to);
    else setWhere(to); // no scene: the list switches on its own
  };
  const activate = (p: Place) => {
    if (p.kind === "enter") return go("house");
    if (p.kind === "exit") return go("village");
    if (p.kind === "sealed") {
      setToast("the mind realm — designed later");
      return;
    }
    if (p.href) router.push(p.href);
  };

  // the scene's click handler is bound once, at creation; an effect event always
  // reaches the latest `activate` (router, current world) without rebuilding it
  const onPick = useEffectEvent((p: Place) => activate(p));

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let scene: VillageScene | null = null;
    (async () => {
      try {
        // the walls are painted on a canvas, which can't wait for a webfont on
        // its own — load the pixel face first
        await document.fonts.load(`54px ${pixelFont}`).catch(() => undefined);
        const { createVillageScene } = await import("./scene");
        if (cancelled) return;
        scene = createVillageScene(host, {
          rank,
          fontFamily: pixelFont,
          reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)")
            .matches,
          onPick: (p) => onPick(p),
          onHover: setHovered,
          onWhere: setWhere,
        });
        sceneRef.current = scene;
        setReady(true);
      } catch (err) {
        // no WebGL (or a driver that refuses it): the place list still works
        console.error("[village] scene failed:", err);
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      scene?.dispose();
      sceneRef.current = null;
    };
  }, [rank, pixelFont]);

  useEffect(() => {
    if (ready) sceneRef.current?.setWalls(leftWall, rightWall);
  }, [ready, leftWall, rightWall]);
  useEffect(() => {
    if (ready) sceneRef.current?.setSignals({ lantern, steam });
  }, [ready, lantern, steam]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 1500);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") go("village");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Each sealed reader holds its own vault state, so the first unlock here is
  // followed by a reload: every one of them comes back up already unlocked.
  const [wasLocked, setWasLocked] = useState(vault.status === "locked");
  if (vault.status === "locked" && !wasLocked) setWasLocked(true);
  useEffect(() => {
    if (wasLocked && vault.status === "unlocked") window.location.reload();
  }, [wasLocked, vault.status]);

  const launch =
    useSyncExternalStore(launchStore.subscribe, launchStore.get, () => null) ===
    "1";
  const places = where === "house" ? HOUSE_PLACES : VILLAGE_PLACES;

  return (
    <>
      <div ref={hostRef} className="absolute inset-0" />

      {/* the title card — the me-block, set over the scene */}
      <div className="pointer-events-none absolute inset-x-0 top-5 flex justify-center">
        <div className="pointer-events-auto">
          <MeSealed
            offline={offline}
            name={name}
            rankWord={rankWord}
            quote={quote}
            glance={glance}
            today={today}
            variant="title"
          />
          {vault.status === "locked" && <Unlock vault={vault} />}
        </div>
      </div>

      {where === "house" && (
        <button
          type="button"
          onClick={() => go("village")}
          className="absolute left-4 top-4 border border-hairline px-2 py-1 text-xs text-fg hover:border-(--essence)"
        >
          ← village
        </button>
      )}

      <nav
        aria-label={where === "house" ? "your house" : "the village"}
        className="absolute bottom-4 left-4 min-w-[270px] border border-hairline bg-bg/75 text-xs"
      >
        <p className="border-b border-hairline px-2.5 py-1.5 text-[11px] text-muted">
          {where === "house"
            ? "your house · click a thing"
            : "the village · click a place"}
        </p>
        {places.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => activate(p)}
            onMouseEnter={() => sceneRef.current?.highlight(p.id)}
            onMouseLeave={() => sceneRef.current?.highlight(null)}
            onFocus={() => sceneRef.current?.highlight(p.id)}
            onBlur={() => sceneRef.current?.highlight(null)}
            className={`flex w-full justify-between gap-4 px-2.5 py-0.5 text-left text-fg ${
              hovered === p.id
                ? "bg-[color-mix(in_srgb,var(--essence)_12%,transparent)]"
                : ""
            }`}
          >
            <span>{p.name}</span>
            <span
              className={hovered === p.id ? "text-(--essence)" : "text-muted"}
            >
              {p.hint}
            </span>
          </button>
        ))}
      </nav>

      <div className="absolute bottom-4 right-4 text-right text-[11px] leading-relaxed text-muted">
        {failed ? (
          <p>the scene couldn&apos;t start here — the list still works</p>
        ) : (
          <p>names show near the cursor · hold alt for all</p>
        )}
        <button
          type="button"
          onClick={() => launchStore.set(!launch)}
          className="hover:text-amber"
          title="only this device, only when the installed app starts"
        >
          app opens here:{" "}
          <span className={launch ? "text-fg" : ""}>
            {launch ? "on" : "off"}
          </span>
        </button>
      </div>

      {toast && (
        <p className="absolute left-1/2 top-40 -translate-x-1/2 border border-hairline bg-bg/90 px-3.5 py-1.5 text-xs">
          {toast}
        </p>
      )}
    </>
  );
}

/** The unlock box, small, under the title card — passkey first, the passphrase
 *  behind it, as on every sealed page. */
function Unlock({ vault }: { vault: ReturnType<typeof useVault> }) {
  const [open, setOpen] = useState(false);
  const [pass, setPass] = useState("");
  const btn =
    "border border-hairline px-2 py-0.5 text-xs text-fg hover:border-(--essence) disabled:opacity-50";
  if (!open)
    return (
      <p className="mt-2 text-center">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="text-xs text-muted hover:text-amber"
        >
          unlock to read →
        </button>
      </p>
    );
  return (
    <div className="mx-auto mt-2 flex w-fit items-center gap-2 border border-hairline bg-bg/90 p-2">
      <button
        type="button"
        onClick={() => vault.unlockWithPasskey()}
        disabled={vault.working}
        className={btn}
      >
        passkey
      </button>
      <input
        type="password"
        value={pass}
        disabled={vault.working}
        onChange={(e) => setPass(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && pass && vault.unlock(pass)}
        placeholder="passphrase"
        className="w-40 border border-hairline bg-transparent px-2 py-0.5 text-xs text-fg outline-none focus:border-(--essence)"
      />
      <button
        type="button"
        onClick={() => pass && vault.unlock(pass)}
        disabled={vault.working || !pass}
        className={btn}
      >
        {vault.working ? "deriving…" : "unlock"}
      </button>
      {vault.error && <span className="text-xs text-down">{vault.error}</span>}
    </div>
  );
}
