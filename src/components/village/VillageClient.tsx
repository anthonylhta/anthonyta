"use client";

import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useRouter } from "next/navigation";
import { useVault } from "@/app/files/useVault";
import { MeSealed } from "@/components/MeSealed";
import { useAgenda } from "@/components/useAgenda";
import { useApertureDoc } from "@/components/useApertureDoc";
import { useMeals } from "@/components/useMeals";
import { useRoutine } from "@/components/useRoutine";
import { useTodo } from "@/components/useTodo";
import { sydneyToday } from "@/lib/fin";
import type { RiQuote } from "@/lib/quotes";
import { RoutineHours } from "./RoutineHours";
import { useCircleRead } from "./useCircleRead";
import { setVillageHome, useVillageHome } from "./useVillageHome";
import {
  LOOKS,
  agendaWall,
  kitchenSteams,
  lanternLit,
  rankWall,
  shrinePlaces,
  shrineState,
  villageRank,
  type AgendaWallStatus,
  type Place,
} from "@/lib/village";
import { mealsFrom } from "@/lib/routine";
import { LEFT_KEY, formatLeft, parseLeft, whatHeDoes } from "@/lib/villagelife";
import { VILLAGE_AT, placeRank } from "@/lib/villageplace";
import { clockHour, skyLook } from "@/lib/villagesky";
import type { VillageScene, Where } from "./scene";

/** How often the sky asks for the weather again — the connector's own cache life. */
const WEATHER_EVERY_MS = 15 * 60_000;

/** "HH:MM" on the Sydney wall clock — what the agenda wall dims the past against. */
const SYDNEY_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Australia/Sydney",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * The village's React half: the title card (the me-block in its title variant),
 * the place list, the unlock box, and the data the scene draws — the agenda on the
 * left wall, the rank on the right, the needs-doing lantern, the kitchen steam,
 * and the mind shrine's platform (the sealed document's `platform`, its harvests,
 * and the circle store, read only).
 * The scene itself is a dynamic import, so three.js loads with this page only.
 *
 * Locked, every sealed thing reads as unknown — dots, a sealed wall, a dark
 * lantern, no steam, an empty platform — never as "all fine".
 */
