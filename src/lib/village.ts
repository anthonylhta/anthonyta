/**
 * The village — the owner's desktop home drawn as a voxel diorama (/village).
 *
 * Everything here is plain data and pure functions: which places exist and where
 * they lead, how the rank changes the LOOK of the land (never what it lets you
 * reach), and the words the two aperture walls carry. The three.js scene draws
 * what this module decides; nothing in here touches the DOM or WebGL, so the
 * decisions are testable without a browser.
 */
import {
  dayLabel,
  upcoming,
  type AgendaConfig,
  type AgendaEvent,
} from "@/lib/agenda";
import {
  PLATFORM_CORPSES,
  type ApertureEnlightenment,
  type AperturePlatform,
  type EnlightenmentCorpse,
  type PlatformStage,
} from "@/lib/aperture";
import { entriesFor, type MealsConfig } from "@/lib/meals";
import type { TodoConfig } from "@/lib/todo";

// --- rank → look -----------------------------------------------------------------

/** The five looks the land has. Rank changes how the village looks — its size,
 *  its trees, its roofs — and never which places it holds. */
export type VillageRank = 1 | 2 | 3 | 4 | 5;

/** A seal's rank as the village draws it: no seal reads as rank 1, and every
 *  rank past 5 (the immortal ranks) keeps rank 5's land — there is no sixth look. */
export function villageRank(rank: number | null | undefined): VillageRank {
  if (rank === null || rank === undefined || !Number.isFinite(rank)) return 1;
  return Math.min(5, Math.max(1, Math.floor(rank))) as VillageRank;
}

export interface VillageLook {
  /** Half the land's width, in voxels. */
  half: number;
  /** The essence pool's radius, in voxels. */
  pool: number;
  trees: number;
  flowers: number;
  /** Villagers on the roads (rank 3 up). */
  folk: number;
  /** The colour the world glows in — the metal tier's canon colour. The me-block's
   *  stage shade (e.g. black green) is too dark to light a pool, so the land wears
   *  the tier's bright first shade instead. */
  essence: string;
  /** The rank's metal tier, as the rank wall prints it. */
  family: string;
}

export const LOOKS: Record<VillageRank, VillageLook> = {
  1: {
    half: 12,
    pool: 2.6,
    trees: 4,
    flowers: 10,
    folk: 0,
    essence: "#6fbf8f",
    family: "green copper",
  },
  2: {
    half: 13,
    pool: 2.9,
    trees: 7,
    flowers: 22,
    folk: 0,
    essence: "#e0553f",
    family: "red steel",
  },
  3: {
    half: 14,
    pool: 3.2,
    trees: 10,
    flowers: 36,
    folk: 3,
    essence: "#e9edef",
    family: "white silver",
  },
  4: {
    half: 15,
    pool: 3.5,
    trees: 13,
    flowers: 52,
    folk: 5,
    essence: "#eed069",
    family: "yellow gold",
  },
  5: {
    half: 16,
    pool: 3.8,
    trees: 17,
    flowers: 70,
    folk: 8,
    essence: "#9a6fd0",
    family: "purple crystal",
  },
};

// --- places ------------------------------------------------------------------------

/** The three worlds the scene can stand in. */
export type VillageWhere = "village" | "house" | "shrine";

/** What clicking a place does: open a page, walk into another world, walk back
 *  out to the village, or nothing — a `look` place is there to be hovered and read. */
export type PlaceKind = "link" | "enter" | "exit" | "look";

export interface Place {
  /** The id the scene tags its voxels with. */
  id: string;
  name: string;
  kind: PlaceKind;
  /** Where a `link` goes. */
  href?: string;
  /** Which world an `enter` walks into. */
  to?: VillageWhere;
  /** The right-hand column of the place list (and the hover tip's second half). */
  hint: string;
  /** Hoverable in the scene but left off the place list (the method tablets,
   *  the harvests — ten rows of them would bury the list). */
  unlisted?: boolean;
}

const link = (id: string, name: string, href: string, hint = href): Place => ({
  id,
  name,
  kind: "link",
  href,
  hint,
});

/** The village square: the house, then every other door the hub has. */
export const VILLAGE_PLACES: readonly Place[] = [
  {
    id: "house",
    name: "your house",
    kind: "enter",
    to: "house",
    hint: "enter →",
  },
  link("sea", "essence pool", "/aperture"),
  link("gu", "gu house", "/gu"),
  link("library", "library pavilion", "/novels"),
  link("parlour", "mahjong parlour", "/riichi"),
  link("board", "notice board", "/reader"),
  link("post", "hiring post", "/jobs"),
  link("counting", "counting house", "/portfolio"),
  link("array", "formation array", "/system"),
  link("gate", "village gate", "/transit"),
  {
    id: "shrine",
    name: "the mind shrine",
    kind: "enter",
    to: "shrine",
    hint: "enter →",
  },
];

