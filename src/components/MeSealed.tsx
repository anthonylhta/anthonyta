"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useVault } from "@/app/files/useVault";
import { BreakthroughMoment } from "@/components/BreakthroughMoment";
import { useFinTotals } from "@/components/useFinTotals";
import { APERTURE_CONTEXT } from "@/lib/aevcontext";
import { normalizeAperture, type ApertureProfile } from "@/lib/aperture";
import { ageOn } from "@/lib/apertureview";
import { audCompact } from "@/lib/money";
import type { RiQuote } from "@/lib/quotes";

/**
 * MeSealed — the me-block: who this page belongs to, what he is
 * worth, and the door inward. It is the head of the private home page and NOT a
 * layout unit — identity isn't a module to be reordered away from the top.
 *
 * It draws the WHOLE block rather than only the sealed parts, and deliberately: the
 * age sits mid-sentence in the meta line and the net worth mid-sentence in the line
 * under it, so splitting the block along the seal would mean two components (two
 * `useVault`s, two fetches, two decrypts) interleaving fragments of the same three
 * lines. Everything the server knows — the name, the rank word, the day's quote —
 * arrives as a prop and is rendered on the server exactly as before; only the two
 * figures behind the key are filled in the browser.
 *
 * WARM TERMINAL ONLY. Nothing here wears the essence: the rank is a muted lowercase
 * word, the quote is muted italic, the door is muted until hover. The one sanctioned
 * exception is `BreakthroughMoment`, which fires once per rank or stage change and
 * is the whole point of the palette existing on this page at all.
 *
 * States, in the register a glance is allowed: store off → the sealed slots simply
 * aren't there (the DropInbox precedent — no key to want, no door to point at);
 * locked, unreachable, tampered, or a document with no profile → the same quiet
 * dots. A me-block NEVER shows an error; /aperture owns the error states, because
 * that is the page you go to when you want to know why.
 */

/** What the sealed slots read as before the key is in — dots, never a zero and
 *  never a complaint. */
const AGE_DOTS = "—";
const WORTH_DOTS = "$····";

export function MeSealed({
  offline,
  name,
  rankWord,
  quote,
  glance,
  today,
  variant = "block",
}: {
  offline: boolean;
  /** The public name — the same one the lobby carries. */
  name: string;
  /** The essence colour's name, lowercased, or null off the canon / with no seal. */
  rankWord: string | null;
  /** The day's line, already chosen on the server from the plaintext rank. */
  quote: RiQuote | null;
  /** Rank and stage off the plaintext glance — the flourish's only input. */
  glance: { rank: number; stage: string } | null;
  /** The Sydney calendar day, anchored once on the server so the age and the
   *  quote can never disagree about which day it is. */
  today: string;
  /** `block` heads the home page; `title` is the same block set as the village's
   *  title card — centred over the scene, the name in the pixel face. */
  variant?: "block" | "title";
}) {
  const { status, openItem } = useVault(offline);
  const totals = useFinTotals(offline);
  const [profile, setProfile] = useState<ApertureProfile | null>(null);

  // Render-phase adjustment (not an effect): dropping the decrypted profile the
  // moment the vault stops being unlocked, per the lint-blessed reset pattern.
  const unlocked = status === "unlocked";
  const [wasUnlocked, setWasUnlocked] = useState(unlocked);
  if (wasUnlocked !== unlocked) {
    setWasUnlocked(unlocked);
    if (!unlocked) setProfile(null);
  }

  useEffect(() => {
    if (!unlocked) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/aperture");
        if (res.status !== 200) throw new Error(`aperture: ${res.status}`);
        const { bytes } = await openItem(
          new Uint8Array(await res.arrayBuffer()),
          APERTURE_CONTEXT,
        );
        const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
        const doc = normalizeAperture(parsed);
        if (!doc) throw new Error("aperture: bad shape");
        if (!cancelled) setProfile(doc.sealed.profile ?? null);
      } catch {
        // Nothing synced, a store flake, a shape this build doesn't trust — all
        // the same thing to a glance: the dots stay, and the page says no more.
        if (!cancelled) setProfile(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [unlocked, openItem]);

  const age = profile?.born ? ageOn(profile.born, today) : null;

  // The meta line, as segments — built rather than interpolated so a missing one
  // takes its separator with it and the line never trails a dangling "·".
  const meta: string[] = [];
  if (!offline) meta.push(age === null ? AGE_DOTS : `${age}`);
  meta.push("sydney");
  if (rankWord) meta.push(rankWord);

  // what it all adds up to, and the way inward. The figure is the fin envelope's,
  // decrypted here; the doors beside it are the only routes from this block into
  // the full reading.
  const door = "text-muted transition-colors hover:text-amber";
  const worth = !offline && (
    <>
      {totals ? (
        <span className="tabular-nums text-fg">{audCompact(totals.total)}</span>
      ) : (
        <span className="tabular-nums text-muted/40">{WORTH_DOTS}</span>
      )}
      <span className="text-muted/40">·</span>
    </>
  );
  const doors = (
    <>
      <Link href="/aperture" className={door}>
        aperture →
      </Link>
      <span className="text-muted/40">·</span>
      <Link href="/gu" className={door}>
        gu →
      </Link>
    </>
  );

  // the breakthrough flourish — silent on every load but the first after a rank
  // or a stage moved (roadmap 70a). The one place the essence palette is still
  // allowed on this block, and only for a moment.
  const flourish = glance && (
    <BreakthroughMoment rank={glance.rank} stage={glance.stage} />
  );

  if (variant === "title") {
    // One line of quote, cut with an ellipsis — the full line (and its original,
    // where it carries one) is on hover. Two lines would run into the scene.
    const full = quote
      ? quote.zh
        ? `${quote.text}\n${quote.zh}`
        : quote.text
      : "";
    return (
      <div className="flex flex-col items-center text-center">
        <p className="font-[family-name:var(--font-pixel)] text-[46px] leading-[0.9] tracking-[0.04em] text-fg [text-shadow:0_0_18px_color-mix(in_srgb,var(--essence)_35%,transparent)]">
          {name}
        </p>
        <p className="mt-1 text-xs tracking-[0.06em] text-muted">
          {meta.join(" · ")}
        </p>
        <p className="mt-0.5 flex flex-wrap items-baseline justify-center gap-x-2 text-xs">
          {worth}
          {doors}
        </p>
        {quote && (
          <p
            title={full}
            className="mt-2 max-w-[52vw] truncate text-xs italic text-muted"
          >
            “{quote.text}”
          </p>
        )}
        {flourish}
      </div>
    );
  }

  return (
    <div className="border-b border-hairline px-4 py-4">
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-3">
        <p className="text-xl leading-tight text-fg">{name}</p>
        <p className="text-xs text-muted">{meta.join(" · ")}</p>
      </div>

      <p className="mt-2 flex flex-wrap items-baseline gap-x-2 text-sm">
        {worth}
        {doors}
        <span className="text-muted/40">·</span>
        <Link href="/village" className={door}>
          village →
        </Link>
      </p>

      {quote && (
        <p className="mt-2.5 text-xs italic text-muted">“{quote.text}”</p>
      )}

      {flourish}
    </div>
  );
}