export function VillageClient({
  offline,
  name,
  rankWord,
  quote,
  glance,
  today: serverToday,
  weatherCode,
  pixelFont,
}: {
  offline: boolean;
  name: string;
  rankWord: string | null;
  quote: RiQuote | null;
  glance: { rank: number; stage: string } | null;
  today: string;
  /** The WMO weather code at render time. */
  weatherCode: number;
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

  // The weather goes stale the same way. A miss keeps the last sky.
  const [weather, setWeather] = useState(weatherCode);
  useEffect(() => {
    const every = window.setInterval(async () => {
      try {
        const res = await fetch("/api/weather");
        if (!res.ok) return;
        const { code } = (await res.json()) as { code?: unknown };
        if (typeof code === "number") setWeather(code);
      } catch {
        // offline for a moment: the sky stays as it was
      }
    }, WEATHER_EVERY_MS);
    return () => window.clearInterval(every);
  }, []);

  const agenda = useAgenda(offline, today);
  const todo = useTodo(offline);
  const meals = useMeals(offline);
  const routine = useRoutine(offline);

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
  // The place is the current rank's. Looking back shows the last one left behind,
  // in its own colours, until the page is opened again.
  const rankNow = villageRank(glance?.rank);
  const [lookingBack, setLookingBack] = useState(false);
  const canLookBack = placeRank(rankNow) > 1;
  const rank = lookingBack && canLookBack ? 1 : rankNow;
  const place = VILLAGE_AT[placeRank(rank)];
  const rightWall = useMemo(
    () =>
      rank === rankNow
        ? rankWall({
            place: place.wall,
            rank: glance?.rank ?? null,
            shade: rankWord,
          })
        : rankWall({ place: place.wall, rank, shade: null }),
    [glance, rankWord, rank, rankNow, place],
  );
  const lantern = lanternLit(todo.cfg);
  const steam = kitchenSteams(meals.cfg, today, now, mealsFrom(routine.cfg));

  // what the figure is doing — nothing until every reader has answered, so he
  // isn't put somewhere on half the facts and moved a second later
  const locked = vault.status !== "unlocked";
  const answered = locked
    ? vault.status !== "loading"
    : (routine.cfg !== null || routine.dataErr !== null) &&
      (meals.cfg !== null || meals.dataErr !== null) &&
      agenda.status !== "loading";
  const doing =
    now === null || !answered
      ? null
      : whatHeDoes({
          locked,
          today,
          now,
          routine: routine.cfg,
          agenda: agenda.cfg,
          meals: meals.cfg,
        });

  // the shrine reads the sealed document; the money rider stays closed
  const aperture = useApertureDoc(offline, { fin: false });
  const circle = useCircleRead(aperture.doc, aperture.openItem);
  const shrine = useMemo(
    () =>
      shrineState({
        platform: aperture.doc?.sealed.platform,
        enlightenments: aperture.doc?.sealed.enlightenments,
        open: circle.open,
        metSince: circle.metSince,
      }),
    [aperture.doc, circle.open, circle.metSince],
  );

  // --- the scene ---
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<VillageScene | null>(null);
  // counts the scenes built, so each new one is told everything again
  const [ready, setReady] = useState(0);
  const [failed, setFailed] = useState(false);
  const [where, setWhere] = useState<Where>("village");
  const [hovered, setHovered] = useState<string | null>(null);

  // --- going places ---
  const go = (to: Where) => {
    if (sceneRef.current) sceneRef.current.go(to);
    else setWhere(to); // no scene: the list switches on its own
  };
  const activate = (p: Place) => {
    if (p.kind === "enter") return go(p.to ?? "house");
    if (p.kind === "exit") return go("village");
    if (p.kind === "look") return; // read on hover; nothing to open (yet)
    if (!p.href) return;
    if (where !== "shrine") {
      try {
        sessionStorage.setItem(LEFT_KEY, formatLeft({ where, id: p.id }));
      } catch {
        // storage refused: he just won't be waiting there
      }
    }
    router.push(p.href);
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
        let left: string | null = null;
        try {
          left = sessionStorage.getItem(LEFT_KEY);
          sessionStorage.removeItem(LEFT_KEY);
        } catch {
          // storage refused: he starts wherever his day has him
        }
        scene = createVillageScene(host, {
          leftAt: parseLeft(left),
          rank,
          fontFamily: pixelFont,
          reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)")
            .matches,
          onPick: (p) => onPick(p),
          onHover: setHovered,
          onWhere: setWhere,
        });
        sceneRef.current = scene;
        setReady((n) => n + 1);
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
    if (ready && now !== null)
      sceneRef.current?.setSky(today, clockHour(now), skyLook(weather));
  }, [ready, today, now, weather]);
  useEffect(() => {
    if (ready) sceneRef.current?.setSignals({ lantern, steam });
  }, [ready, lantern, steam]);
  useEffect(() => {
    if (ready) sceneRef.current?.setDoing(doing);
  }, [ready, doing]);
  useEffect(() => {
    if (ready) sceneRef.current?.setShrine(shrine);
  }, [ready, shrine]);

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

  const launch = useVillageHome();
  const [listOpen, setListOpen] = useState(false);
  const places =
    where === "house"
      ? place.house
      : where === "shrine"
        ? shrinePlaces(shrine).filter((p) => !p.unlisted)
        : place.square;
  const heading =
    where === "house"
      ? `${place.home} · click a thing`
      : where === "shrine"
        ? shrine
          ? "the mind shrine · hover to read"
          : "the mind shrine · sealed"
        : `${place.name} · click a place`;

  return (
    <div
      className="contents"
      style={
        lookingBack
          ? ({ "--essence": LOOKS[rank].essence } as CSSProperties)
          : undefined
      }
    >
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

      {where !== "village" && (
        <button
          type="button"
          onClick={() => go("village")}
          className="absolute left-4 top-4 border border-hairline px-2 py-1 text-xs text-fg hover:border-(--essence) max-sm:top-44"
        >
          {place.back}
        </button>
      )}

      {/* side by side on a screen with room; on a phone the list sits over the notes */}
      <div className="pointer-events-none absolute inset-x-4 bottom-4 flex items-end justify-between gap-2 *:pointer-events-auto max-sm:flex-col max-sm:items-start">
        <nav
          aria-label={
            where === "house"
              ? place.home
              : where === "shrine"
                ? "the mind shrine"
                : place.name
          }
          className="min-w-[270px] border max-sm:w-full border-hairline bg-bg/75 text-xs"
        >
          <p className="border-b border-hairline px-2.5 py-1.5 text-[11px] text-muted max-sm:hidden">
            {heading}
          </p>
          {/* on a phone the list folds to this one bar, so the place is in view */}
          <button
            type="button"
            aria-expanded={listOpen}
            onClick={() => setListOpen(!listOpen)}
            className="flex w-full justify-between gap-4 px-2.5 py-2 text-left text-[11px] text-muted sm:hidden"
          >
            <span>{heading}</span>
            <span>{listOpen ? "close ▴" : "places ▾"}</span>
          </button>
          <div className={listOpen ? "" : "max-sm:hidden"}>
            {places.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setListOpen(false);
                  activate(p);
                }}
                onMouseEnter={() => sceneRef.current?.highlight(p.id)}
                onMouseLeave={() => sceneRef.current?.highlight(null)}
                onFocus={() => sceneRef.current?.highlight(p.id)}
                onBlur={() => sceneRef.current?.highlight(null)}
                className={`flex w-full justify-between gap-4 px-2.5 py-0.5 text-left text-fg max-sm:py-1.5 ${
                  hovered === p.id
                    ? "bg-[color-mix(in_srgb,var(--essence)_12%,transparent)]"
                    : ""
                }`}
              >
                <span>{p.name}</span>
                <span
                  className={
                    hovered === p.id ? "text-(--essence)" : "text-muted"
                  }
                >
                  {p.hint}
                </span>
              </button>
            ))}
            {canLookBack && where === "village" && (
              <button
                type="button"
                onClick={() => {
                  setListOpen(false);
                  setLookingBack(!lookingBack);
                }}
                className="w-full border-t border-hairline px-2.5 py-1 text-left text-muted hover:text-(--essence) max-sm:py-2"
              >
                {lookingBack
                  ? `return · ${VILLAGE_AT[placeRank(rankNow)].name}`
                  : `look back · ${VILLAGE_AT[1].name}`}
              </button>
            )}
          </div>
        </nav>

        <div className="text-right text-[11px] leading-relaxed text-muted max-sm:flex max-sm:flex-wrap max-sm:gap-x-4">
          {failed ? (
            <p>the scene couldn&apos;t start here — the list still works</p>
          ) : (
            <>
              {where !== "shrine" && (
                <p className="max-sm:hidden">
                  click the ground or wasd to walk · e to open
                </p>
              )}
              <p className="max-sm:hidden">
                names show near the cursor · hold alt for all
              </p>
            </>
          )}
          <RoutineHours routine={routine} today={today} />
          <button
            type="button"
            onClick={() => setVillageHome(!launch)}
            className="hover:text-amber"
            title="only this device, only when the installed app starts"
          >
            app opens here:{" "}
            <span className={launch ? "text-fg" : ""}>
              {launch ? "on" : "off"}
            </span>
          </button>
        </div>
      </div>
    </div>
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
