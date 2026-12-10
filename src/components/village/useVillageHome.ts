"use client";

import { useSyncExternalStore } from "react";
import { LAUNCH_KEY } from "@/lib/villagelaunch";

// The per-device "the village is home here" switch, read through an
// external-store subscription so the server render (no storage) and the first
// client render agree, and a flip re-renders every reader on the page.
const listeners = new Set<() => void>();

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Turn the switch on or off for this device. */
export function setVillageHome(on: boolean) {
  if (on) window.localStorage.setItem(LAUNCH_KEY, "1");
  else window.localStorage.removeItem(LAUNCH_KEY);
  listeners.forEach((fn) => fn());
}

/** Whether this device treats the village as home. Always false on the server. */
export function useVillageHome(): boolean {
  return (
    useSyncExternalStore(
      subscribe,
      () => window.localStorage.getItem(LAUNCH_KEY),
      () => null,
    ) === "1"
  );
}