/** Inside the house: the body and the day. */
export const HOUSE_PLACES: readonly Place[] = [
  link("training", "training corner", "/gym"),
  link("kitchen", "kitchen", "/meals"),
  link("bed", "bed + scale", "/aperture", "/aperture · vessel"),
  link("desk", "desk + calendar", "/agenda"),
  link("todo", "needs-doing board", "/", "/ · needs-doing"),
  link("tray", "inbox tray", "/files"),
  link("chest", "sealed chest", "/vault"),
  { id: "door", name: "door", kind: "exit", hint: "← village" },
];

// --- the mind shrine ---------------------------------------------------------------

/** One of the three figures on the platform: a corpse of the mind ladder. */
export interface ShrineFigure {
  corpse: (typeof PLATFORM_CORPSES)[number];
  stage: PlatformStage;
  /** The day the stage was read, when the seal carries one. */
  since: string | null;
}

/**
 * What the shrine draws — the platform the seal carries, read for the scene.
 * Everything comes from the sealed document and the circle store; the scene
 * draws it and decides nothing. `null` (locked, unreachable, or no platform
 * sealed yet) draws the platform empty: the shape of the place, nothing of what
 * stands on it.
 */
export interface ShrineState {
  /** Always three, in canonical order — a corpse the seal omits is `mortal`. */
  figures: ShrineFigure[];
  /** The skill's level — the circle brightens with it. 1 when no skill is sealed. */
  level: number;
  /** A bar stands in the circle right now (the store allows at most one). */
  open: boolean;
  /** Bars met so far: the seal's count plus any met since the last seal. */
  met: number;
  /** One lantern per harvest, coloured by the corpse it belongs to (null = none). */
  harvests: (EnlightenmentCorpse | null)[];
  /** The pages of the method, one per tablet, at most ten. */
  method: string[];
}

/** How many tablets stand round the platform's edge, and lanterns hang above it. */
export const SHRINE_TABLETS = 10;
export const SHRINE_LANTERNS = 12;

export function shrineState(input: {
  platform: AperturePlatform | undefined;
  enlightenments: readonly ApertureEnlightenment[] | undefined;
  /** A bar is open in the circle store right now. */
  open: boolean;
  /** Bars met since the last seal (the store's unsealed met rows). */
  metSince: number;
}): ShrineState | null {
  const { platform } = input;
  if (!platform) return null;
  const figures = PLATFORM_CORPSES.map((corpse) => {
    const r = platform.realms.find((x) => x.corpse === corpse);
    return {
      corpse,
      stage: r?.stage ?? "mortal",
      since: r?.since ?? null,
    } satisfies ShrineFigure;
  });
  return {
    figures,
    level: platform.skill?.level ?? 1,
    open: input.open,
    met: (platform.skill?.points.barsMet ?? 0) + input.metSince,
    harvests: (input.enlightenments ?? [])
      .slice(0, SHRINE_LANTERNS)
      .map((e) => e.corpse ?? null),
    method: (platform.method ?? []).slice(0, SHRINE_TABLETS),
  };
}

/** What each corpse is, in the ladder's words — the hover's first line. */
const LAYER: Record<ShrineFigure["corpse"], string> = {
  本我: "the reactive layer",
  自我: "the installed beliefs",
  超我: "the relational binds",
};

/**
 * The shrine's places: the three figures and the circle on the list, the tablets
 * and the lanterns hoverable but unlisted, and the way back out. Locked, only the
 * way out — nothing on the platform is named.
 */
export function shrinePlaces(s: ShrineState | null): Place[] {
  const out: Place = {
    id: "leave",
    name: "the way back",
    kind: "exit",
    hint: "← village",
  };
  if (!s) return [out];
  const figures = s.figures.map(
    (f, i): Place => ({
      id: `figure${i}`,
      name: `${f.corpse} · ${LAYER[f.corpse]}`,
      kind: "look",
      hint:
        f.since && f.stage !== "mortal"
          ? `${f.stage} · since ${wallDate(f.since)}`
          : f.stage,
    }),
  );
  const bars = s.open ? "a bar stands" : "no bar drawn";
  const circle: Place = {
    id: "circle",
    name: "画地为牢",
    kind: "look",
    hint: `lv${s.level} · ${bars} · ${s.met} met`,
  };
  const tablets = s.method.map(
    (line, i): Place => ({
      id: `tablet${i}`,
      name: `the method · ${i + 1}/${s.method.length}`,
      kind: "look",
      hint: line,
      unlisted: true,
    }),
  );
  const lanterns = s.harvests.map(
    (c, i): Place => ({
      id: `harvest${i}`,
      name: "a harvest",
      kind: "look",
      hint: c ?? "unclassed",
      unlisted: true,
    }),
  );
  return [...figures, circle, ...tablets, ...lanterns, out];
}

// --- the walls -------------------------------------------------------------------

/** One line of wall text. `tone` picks the ink: the essence (default), the muted
 *  warm grey, the down red, or the foreground. `alpha` dims a line in place. */
export interface WallLine {
  text: string;
  size: number;
  tone?: "essence" | "muted" | "down" | "fg";
  alpha?: number;
}

