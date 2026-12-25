"use client";

import { useState } from "react";
import type { Routine } from "@/components/useRoutine";
import {
  flipDay,
  isSpan,
  worksOn,
  type RoutineConfig,
  type Span,
} from "@/lib/routine";

const DAYS = ["su", "mo", "tu", "we", "th", "fr", "sa"];
const ROWS = ["sleep", "training", "work"] as const;
type Row = (typeof ROWS)[number];

const BLANK: Span = { from: "", to: "" };
const FIELD =
  "border border-hairline bg-transparent px-1 py-0.5 text-fg scheme-dark outline-none focus:border-(--essence)";

/** A row is either left empty or a whole span; half of one isn't an answer. */
const settled = (s: Span) => (!s.from && !s.to) || isSpan(s);

/**
 * The hours the figure keeps, and the one-day work switch. Shown only once the
 * sealed routine is open. An empty row is something he doesn't do.
 */
export function RoutineHours({
  routine,
  today,
}: {
  routine: Routine;
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const { cfg, busy, save } = routine;
  if (routine.dataErr)
    return (
      <p className="text-down">
        routine {routine.dataErr === "tamper" ? "won't open" : "unreachable"}
      </p>
    );
  if (!cfg) return null;
  return (
    <>
      {routine.seqAlarm && (
        <p className="text-down">the store served an older routine</p>
      )}
      {open && (
        <HoursForm
          cfg={cfg}
          busy={busy}
          onSave={save}
          onClose={() => setOpen(false)}
        />
      )}
      {cfg.work && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void save((base) => flipDay(base, today))}
          className="ml-auto block max-sm:ml-0 hover:text-amber disabled:opacity-50"
          title="flips today only; tomorrow is back to the usual week"
        >
          today:{" "}
          <span className="text-fg">
            {worksOn(cfg, today) ? "work" : "off"}
          </span>
          {cfg.today?.date === today && " · just today"}
        </button>
      )}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="ml-auto block max-sm:ml-0 hover:text-amber"
      >
        his hours{" "}
        <span className="text-fg">
          {ROWS.some((r) => cfg[r]) ? "set" : "not set"}
        </span>
      </button>
    </>
  );
}

function HoursForm({
  cfg,
  busy,
  onSave,
  onClose,
}: {
  cfg: RoutineConfig;
  busy: boolean;
  onSave: Routine["save"];
  onClose: () => void;
}) {
  const [spans, setSpans] = useState<Record<Row, Span>>({
    sleep: cfg.sleep ?? BLANK,
    training: cfg.training ?? BLANK,
    work: cfg.work ?? BLANK,
  });
  const [days, setDays] = useState<number[]>(cfg.work?.days ?? []);
  const [failed, setFailed] = useState(false);
  const ok = ROWS.every((r) => settled(spans[r]));

  const submit = async () => {
    setFailed(false);
    const saved = await onSave((base) => {
      const next: RoutineConfig = { v: 1 };
      if (base.today) next.today = base.today;
      const pick = (r: Row) => ({ from: spans[r].from, to: spans[r].to });
      if (isSpan(spans.sleep)) next.sleep = pick("sleep");
      if (isSpan(spans.training)) next.training = pick("training");
      if (isSpan(spans.work))
        next.work = { ...pick("work"), days: [...days].sort() };
      return next;
    });
    if (saved) onClose();
    else setFailed(true);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) void submit();
      }}
      className="mb-2 ml-auto w-fit max-sm:ml-0 border border-hairline bg-bg/95 p-2.5 text-left"
    >
      {ROWS.map((r) => (
        <div key={r} className="mb-1 flex items-center gap-1.5">
          <span className="w-14">{r}</span>
          {(["from", "to"] as const).map((end) => (
            <input
              key={end}
              type="time"
              aria-label={`${r} ${end}`}
              value={spans[r][end]}
              onChange={(e) =>
                setSpans({
                  ...spans,
                  [r]: { ...spans[r], [end]: e.target.value },
                })
              }
              className={FIELD}
            />
          ))}
        </div>
      ))}
      <div className="mb-2 flex gap-1" role="group" aria-label="work days">
        {DAYS.map((d, i) => {
          const on = days.includes(i);
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              onClick={() =>
                setDays(on ? days.filter((x) => x !== i) : [...days, i])
              }
              className={`border px-1.5 py-0.5 ${on ? "border-(--essence) text-fg" : "border-hairline"}`}
            >
              {d}
            </button>
          );
        })}
      </div>
      <button
        type="submit"
        disabled={busy || !ok}
        className="border border-hairline px-2 py-0.5 text-fg hover:border-(--essence) disabled:opacity-50"
      >
        {busy ? "saving…" : "save"}
      </button>
      <button type="button" onClick={onClose} className="ml-2 hover:text-amber">
        close
      </button>
      {failed && <span className="ml-2 text-down">didn&apos;t save</span>}
    </form>
  );
}
