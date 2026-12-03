"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { PortfolioCard } from "@/components/terminal/PortfolioCard";
import { SeqAlarm } from "@/components/SeqAlarm";
import {
  burnWeekly,
  committedWeeklyCents,
  debitDueDay,
  debitNextDay,
  debtBalanceAt,
  importPortfolioCsv,
  investedAt,
  latestEntry,
  removeDebit,
  removeAsset,
  removeDebt,
  payThisWeek,
  removeIncome,
  setUsualPay,
  sydneyToday,
  upsertAsset,
  upsertDebit,
  upsertDebt,
  upsertEntry,
  upsertIncome,
  type AssetEntry,
  type DebitEntry,
  type DebtEntry,
  type DebtPlan,
  type FinConfig,
  type FinEntry,
  type IncomeEntry,
  type UsualPay,
} from "@/lib/fin";
import { aud } from "@/lib/money";
import { type Vault } from "@/app/files/useVault";
import { useFin } from "./useFin";
import { NetWorthChart } from "./NetWorthChart";
import { buildSplitSeries } from "@/lib/networth";

// Shared input/button idioms, lifted from FilesInbox's panels.
const input =
  "border border-hairline bg-transparent px-2 py-1 font-mono text-[13px] text-fg placeholder:text-muted focus:border-amber focus:outline-none disabled:opacity-50";
const btn =
  "border border-hairline px-2 py-1 text-muted transition-colors hover:border-amber hover:text-amber disabled:opacity-30";

const UNREACHABLE =
  "vault unreachable — reload to retry (your key is untouched)";
const TAMPER = "cannot decrypt — lock and unlock";

/** The "as of" stamp for a CSV imported right now — Sydney clock, the same shape
 *  the Drive modifiedTime used to produce, so the card reads identically. */
