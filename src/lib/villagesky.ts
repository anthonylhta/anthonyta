/**
 * The village's sky, decided as plain numbers: when the sun is up in Sydney on a
 * given day, where in the drawn day an hour falls, what the weather code looks
 * like from the square, and how often an untouched scene is worth redrawing.
 * `components/village/skyrig` turns these into light; nothing here knows WebGL.
 */
import { SYDNEY } from "@/lib/weather";

export interface SunTimes {
  /** Local wall-clock hours, fractional: 5.75 is a quarter to six. */
  rise: number;
  set: number;
}

/** Sydney's UTC offset in hours on a day, daylight saving included. */
function sydneyOffset(day: string): number {
  const name = new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney",
    timeZoneName: "longOffset",
  })
    .formatToParts(new Date(`${day}T02:00:00Z`))
    .find((p) => p.type === "timeZoneName")?.value;
  const m = /([+-])(\d{2}):(\d{2})/.exec(name ?? "");
  if (!m) return 10;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) + Number(m[3]) / 60);
}

/** Sunrise and sunset in Sydney on a `YYYY-MM-DD` day — NOAA's short solar
 *  equations, good to a couple of minutes, with no request to anyone. */
export function sydneySun(day: string): SunTimes {
  const rad = Math.PI / 180;
  const start = Date.parse(`${day.slice(0, 4)}-01-01T00:00:00Z`);
  const n = (Date.parse(`${day}T00:00:00Z`) - start) / 86_400_000;
  const g = (2 * Math.PI * n) / 365;
  const equation =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g));
  const declination =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g);
  const lat = SYDNEY.lat * rad;
  // 90.833°: the sun's upper edge on the horizon, refraction included
  const half =
    Math.acos(
      Math.cos(90.833 * rad) / (Math.cos(lat) * Math.cos(declination)) -
        Math.tan(lat) * Math.tan(declination),
    ) /
    rad /
    15;
  const noon = 12 + sydneyOffset(day) - SYDNEY.lon / 15 - equation / 60;
  return { rise: noon - half, set: noon + half };
}

/** The drawn day's own sunrise and sunset: the light is keyed once against these,
 *  and a real hour is moved onto them, so June's early dusk is still a dusk. */
export const DRAWN_SUN: SunTimes = { rise: 5.7, set: 20 };

/** A real hour as an hour of the drawn day. */
export function drawnHour(hour: number, sun: SunTimes): number {
  const marks: [number, number][] = [
    [0, 0],
    [sun.rise - 0.9, DRAWN_SUN.rise - 0.9],
    [sun.rise, DRAWN_SUN.rise],
    [(sun.rise + sun.set) / 2, 13],
    [sun.set, DRAWN_SUN.set],
    [sun.set + 1, DRAWN_SUN.set + 1],
    [24, 24],
  ];
  let i = 0;
  while (i < marks.length - 2 && hour >= marks[i + 1][0]) i++;
  const [a, b] = [marks[i], marks[i + 1]];
  return a[1] + ((hour - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
}

/** "HH:MM" as a fractional hour. */
export function clockHour(now: string): number {
  const [h, m] = now.split(":").map(Number);
  return h + m / 60;
}

export type Season = "spring" | "summer" | "autumn" | "winter";

/** Sydney's season on a `YYYY-MM-DD` day, turning on the first of the month. */
export function seasonOf(day: string): Season {
  const month = Number(day.slice(5, 7));
  if (month <= 2 || month === 12) return "summer";
  if (month <= 5) return "autumn";
  return month <= 8 ? "winter" : "spring";
}

export type SkyLook = "clear" | "cloud" | "rain";

/** A WMO weather code as the village draws it. */
export function skyLook(code: number): SkyLook {
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95)
    return "rain";
  return code <= 2 ? "clear" : "cloud";
}

/** How long after the last touch the scene drops to its idle pace. */
export const IDLE_AFTER_MS = 4000;
/** The least time between idle frames: about 30 a second on any screen. */
const IDLE_FRAME_MS = 30;

/** Whether a frame is worth drawing. The app stays open all day, so an untouched
 *  scene runs at about half speed; any touch brings the screen's own rate back. */
export function frameDue(
  now: number,
  lastFrame: number,
  lastTouch: number,
): boolean {
  return now - lastTouch < IDLE_AFTER_MS || now - lastFrame >= IDLE_FRAME_MS;
}