/** What the agenda wall knows about the schedule. `offline` is the store being
 *  off entirely (no R2 — local dev): there is no schedule to want. */
export type AgendaWallStatus =
  | "offline"
  | "locked"
  | "loading"
  | "unreachable"
  | "tamper"
  | "ready";

/** Rows the wall draws before it summarises the tail — the home glance's count. */
export const WALL_ROWS = 5;
/** How far ahead the wall looks — the home glance's horizon. */
export const WALL_HORIZON_DAYS = 14;

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];

/** The wall's header: "wed 10 dec". UTC math on the date string, like every day
 *  label in the agenda — no clock is consulted. */
export function wallDate(today: string): string {
  const d = new Date(`${today}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** Whether an event is already behind us: only today's timed events can be, and
 *  one is past once its end (or, with no end, its start) is before `now`. */
export function isPast(
  e: AgendaEvent,
  today: string,
  now: string | null,
): boolean {
  if (now === null || e.date !== today || e.start === undefined) return false;
  return (e.end ?? e.start) < now;
}

/** The left wall: the date, then the agenda glance in the wall's own register. */
export function agendaWall(input: {
  status: AgendaWallStatus;
  cfg: AgendaConfig | null;
  today: string;
  /** "HH:MM" in Sydney, or null before the client clock has been read. */
  now: string | null;
  seqAlarm: boolean;
}): WallLine[] {
  const { status, cfg, today, now, seqAlarm } = input;
  const out: WallLine[] = [{ text: wallDate(today), size: 96 }];
  switch (status) {
    case "offline":
      return out; // no store, no schedule — the date alone
    case "locked":
      return [
        ...out,
        { text: "agenda ···", size: 50, tone: "muted" },
        {
          text: "◆ sealed — unlock to read",
          size: 40,
          tone: "muted",
          alpha: 0.6,
        },
      ];
    case "loading":
      return [...out, { text: "decrypting…", size: 50, tone: "muted" }];
    case "unreachable":
      return [
        ...out,
        { text: "vault unreachable — reload to retry", size: 44, tone: "down" },
      ];
    case "tamper":
      return [
        ...out,
        { text: "cannot decrypt — lock and unlock", size: 44, tone: "down" },
      ];
  }
  if (seqAlarm)
    out.push({
      text: "⚠ rollback alarm — check another device",
      size: 40,
      tone: "down",
      alpha: 0.95,
    });
  const list = cfg ? upcoming(cfg, today, WALL_HORIZON_DAYS) : [];
  if (list.length === 0)
    return [...out, { text: "nothing ahead", size: 50, tone: "muted" }];
  const next = list.find(
    (e) => e.date === today && e.start !== undefined && !isPast(e, today, now),
  );
  for (const e of list.slice(0, WALL_ROWS)) {
    // fixed columns: marker, day, start (or "all day"), title — the wall cuts
    // anything too long with an ellipsis, so the title can run as long as it is
    const text = `${e === next ? "▸" : " "} ${dayLabel(e.date, today).padEnd(7)}${(e.start ?? "all day").padEnd(8)}${e.title}`;
    const alpha = isPast(e, today, now) ? 0.32 : e.date === today ? 0.95 : 0.62;
    out.push({ text, size: 40, alpha });
  }
  if (list.length > WALL_ROWS)
    out.push({
      text: `  +${list.length - WALL_ROWS} more within ${WALL_HORIZON_DAYS}d`,
      size: 38,
      tone: "muted",
      alpha: 0.8,
    });
  return out;
}

/** The right wall: whose land this is and how far along. No seal → it says so. */
export function rankWall(input: {
  rank: number | null;
  shade: string | null;
}): WallLine[] {
  const out: WallLine[] = [{ text: "the village", size: 84 }];
  if (input.rank === null)
    return [...out, { text: "no seal yet", size: 50, tone: "muted" }];
  const r = villageRank(input.rank);
  out.push({ text: `rank ${input.rank} · ${LOOKS[r].family}`, size: 50 });
  if (input.shade)
    out.push({ text: input.shade, size: 44, tone: "muted", alpha: 0.8 });
  return out;
}

// --- the ambient signals -----------------------------------------------------------

/** The house's door lantern (and the board's pin inside) burns while anything on
 *  the needs-doing list is still open. A list that can't be read is NOT lit:
 *  dark means "nothing known", never "all fine" — so locked stays dark too. */
export function lanternLit(cfg: TodoConfig | null): boolean {
  return cfg !== null && cfg.items.some((i) => !i.done);
}

/** The kitchen steams while nothing has been logged for today — the meal log
 *  calling — but not before `from`: past midnight the day is new and nobody has
 *  missed a meal yet. Unreadable → no steam, for the same reason as the lantern. */
export function kitchenSteams(
  cfg: MealsConfig | null,
  today: string,
  now: string | null,
  from: string,
): boolean {
  if (cfg === null || now === null || now < from) return false;
  return entriesFor(cfg, today).length === 0;
}
