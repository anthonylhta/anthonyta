"use client";

import { useEffect, useState } from "react";
import { CIRCLE_CONTEXT } from "@/lib/aevcontext";
import type { ApertureDoc } from "@/lib/aperture";
import { normalizeCircle, reconcileCircle } from "@/lib/circlemarks";

/** What the shrine needs from the circle store: whether a bar stands, and how
 *  many have been met since the last seal. */
export interface CircleRead {
  open: boolean;
  metSince: number;
}

const NONE: CircleRead = { open: false, metSince: 0 };

/**
 * The circle store, READ ONLY, for the shrine's floor. The ledger on /aperture
 * owns every write (drawing, meeting, the reconcile write-back); here the record
 * is reconciled against the seal in memory and nothing is ever put back. Any miss
 * — no store yet, a flaky fetch, a bad shape — reads as no bar: the circle is a
 * rider on the platform, never a reason to fail it.
 */
export function useCircleRead(
  doc: ApertureDoc | null,
  openItem: (
    envelope: Uint8Array,
    context?: string,
  ) => Promise<{ bytes: Uint8Array }>,
): CircleRead {
  const [read, setRead] = useState<CircleRead>(NONE);
  const sealedAt = doc?.sealedAt;
  const sealed = doc?.sealed.platform?.circle;

  useEffect(() => {
    if (!sealedAt) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/circle");
        if (res.status !== 200) return; // 404: nothing ever drawn
        const { bytes } = await openItem(
          new Uint8Array(await res.arrayBuffer()),
          CIRCLE_CONTEXT,
        );
        const cfg = normalizeCircle(
          JSON.parse(new TextDecoder().decode(bytes)),
        );
        if (!cfg) return;
        const settled = reconcileCircle(cfg, { sealedAt, circle: sealed });
        if (!cancelled)
          setRead({
            open: settled.open !== undefined,
            metSince: settled.met.length,
          });
      } catch {
        // a rider: no bar is the honest read when the store can't be read
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sealedAt, sealed, openItem]);

  return sealedAt ? read : NONE;
}