function importStamp(now: Date = new Date()): string {
  return now.toLocaleString("en-AU", {
    timeZone: "Australia/Sydney",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

// A logged pay-in is a bare Sydney calendar day, so it formats over UTC — the day
// written is the day shown, whatever timezone the browser sits in.
const INCOME_DAY = new Intl.DateTimeFormat("en-AU", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** A pay-in's date in the panel's register: "wed 6 aug". */
function incomeDay(date: string): string {
  return INCOME_DAY.format(new Date(`${date}T00:00:00Z`)).toLowerCase();
}

/**
 * The E2EE finance panel: net worth + holdings + cash, all sealed inside ONE fin
 * envelope behind the same master key the files vault owns (ADR 0061). The server
 * never sees a plaintext figure — the CSV is parsed HERE, in the browser, and the
 * envelope decrypts here, only while the vault is unlocked. Until then the panel
 * shows placeholders: nothing financial renders before the key does.
 */
export function FinPanel({ offline }: { offline: boolean }) {
  const {
    vault,
    cfg,
    unlocked,
    dataErr,
    seqAlarm,
    save: saveConfig,
  } = useFin(offline);

  const [editing, setEditing] = useState(false);
  const [editingIncome, setEditingIncome] = useState(false);
  const [editingUsual, setEditingUsual] = useState(false);
  // The debit form: a row being edited, a new one, or closed.
  const [editingDebit, setEditingDebit] = useState<DebitEntry | "new" | null>(
    null,
  );
  const [debitBusy, setDebitBusy] = useState(false);
  const [debitErr, setDebitErr] = useState(false);
  // The debt form: a debt being edited, a new one, or closed.
  const [editingDebt, setEditingDebt] = useState<DebtEntry | "new" | null>(
    null,
  );
  // The other-asset form: an asset being edited, a new one, or closed.
  const [editingAsset, setEditingAsset] = useState<AssetEntry | "new" | null>(
    null,
  );

  // Render-phase adjustment (not an effect): reset the per-unlock state on the
  // lock/unlock edge, per the lint-blessed reset pattern. The ledger itself
  // resets inside useFin.
  const [prevUnlocked, setPrevUnlocked] = useState(unlocked);
  if (prevUnlocked !== unlocked) {
    setPrevUnlocked(unlocked);
    setEditing(false);
    setEditingIncome(false);
    setEditingUsual(false);
    setEditingDebit(null);
    setDebitErr(false);
    setEditingDebt(null);
    setEditingAsset(null);
  }

  // Upsert today's cash row.
  async function saveEntry(fields: {
    cash: number;
    hisa: number;
    rate: number | null;
  }): Promise<boolean> {
    const entry: FinEntry = { date: sydneyToday(), ...fields };
    const ok = await saveConfig((base) => upsertEntry(base, entry));
    if (ok) setEditing(false);
    return ok;
  }

  // Upsert today's pay-in.
  async function saveIncome(amountCents: number): Promise<boolean> {
    const entry: IncomeEntry = { date: sydneyToday(), amountCents };
    const ok = await saveConfig((base) => upsertIncome(base, entry));
    if (ok) setEditingIncome(false);
    return ok;
  }

  // Set (or clear, with null) the standing pay.
  async function saveUsual(pay: UsualPay | null): Promise<boolean> {
    const ok = await saveConfig((base) => setUsualPay(base, pay));
    if (ok) setEditingUsual(false);
    return ok;
  }

  // Drop the newest pay-in — the undo for a `pay` typed on the wrong day.
  async function deleteLatestIncome(date: string): Promise<boolean> {
    return saveConfig((base) => removeIncome(base, date));
  }

  // Upsert a debit by name — dropping the row it was edited from first, so a
  // rename moves the row rather than leaving the old name behind.
  async function saveDebit(
    entry: DebitEntry,
    from: string | null,
  ): Promise<boolean> {
    const ok = await saveConfig((base) =>
      upsertDebit(from !== null ? removeDebit(base, from) : base, entry),
    );
    if (ok) setEditingDebit(null);
    return ok;
  }

  // Seal a debt's balance as of a day (and its plan). A rename drops the old row
  // first — its history goes with it, since the balances belong to the debt.
  async function saveDebt(
    fields: {
      name: string;
      date: string;
      balanceCents: number;
      plan: DebtPlan | null;
    },
    from: string | null,
  ): Promise<boolean> {
    const ok = await saveConfig((base) => {
      const renamed =
        from !== null && from.toLowerCase() !== fields.name.toLowerCase();
      return upsertDebt(
        renamed ? removeDebt(base, from) : base,
        fields.name,
        fields.date,
        fields.balanceCents,
        fields.plan,
      );
    });
    if (ok) setEditingDebt(null);
    return ok;
  }

  async function deleteDebt(name: string): Promise<boolean> {
    return saveConfig((base) => removeDebt(base, name));
  }

  // Seal an other asset's balance as of a day; a rename drops the old row first,
  // as a debt's does.
  async function saveAsset(
    fields: { name: string; date: string; balanceCents: number },
    from: string | null,
  ): Promise<boolean> {
    const ok = await saveConfig((base) => {
      const renamed =
        from !== null && from.toLowerCase() !== fields.name.toLowerCase();
      return upsertAsset(
        renamed ? removeAsset(base, from) : base,
        fields.name,
        fields.date,
        fields.balanceCents,
      );
    });
    if (ok) setEditingAsset(null);
    return ok;
  }

  async function deleteAsset(name: string): Promise<boolean> {
    return saveConfig((base) => removeAsset(base, name));
  }

  async function deleteDebit(name: string) {
    if (debitBusy) return;
    setDebitBusy(true);
    setDebitErr(false);
    const ok = await saveConfig((base) => removeDebit(base, name));
    if (!ok) setDebitErr(true);
    setDebitBusy(false);
  }

  // Parse a dropped CSV in-browser and seal the result. Parsing happens ONCE, up
  // front — a malformed export errors here and nothing is written.
  async function importCsv(text: string): Promise<"ok" | "bad-csv" | "failed"> {
    if (!cfg) return "failed";
    const opts = { today: sydneyToday(), asOf: importStamp() };
    if (!importPortfolioCsv(cfg, text, opts)) return "bad-csv";
    const ok = await saveConfig(
      (base) => importPortfolioCsv(base, text, opts) as FinConfig,
    );
    return ok ? "ok" : "failed";
  }

  // --- non-unlocked states: placeholders only — nothing financial renders
  // before the key does ---
  if (!unlocked) {
    return (
      <>
        <NetWorthHeader
          figure={null}
          sub={
            vault.status === "offline"
              ? "store offline — set the R2_* env vars"
              : undefined
          }
        >
          {vault.status === "locked" && <PlaceholderRows />}
        </NetWorthHeader>
        {vault.status === "setup" && (
          <div className="border-t border-hairline px-4 py-4 text-xs text-muted">
            set a vault passphrase in{" "}
            <Link href="/files" className="text-amber hover:underline">
              files/
            </Link>{" "}
            first
          </div>
        )}
        {vault.status === "locked" && <UnlockBox vault={vault} />}
        {vault.status === "error" && (
          <div className="border-t border-hairline px-4 py-4 text-xs text-down">
            {UNREACHABLE}
          </div>
        )}
      </>
    );
  }

  // --- unlocked: a data error or the still-loading gap ---
  if (dataErr) {
    return (
      <>
        <NetWorthHeader figure={null} />
        <div className="border-t border-hairline px-4 py-4 text-xs text-down">
          {dataErr === "unreachable" ? UNREACHABLE : TAMPER}
        </div>
      </>
    );
  }
  if (!cfg) {
    return <NetWorthHeader figure={null} sub="decrypting…" />;
  }

  // --- unlocked, decrypted ---
  const today = sydneyToday();
  const seqBanner = seqAlarm && (
    <div className="border-t border-hairline px-4 pt-4">
      <SeqAlarm what="portfolio ledger" />
    </div>
  );
  const invested = investedAt(cfg, today) / 100;
  const latest = latestEntry(cfg);
  const cash = latest?.cash ?? 0;
  const hisa = latest?.hisa ?? 0;
  const rate = latest?.rate ?? null;
  const latestIncome = cfg.income?.at(-1) ?? null;
  const usual = cfg.usualPay ?? null;
  const thisPay = payThisWeek(cfg, today);
  // Derived from the pay, balance and cost-basis figures already sealed here —
  // nothing is typed for it, and only the span's two ends are read (ADR 0185,
  // 0216).
  const burn = burnWeekly(cfg, today);
  const debits = cfg.debits ?? [];
  const debts = cfg.debts ?? [];
  const debtLabel = debts.length === 1 ? debts[0].name : "debts";
  const assets = cfg.assets ?? [];
  const otherLabel = assets.length === 1 ? assets[0].name : "other assets";
  const otherTyped = [
    ...new Set(assets.flatMap((a) => a.balances.map((b) => b.date))),
  ].sort((a, b) => (a < b ? 1 : -1));
  // The WHOLE history; the chart slices its own ranges from it.
  const series = buildSplitSeries(cfg, today);

  return (
    <>
      {series.length >= 2 ? (
        <NetWorthChart
          series={series}
          portfolio={cfg.portfolio}
          debtLabel={debtLabel}
          otherLabel={otherLabel}
          otherTyped={otherTyped}
        />
      ) : (
        <NetWorthHeader
          figure={aud(invested + cash + hisa)}
          sub={`invested ${aud(invested)} · cash ${aud(cash)} · hisa ${aud(
            hisa,
          )}${rate != null ? ` @ ${rate}%` : ""}`}
        >
          <p className="mt-3 text-[11px] text-muted/60">
            trend builds as imports and cash edits accrue
          </p>
        </NetWorthHeader>
      )}

      {seqBanner}

      <HoldingsSection cfg={cfg} onImport={importCsv} />

      <div className="border-t border-hairline px-4 py-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[11px] uppercase tracking-[0.2em] text-muted">
            cash
          </p>
          {!editing && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="text-xs text-muted transition-colors hover:text-amber"
            >
              edit
            </button>
          )}
        </div>
        {editing ? (
          <CashEditor
            initial={latest}
            onSave={saveEntry}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <div className="space-y-1.5 text-sm">
            <div className="flex items-baseline justify-between">
              <span className="text-muted">chequing</span>
              <span className="tabular-nums text-fg/90">{aud(cash)}</span>
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-muted">
                HISA{rate != null ? ` · ${rate}% p.a.` : ""}
              </span>
              <span className="tabular-nums text-fg/90">{aud(hisa)}</span>
            </div>
          </div>
        )}
      </div>

      {/* What comes IN, and what went out — the figure the inward page divides
          by. The pay is logged here; the spend and the burn fall out of it, the
          balance and the invested total, so the runway needs no typed number. */}
      <div className="border-t border-hairline px-4 py-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[11px] uppercase tracking-[0.2em] text-muted">
            income
          </p>
          {!editingIncome && !editingUsual && (
            <span className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => setEditingUsual(true)}
                className="text-muted transition-colors hover:text-amber"
              >
                usual
              </button>
              <button
                type="button"
                onClick={() => setEditingIncome(true)}
                className="text-muted transition-colors hover:text-amber"
              >
                edit
              </button>
              {latestIncome && (
                <DeleteIncomeButton
                  onConfirm={() => void deleteLatestIncome(latestIncome.date)}
                />
              )}
            </span>
          )}
        </div>
        {editingUsual ? (
          <UsualPayEditor
            initial={usual}
            today={today}
            onSave={saveUsual}
            onCancel={() => setEditingUsual(false)}
          />
        ) : editingIncome ? (
          <IncomeEditor
            onSave={saveIncome}
            onCancel={() => setEditingIncome(false)}
          />
        ) : (
          <div className="space-y-1.5 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-muted">usual pay</span>
              <span className="text-right tabular-nums text-fg/90">
                {usual
                  ? `${aud(usual.amountCents / 100)} · every ${usual.everyDays} d`
                  : "not set"}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-muted">this week</span>
              <span className="text-right tabular-nums text-fg/90">
                {thisPay ? (
                  <>
                    {aud(thisPay.amountCents / 100)} · {incomeDay(thisPay.date)}
                    {thisPay.assumed && (
                      <span className="text-muted"> · usual</span>
                    )}
                  </>
                ) : (
                  "no pay logged"
                )}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-muted">
                spent{burn ? ` · last ${burn.weeks} wk` : ""}
              </span>
              <span className="text-right tabular-nums text-fg/90">
                {burn
                  ? `${aud(burn.totalCents / 100)} · ${aud(burn.cents / 100)} /wk`
                  : "—"}
              </span>
            </div>
            <p className="text-[11px] text-muted/60">
              read between two cash re-reads, so a late edit evens out · a typed
              pay replaces the usual for its week
            </p>
          </div>
        )}
      </div>

      {/* What is owned beyond the ledger. Each balance is typed as of a day
          from its statement; a past day fills the history in, so the net
          worth doesn't jump on the day a row is added. */}
      <div className="border-t border-hairline px-4 py-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[11px] uppercase tracking-[0.2em] text-muted">
            other assets
          </p>
          {editingAsset === null && (
            <button
              type="button"
              onClick={() => setEditingAsset("new")}
              className="text-xs text-muted transition-colors hover:text-amber"
            >
              add
            </button>
          )}
        </div>
        {editingAsset !== null ? (
          <DebtEditor
            asset
            initial={editingAsset === "new" ? null : editingAsset}
            taken={assets
              .filter((a) => editingAsset === "new" || a !== editingAsset)
              .map((a) => a.name.toLowerCase())}
            today={today}
            onSave={(fields) =>
              saveAsset(
                fields,
                editingAsset === "new" ? null : editingAsset.name,
              )
            }
            onCancel={() => setEditingAsset(null)}
          />
        ) : assets.length === 0 ? (
          <p className="text-xs text-muted">nothing else owned</p>
        ) : (
          <div className="space-y-2.5 text-sm">
            {assets.map((a) => {
              const typed = a.balances[a.balances.length - 1];
              return (
                <div key={a.name}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 break-words text-fg/90">
                      {a.name}
                    </span>
                    <span className="flex shrink-0 items-baseline gap-3">
                      <span className="tabular-nums text-fg/90">
                        {aud(debtBalanceAt(a, today) / 100)}
                      </span>
                      <span className="flex gap-3 text-xs">
                        <button
                          type="button"
                          onClick={() => setEditingAsset(a)}
                          className="text-muted transition-colors hover:text-amber"
                        >
                          edit
                        </button>
                        <DeleteIncomeButton
                          onConfirm={() => void deleteAsset(a.name)}
                        />
                      </span>
                    </span>
                  </div>
                  <p className="text-[11px] tabular-nums text-muted">
                    {`as of ${incomeDay(typed.date)} · ${a.balances.length} balance${a.balances.length === 1 ? "" : "s"} since ${incomeDay(a.balances[0].date)}`}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* What is owed. Each balance is typed as of a day, from the lender's
          statement; a plan steps it down on its own payment days. Net worth
          up top is assets less these. */}
      <div className="border-t border-hairline px-4 py-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[11px] uppercase tracking-[0.2em] text-muted">
            debts
          </p>
          {editingDebt === null && (
            <button
              type="button"
              onClick={() => setEditingDebt("new")}
              className="text-xs text-muted transition-colors hover:text-amber"
            >
              add
            </button>
          )}
        </div>
        {editingDebt !== null ? (
          <DebtEditor
            initial={editingDebt === "new" ? null : editingDebt}
            taken={debts
              .filter((d) => editingDebt === "new" || d !== editingDebt)
              .map((d) => d.name.toLowerCase())}
            today={today}
            onSave={(fields) =>
              saveDebt(fields, editingDebt === "new" ? null : editingDebt.name)
            }
            onCancel={() => setEditingDebt(null)}
          />
        ) : debts.length === 0 ? (
          <p className="text-xs text-muted">nothing owed</p>
        ) : (
          <div className="space-y-2.5 text-sm">
            {debts.map((d) => {
              const typed = d.balances[d.balances.length - 1];
              return (
                <div key={d.name}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 break-words text-fg/90">
                      {d.name}
                    </span>
                    <span className="flex shrink-0 items-baseline gap-3">
                      <span className="tabular-nums text-fg/90">
                        −{aud(debtBalanceAt(d, today) / 100)}
                      </span>
                      <span className="flex gap-3 text-xs">
                        <button
                          type="button"
                          onClick={() => setEditingDebt(d)}
                          className="text-muted transition-colors hover:text-amber"
                        >
                          edit
                        </button>
                        <DeleteIncomeButton
                          onConfirm={() => void deleteDebt(d.name)}
                        />
                      </span>
                    </span>
                  </div>
                  <p className="text-[11px] tabular-nums text-muted">
                    {`as of ${incomeDay(typed.date)}`}
                    {d.plan &&
                      ` · ${aud(d.plan.amountCents / 100)} every ${d.plan.everyDays} d from ${incomeDay(d.plan.next)}`}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* What goes out on a schedule — the premium, the subscriptions. Each row
          dates its own charges from its cadence, which is what a gu naming
          `debit:<name>` reads its clock off; the balance never itemises them. */}
      <div className="border-t border-hairline px-4 py-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[11px] uppercase tracking-[0.2em] text-muted">
            debits
          </p>
          {editingDebit === null && (
            <button
              type="button"
              onClick={() => setEditingDebit("new")}
              className="text-xs text-muted transition-colors hover:text-amber"
            >
              add
            </button>
          )}
        </div>
        {editingDebit !== null ? (
          <DebitEditor
            initial={editingDebit === "new" ? null : editingDebit}
            taken={debits
              .filter((d) => editingDebit === "new" || d !== editingDebit)
              .map((d) => d.name.toLowerCase())}
            today={today}
            onSave={(entry) =>
              saveDebit(
                entry,
                editingDebit === "new" ? null : editingDebit.name,
              )
            }
            onCancel={() => setEditingDebit(null)}
          />
        ) : debits.length === 0 ? (
          <p className="text-xs text-muted">no debits yet</p>
        ) : (
          <div className="space-y-1.5 text-sm">
            {debits.map((d) => (
              <div
                key={d.name}
                className="flex items-baseline justify-between gap-3"
              >
                <span className="min-w-0 break-words">
                  <span className="text-fg/90">{d.name}</span>
                  <span className="tabular-nums text-muted">
                    {` · ${aud(d.amountCents / 100)} every ${d.everyDays} d · last ${debitDueDay(
                      d,
                      today,
                    ).slice(5)} · next ${debitNextDay(d, today).slice(5)}`}
                  </span>
                </span>
                <span className="flex shrink-0 gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setEditingDebit(d)}
                    disabled={debitBusy}
                    className="text-muted transition-colors hover:text-amber disabled:opacity-30"
                  >
                    edit
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteDebit(d.name)}
                    disabled={debitBusy}
                    className="text-muted transition-colors hover:text-amber disabled:opacity-30"
                  >
                    del
                  </button>
                </span>
              </div>
            ))}
            <p className="pt-1 text-xs tabular-nums text-muted">
              committed {aud(committedWeeklyCents(cfg) / 100)}/wk
            </p>
          </div>
        )}
        {debitErr && (
          <p className="mt-2 text-xs text-down">save failed — try again</p>
        )}
      </div>
    </>
  );
}

/** Holdings from the decrypted snapshot, plus the in-browser CSV importer. */
function HoldingsSection({
  cfg,
  onImport,
}: {
  cfg: FinConfig;
  onImport: (text: string) => Promise<"ok" | "bad-csv" | "failed">;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function handleFile(file: File | undefined) {
    if (!file || busy) return;
    setBusy(true);
    setErr(null);
    try {
      const result = await onImport(await file.text());
      if (result === "bad-csv")
        setErr("not a recognizable CMC ProfitLoss export");
      else if (result === "failed") setErr("import failed — try again");
    } catch {
      setErr("import failed — try again");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <>
      {cfg.portfolio ? (
        <PortfolioCard p={cfg.portfolio} />
      ) : (
        <div className="border-b border-hairline px-4 py-4">
          <p className="mb-1 text-[11px] uppercase tracking-[0.2em] text-muted">
            portfolio
          </p>
          <p className="text-xs text-muted">
            no holdings yet — import a CMC ProfitLoss export below
          </p>
        </div>
      )}
      <div className="flex items-center gap-3 border-b border-hairline px-4 py-3 text-xs">
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          className={btn}
        >
          {busy ? "parsing + sealing…" : "import csv"}
        </button>
        <span className="text-muted/60">
          parsed in your browser — the export never leaves this device
        </span>
      </div>
      {err && (
        <p className="border-b border-hairline px-4 py-2 text-xs text-down">
          {err}
        </p>
      )}
    </>
  );
}

/** The shared net-worth block: a label, the big figure (dots until decrypted), an
 *  optional sub-line, and whatever trend/placeholder content the state supplies. */
function NetWorthHeader({
  figure,
  sub,
  children,
}: {
  figure: string | null;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="border-b border-hairline px-4 py-4">
      <p className="mb-1 text-[11px] uppercase tracking-[0.2em] text-muted">
        net worth
      </p>
      <span
        className={`text-2xl tabular-nums ${figure === null ? "text-muted/40" : "text-fg"}`}
      >
        {figure ?? "·····"}
      </span>
      {sub != null && (
        <span className="ml-3 text-xs tabular-nums text-muted">{sub}</span>
      )}
      {children}
    </div>
  );
}

/** Locked: cash/HISA/total sit behind the key, shown as dotted placeholders. */
function PlaceholderRows() {
  return (
    <div className="mt-3 space-y-1.5 text-sm">
      {["invested", "cash", "HISA"].map((label) => (
        <div key={label} className="flex items-baseline justify-between">
          <span className="text-muted">{label}</span>
          <span className="tabular-nums text-muted/40">·····</span>
        </div>
      ))}
    </div>
  );
}

/** Locked: an inline passphrase prompt reusing the one MK (LockedPanel's idiom). */
function UnlockBox({ vault }: { vault: Vault }) {
  const [pass, setPass] = useState("");

  async function submit() {
    if (!pass || vault.working) return;
    await vault.unlock(pass);
    setPass("");
  }

  return (
    <div className="border-t border-hairline px-4 py-4 text-xs">
      <p className="mb-2 text-muted">
        vault <span className="text-amber">locked</span> — enter the passphrase
        to reveal the portfolio, cash + net worth.
      </p>
      <div className="flex items-center gap-2">
        <input
          type="password"
          value={pass}
          disabled={vault.working}
          onChange={(e) => setPass(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder="passphrase"
          className={`flex-1 ${input}`}
        />
        <button
          type="button"
          onClick={submit}
          disabled={vault.working || !pass}
          className={btn}
        >
          {vault.working ? "deriving key…" : "unlock"}
        </button>
      </div>
      {vault.error && <p className="mt-2 text-down">{vault.error}</p>}
    </div>
  );
}

/**
 * This week's pay. The field starts EMPTY every time — a new week's figure is a
 * new number, and prefilling the last one invites saving it twice.
 */
function IncomeEditor({
  onSave,
  onCancel,
}: {
  onSave: (amountCents: number) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [payInput, setPayInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(false);

  const payNum = Number(payInput);
  const valid =
    payInput.trim() !== "" && Number.isFinite(payNum) && payNum >= 0;

  async function submit() {
    if (!valid || saving) return;
    setSaving(true);
    setErr(false);
    // dollars → cents, rounded, so float drift can't leak into the figure
    const ok = await onSave(Math.round(payNum * 100));
    if (ok) return;
    setErr(true);
    setSaving(false);
  }

  const field = (
    label: string,
    value: string,
    set: (v: string) => void,
    placeholder: string,
  ) => (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted">{label}</span>
      <input
        value={value}
        disabled={saving}
        inputMode="decimal"
        onChange={(e) => set(e.target.value)}
        placeholder={placeholder}
        className={`${input} w-32 text-right`}
      />
    </label>
  );

  return (
    <div className="flex flex-col gap-2">
      {field("this week's pay", payInput, setPayInput, "0")}
      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={submit}
          disabled={saving || !valid}
          className={btn}
        >
          {saving ? "sealing…" : "save"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className={btn}
        >
          cancel
        </button>
      </div>
      {err && <p className="text-xs text-down">save failed — try again</p>}
    </div>
  );
}

/** The standing pay: an amount, its cadence, and the first payday it is assumed
 *  on. `clear` drops it, and only logged pay-ins count again. */
function UsualPayEditor({
  initial,
  today,
  onSave,
  onCancel,
}: {
  initial: UsualPay | null;
  today: string;
  onSave: (pay: UsualPay | null) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [amount, setAmount] = useState(
    initial ? String(initial.amountCents / 100) : "",
  );
  const [every, setEvery] = useState(String(initial?.everyDays ?? 7));
  const [since, setSince] = useState(initial?.since ?? today);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(false);

  const amountNum = Number(amount);
  const everyNum = Number(every);
  const valid =
    amount.trim() !== "" &&
    Number.isFinite(amountNum) &&
    amountNum > 0 &&
    Number.isInteger(everyNum) &&
    everyNum >= 1 &&
    everyNum <= 31 &&
    /^\d{4}-\d{2}-\d{2}$/.test(since);

  async function submit(pay: UsualPay | null) {
    if (saving || (pay !== null && !valid)) return;
    setSaving(true);
    setErr(false);
    if (await onSave(pay)) return;
    setErr(true);
    setSaving(false);
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-center justify-between gap-3 text-sm">
        <span className="text-muted">usual pay</span>
        <input
          value={amount}
          disabled={saving}
          inputMode="decimal"
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0"
          className={`${input} w-32 text-right`}
        />
      </label>
      <label className="flex items-center justify-between gap-3 text-sm">
        <span className="text-muted">every (days)</span>
        <input
          value={every}
          disabled={saving}
          inputMode="numeric"
          onChange={(e) => setEvery(e.target.value)}
          className={`${input} w-32 text-right`}
        />
      </label>
      <label className="flex items-center justify-between gap-3 text-sm">
        <span className="text-muted">a payday</span>
        <input
          type="date"
          value={since}
          disabled={saving}
          onChange={(e) => setSince(e.target.value)}
          className={`${input} w-36 text-right`}
        />
      </label>
      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() =>
            submit({
              amountCents: Math.round(amountNum * 100),
              everyDays: everyNum,
              since,
            })
          }
          disabled={saving || !valid}
          className={btn}
        >
          {saving ? "sealing…" : "save"}
        </button>
        {initial && (
          <button
            type="button"
            onClick={() => submit(null)}
            disabled={saving}
            className={btn}
          >
            clear
          </button>
        )}
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className={btn}
        >
          cancel
        </button>
      </div>
      {err && <p className="text-xs text-down">save failed — try again</p>}
    </div>
  );
}

/** Two-tap delete for the newest pay-in, in-theme (the /transit precedent): the
 *  first tap arms an amber-red "sure?", a second within 4s deletes. */
function DeleteIncomeButton({ onConfirm }: { onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  if (armed)
    return (
      <button
        type="button"
        title="confirm delete"
        onClick={onConfirm}
        className="border border-down px-1.5 text-down transition-colors hover:bg-down hover:text-bg"
      >
        sure?
      </button>
    );
  return (
    <button
      type="button"
      title="delete the last pay-in"
      onClick={() => setArmed(true)}
      className="text-muted transition-colors hover:text-down"
    >
      del
    </button>
  );
}

/**
 * One recurring debit: its name, the amount, the cadence in days, and the day it
 * last came out (today by default — the form is usually opened on the day the
 * charge is seen). A name another row already holds is refused rather than
 * silently replacing it.
 */
/** A debt: its name, the balance as of a day (from the lender's statement),
 *  and an optional plan that takes a fixed amount off every N days. With
 *  `asset`, an other asset instead: the same name · balance · day, no plan. */
function DebtEditor({
  asset = false,
  initial,
  taken,
  today,
  onSave,
  onCancel,
}: {
  asset?: boolean;
  initial: DebtEntry | AssetEntry | null;
  taken: string[];
  today: string;
  onSave: (fields: {
    name: string;
    date: string;
    balanceCents: number;
    plan: DebtPlan | null;
  }) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [nameInput, setNameInput] = useState(initial?.name ?? "");
  const [balanceInput, setBalanceInput] = useState(
    initial ? String(debtBalanceAt(initial, today) / 100) : "",
  );
  const [dateInput, setDateInput] = useState(today);
  const plan0 = initial && "plan" in initial ? initial.plan : undefined;
  const [planAmount, setPlanAmount] = useState(
    plan0 ? String(plan0.amountCents / 100) : "",
  );
  const [planEvery, setPlanEvery] = useState(
    plan0 ? String(plan0.everyDays) : "14",
  );
  const [planNext, setPlanNext] = useState(plan0?.next ?? today);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(false);

  const name = nameInput.trim();
  const balanceNum = Number(balanceInput);
  const amountNum = Number(planAmount);
  const everyNum = Number(planEvery);
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const hasPlan = !asset && planAmount.trim() !== "";
  const planValid =
    !hasPlan ||
    (Number.isFinite(amountNum) &&
      amountNum > 0 &&
      Number.isInteger(everyNum) &&
      everyNum >= 1 &&
      everyNum <= 31 &&
      day.test(planNext));
  const clash = taken.includes(name.toLowerCase());
  const valid =
    name.length > 0 &&
    name.length <= 60 &&
    !clash &&
    balanceInput.trim() !== "" &&
    Number.isFinite(balanceNum) &&
    balanceNum >= 0 &&
    day.test(dateInput) &&
    dateInput <= today &&
    planValid;

  async function submit() {
    if (!valid || saving) return;
    setSaving(true);
    setErr(false);
    const ok = await onSave({
      name,
      date: dateInput,
      balanceCents: Math.round(balanceNum * 100),
      plan: hasPlan
        ? {
            amountCents: Math.round(amountNum * 100),
            everyDays: everyNum,
            next: planNext,
          }
        : null,
    });
    if (ok) return;
    setErr(true);
    setSaving(false);
  }

  const row = (label: string, el: ReactNode) => (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted">{label}</span>
      {el}
    </label>
  );

  return (
    <div className="flex flex-col gap-2">
      {row(
        "name",
        <input
          value={nameInput}
          disabled={saving}
          onChange={(e) => setNameInput(e.target.value)}
          placeholder="name"
          className={`${input} w-36 text-right`}
        />,
      )}
      {row(
        asset ? "worth" : "owed",
        <input
          value={balanceInput}
          disabled={saving}
          inputMode="decimal"
          onChange={(e) => setBalanceInput(e.target.value)}
          placeholder="0"
          className={`${input} w-36 text-right`}
        />,
      )}
      {row(
        "as of",
        <input
          type="date"
          value={dateInput}
          max={today}
          disabled={saving}
          onChange={(e) => setDateInput(e.target.value)}
          className={`${input} w-36 text-right`}
        />,
      )}
      {asset ? (
        <p className="pt-1 text-[11px] text-muted">
          a past day adds to the history — type older balances from the
          statement so the net worth doesn&apos;t jump today
        </p>
      ) : (
        <>
          <p className="pt-1 text-[11px] text-muted">
            plan — optional; leave the amount blank if there is none
          </p>
          {row(
            "repayment",
            <input
              value={planAmount}
              disabled={saving}
              inputMode="decimal"
              onChange={(e) => setPlanAmount(e.target.value)}
              placeholder="none"
              className={`${input} w-36 text-right`}
            />,
          )}
        </>
      )}
      {hasPlan &&
        row(
          "every (days)",
          <input
            value={planEvery}
            disabled={saving}
            inputMode="numeric"
            onChange={(e) => setPlanEvery(e.target.value)}
            className={`${input} w-36 text-right`}
          />,
        )}
      {hasPlan &&
        row(
          "next payment",
          <input
            type="date"
            value={planNext}
            disabled={saving}
            onChange={(e) => setPlanNext(e.target.value)}
            className={`${input} w-36 text-right`}
          />,
        )}
      {clash && <p className="text-xs text-down">that name is taken</p>}
      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={submit}
          disabled={saving || !valid}
          className={btn}
        >
          {saving ? "sealing…" : "save"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className={btn}
        >
          cancel
        </button>
      </div>
      {err && <p className="text-xs text-down">save failed — try again</p>}
    </div>
  );
}

function DebitEditor({
  initial,
  taken,
  today,
  onSave,
  onCancel,
}: {
  initial: DebitEntry | null;
  taken: string[];
  today: string;
  onSave: (entry: DebitEntry) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [nameInput, setNameInput] = useState(initial?.name ?? "");
  const [amountInput, setAmountInput] = useState(
    initial ? String(initial.amountCents / 100) : "",
  );
  const [everyInput, setEveryInput] = useState(
    initial ? String(initial.everyDays) : "",
  );
  const [lastInput, setLastInput] = useState(initial?.last ?? today);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(false);

  const name = nameInput.trim();
  const amountNum = Number(amountInput);
  const everyNum = Number(everyInput);
  const clash = taken.includes(name.toLowerCase());
  const valid =
    name.length > 0 &&
    name.length <= 60 &&
    !clash &&
    amountInput.trim() !== "" &&
    Number.isFinite(amountNum) &&
    amountNum >= 0 &&
    Number.isInteger(everyNum) &&
    everyNum >= 1 &&
    everyNum <= 366 &&
    /^\d{4}-\d{2}-\d{2}$/.test(lastInput);

  async function submit() {
    if (!valid || saving) return;
    setSaving(true);
    setErr(false);
    // dollars → cents, rounded, so float drift can't leak into the figure
    const ok = await onSave({
      name,
      amountCents: Math.round(amountNum * 100),
      everyDays: everyNum,
      last: lastInput,
    });
    if (ok) return;
    setErr(true);
    setSaving(false);
  }

  const field = (
    label: string,
    value: string,
    set: (v: string) => void,
    placeholder: string,
    mode: "text" | "decimal" | "numeric",
  ) => (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted">{label}</span>
      <input
        value={value}
        disabled={saving}
        inputMode={mode}
        maxLength={mode === "text" ? 60 : undefined}
        onChange={(e) => set(e.target.value)}
        placeholder={placeholder}
        className={`${input} min-w-0 ${mode === "text" ? "w-44" : "w-32"} text-right`}
      />
    </label>
  );

  return (
    <div className="flex flex-col gap-2">
      {field("name", nameInput, setNameInput, "premium", "text")}
      {field("amount", amountInput, setAmountInput, "0", "decimal")}
      {field("every n days", everyInput, setEveryInput, "14", "numeric")}
      <label className="flex items-center justify-between gap-3 text-sm">
        <span className="text-muted">last debit</span>
        <input
          type="date"
          value={lastInput}
          disabled={saving}
          onChange={(e) => setLastInput(e.target.value)}
          className={`${input} w-40 text-right`}
        />
      </label>
      {clash && <p className="text-xs text-muted">name already in the list</p>}
      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={submit}
          disabled={saving || !valid}
          className={btn}
        >
          {saving ? "sealing…" : "save"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className={btn}
        >
          cancel
        </button>
      </div>
      {err && <p className="text-xs text-down">save failed — try again</p>}
    </div>
  );
}

/** The cash/HISA/rate editor — three validated inputs sealing today's entry. */
function CashEditor({
  initial,
  onSave,
  onCancel,
}: {
  initial: FinEntry | null;
  onSave: (f: {
    cash: number;
    hisa: number;
    rate: number | null;
  }) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [cashInput, setCashInput] = useState(
    initial ? String(initial.cash) : "",
  );
  const [hisaInput, setHisaInput] = useState(
    initial ? String(initial.hisa) : "",
  );
  const [rateInput, setRateInput] = useState(
    initial?.rate != null ? String(initial.rate) : "",
  );
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(false);

  const cashNum = Number(cashInput);
  const hisaNum = Number(hisaInput);
  const rateTrim = rateInput.trim();
  const rateNum = rateTrim === "" ? null : Number(rateTrim);
  const valid =
    Number.isFinite(cashNum) &&
    cashNum >= 0 &&
    Number.isFinite(hisaNum) &&
    hisaNum >= 0 &&
    (rateNum === null || (Number.isFinite(rateNum) && rateNum >= 0));

  async function submit() {
    if (!valid || saving) return;
    setSaving(true);
    setErr(false);
    if (await onSave({ cash: cashNum, hisa: hisaNum, rate: rateNum })) return;
    setErr(true);
    setSaving(false);
  }

  const field = (
    label: string,
    value: string,
    set: (v: string) => void,
    placeholder: string,
  ) => (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted">{label}</span>
      <input
        value={value}
        disabled={saving}
        inputMode="decimal"
        onChange={(e) => set(e.target.value)}
        placeholder={placeholder}
        className={`${input} w-32 text-right`}
      />
    </label>
  );

  return (
    <div className="flex flex-col gap-2">
      {field("cash", cashInput, setCashInput, "0")}
      {field("hisa", hisaInput, setHisaInput, "0")}
      {field("rate", rateInput, setRateInput, "—")}
      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={submit}
          disabled={saving || !valid}
          className={btn}
        >
          {saving ? "sealing…" : "save"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className={btn}
        >
          cancel
        </button>
      </div>
      {err && <p className="text-xs text-down">save failed — try again</p>}
    </div>
  );
}
