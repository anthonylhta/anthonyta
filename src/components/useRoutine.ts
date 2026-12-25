"use client";

import { useEffect, useState } from "react";
import { useVault } from "@/app/files/useVault";
import { checkSeqAndRemember, rememberSavedSeq } from "@/components/SeqAlarm";
import { ROUTINE_CONTEXT } from "@/lib/aevcontext";
import { nextSeq } from "@/lib/seqrule";
import {
  EMPTY_ROUTINE,
  normalizeRoutine,
  type RoutineConfig,
} from "@/lib/routine";

export interface Routine {
  /** The decrypted routine — non-null once it has been loaded and opened. */
  cfg: RoutineConfig | null;
  /** The vault's own state, for the lock-edge resets a surface owns itself. */
  unlocked: boolean;
  /** How the load failed, for the surface to say so in its own register. */
  dataErr: "unreachable" | "tamper" | null;
  seqAlarm: boolean;
  busy: boolean;
  save: (apply: (base: RoutineConfig) => RoutineConfig) => Promise<boolean>;
}

/**
 * The `meta/routine` envelope, as one hook — the `useTodo` shape: fetch, decrypt,
 * normalize, and the seal → PUT → retry-once-on-409 save. Only /village uses it,
 * to move the figure and to take the hours down.
 */
export function useRoutine(offline: boolean): Routine {
  const vault = useVault(offline);
  const { openItem } = vault;
  const unlocked = vault.status === "unlocked";

  const [cfg, setCfg] = useState<RoutineConfig | null>(null);
  const [configExisted, setConfigExisted] = useState(false);
  const [dataErr, setDataErr] = useState<"unreachable" | "tamper" | null>(null);
  const [seqAlarm, setSeqAlarm] = useState(false);
  const [busy, setBusy] = useState(false);

  // Render-phase reset on the lock/unlock edge (the glance idiom): the decrypted
  // hours leave with the key.
  const [wasUnlocked, setWasUnlocked] = useState(unlocked);
  if (wasUnlocked !== unlocked) {
    setWasUnlocked(unlocked);
    setCfg(null);
    setDataErr(null);
  }

  // Load + decrypt once per unlock. A healthy 404 is first-run; anything else
  // must never look like it (the keystore lesson).
  useEffect(() => {
    if (!unlocked) return;
    let cancelled = false;
    (async () => {
      let config: RoutineConfig | null = null;
      let existed = false;
      try {
        const res = await fetch("/api/routine");
        if (res.status === 404) {
          config = EMPTY_ROUTINE;
        } else if (res.status === 200) {
          try {
            const envelope = new Uint8Array(await res.arrayBuffer());
            const { bytes } = await openItem(envelope, ROUTINE_CONTEXT);
            const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
            config = normalizeRoutine(parsed);
            if (!config) throw new Error("bad shape");
            existed = true;
          } catch {
            if (!cancelled) setDataErr("tamper");
            return;
          }
        } else {
          if (!cancelled) setDataErr("unreachable");
          return;
        }
      } catch {
        if (!cancelled) setDataErr("unreachable");
        return;
      }
      if (cancelled) return;
      setCfg(config);
      setConfigExisted(existed);
      // Rollback check (58b) — a 404 for a record this device has seen alarms too.
      void checkSeqAndRemember("routine", config).then((rolled) => {
        if (rolled && !cancelled) setSeqAlarm(true);
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [unlocked, openItem]);

  async function putConfig(
    next: RoutineConfig,
    existed: boolean,
  ): Promise<"ok" | "conflict" | "failed"> {
    const bytes = new TextEncoder().encode(JSON.stringify(next));
    const sealed = await vault.sealItem(
      { n: "routine.json", t: "application/json", s: bytes.length },
      bytes,
      ROUTINE_CONTEXT,
    );
    const res = await fetch("/api/routine", {
      method: "PUT",
      headers: {
        "content-type": "application/octet-stream",
        ...(existed ? { "x-routine-overwrite": "1" } : {}),
      },
      body: new Blob([sealed as BlobPart]),
    });
    if (res.status === 409) return "conflict";
    if (res.ok) rememberSavedSeq("routine", next);
    return res.ok ? "ok" : "failed";
  }

  async function fetchConfigFresh(): Promise<RoutineConfig> {
    const res = await fetch("/api/routine");
    if (res.status === 404) return EMPTY_ROUTINE;
    if (res.status !== 200) throw new Error("routine refetch failed");
    const envelope = new Uint8Array(await res.arrayBuffer());
    const { bytes } = await openItem(envelope, ROUTINE_CONTEXT);
    const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    const config = normalizeRoutine(parsed);
    if (!config) throw new Error("routine refetch: bad shape");
    return config;
  }

  /** Apply a pure transform, seal, PUT — retrying once against a fresh config
   *  on a 409 (the other device may have saved meanwhile). */
  async function save(
    apply: (base: RoutineConfig) => RoutineConfig,
  ): Promise<boolean> {
    if (!cfg) return false;
    // The sealed write counter (58b) goes up here, so the copy kept on the page
    // carries it too and the next save counts on from it.
    const write = (base: RoutineConfig): RoutineConfig => ({
      ...apply(base),
      seq: nextSeq(base),
    });
    setBusy(true);
    try {
      let next = write(cfg);
      let result = await putConfig(next, configExisted);
      if (result === "conflict") {
        next = write(await fetchConfigFresh());
        result = await putConfig(next, true);
      }
      if (result !== "ok") return false;
      setCfg(next);
      setConfigExisted(true);
      return true;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  }

  return {
    cfg,
    unlocked,
    dataErr,
    seqAlarm,
    busy,
    save,
  };
}
