/**
 * The per-device switch that makes the installed app open on /village. Its own
 * tiny module because the home page imports it: the village's place list and
 * looks (`lib/village`) stay out of the home bundle.
 */

/** The localStorage key — "1" on a device that switched it on. */
export const LAUNCH_KEY = "village.launch";

/** Whether `/` should hand over to the village: only on a device that asked for
 *  it, only on the installed app's own launch (`?source=pwa`), and only running
 *  standalone — so a browser tab, and every device that never flipped the switch,
 *  keeps the ordinary home. */
export function opensVillage(input: {
  flag: string | null;
  search: string;
  standalone: boolean;
}): boolean {
  if (input.flag !== "1" || !input.standalone) return false;
  return new URLSearchParams(input.search).get("source") === "pwa";
}
