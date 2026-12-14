import { useEffect, useMemo, useState } from "react";
import {
  ACCOUNTS,
  MODES,
  OPERATORS,
  RechargeService,
  accountLabel,
  effects,
  type AccountKey,
  type EntryType,
  type RechargeEntry,
} from "../../service/reachargeService";

/* ---------- helpers ---------- */
const money = (n: number) => `${n < 0 ? "-" : ""}₹${Math.abs(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const pad = (n: number) => String(n).padStart(2, "0");
const toDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const r2 = (n: number) => Math.round(n * 100) / 100;
const shiftDay = (day: string, by: number) => {
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() + by);
  return toDay(d);
};
const prettyDay = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
const shortDay = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });

type Balances = Record<AccountKey, number>;

const emptyBalances = (): Balances =>
  Object.fromEntries(ACCOUNTS.map((a) => [a.key, 0])) as Balances;

function sumEffects(list: RechargeEntry[]): Balances {
  const b = emptyBalances();
  for (const e of list) {
    for (const [k, v] of Object.entries(effects(e))) b[k as AccountKey] += v ?? 0;
  }
  for (const k of Object.keys(b) as AccountKey[]) b[k] = r2(b[k]);
  return b;
}

const totalOf = (b: Balances) => r2(Object.values(b).reduce((a, v) => a + v, 0));
const walletsOf = (b: Balances) => r2(OPERATORS.reduce((a, o) => a + b[o.key], 0));
const moneyOf = (b: Balances) => r2(MODES.reduce((a, m) => a + b[m.key], 0));

const TYPE_LABEL: Record<EntryType, string> = {
  sale: "Recharge",
  topup: "Top-up",
  expense: "Expense",
  income: "Income",
  transfer: "Transfer",
  adjust: "Closing balance",
};

const inputCls =
  "w-full rounded-xl border border-white/10 bg-[#0a0d11] px-3 py-2 text-sm text-white outline-none placeholder:text-neutral-600 focus:border-white/30";

const signed = (n: number) => `${n > 0 ? "+" : ""}${money(n)}`;
const changeTone = (n: number) => (n === 0 ? "text-neutral-500" : n > 0 ? "text-emerald-300" : "text-red-300");

/* ---------- small pieces ---------- */
function Card({ label, value, tone, hint }: { label: string; value: string; tone?: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#0a0d11] p-4">
      <p className="text-xs text-neutral-500">{label}</p>
      <p className={`mt-1 text-xl font-medium ${tone ?? "text-white"}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-neutral-500">{hint}</p>}
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-base font-medium text-white">{title}</h2>
      {children}
    </section>
  );
}

/* ---------- page ---------- */
const Recharge = () => {
  const [entries, setEntries] = useState<RechargeEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const today = toDay(new Date());
  const [date, setDate] = useState(today);

  // closing balance inputs
  const [actual, setActual] = useState<Partial<Record<AccountKey, string>>>({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [saved, setSaved] = useState("");

  useEffect(
    () =>
      RechargeService.subscribe(
        (list) => {
          setEntries(list);
          setLoading(false);
          setError("");
        },
        (e) => {
          setError(e.message);
          setLoading(false);
        }
      ),
    []
  );

  // clear the form when the day changes
  useEffect(() => {
    setActual({});
    setFormError("");
    setSaved("");
  }, [date]);

  /* balances at the start and end of the selected day */
  const opening = useMemo(() => sumEffects(entries.filter((e) => e.date < date)), [entries, date]);
  const closing = useMemo(() => sumEffects(entries.filter((e) => e.date <= date)), [entries, date]);
  const dayEntries = useMemo(
    () => entries.filter((e) => e.date === date).sort((a, b) => b.createdAt - a.createdAt),
    [entries, date]
  );

  /* last 10 days that have entries: closing balance of every account */
  const history = useMemo(() => {
    const days = [...new Set(entries.map((e) => e.date))].sort();
    const run = emptyBalances();
    let prevTotal = 0;
    const rows = days.map((d) => {
      for (const e of entries.filter((x) => x.date === d)) {
        for (const [k, v] of Object.entries(effects(e))) run[k as AccountKey] = r2(run[k as AccountKey] + (v ?? 0));
      }
      const total = totalOf(run);
      const row = { date: d, balances: { ...run } as Balances, total, change: r2(total - prevTotal) };
      prevTotal = total;
      return row;
    });
    return rows.reverse().slice(0, 10);
  }, [entries]);

  /* rows for the form */
  const rows = ACCOUNTS.map((a) => {
    const raw = actual[a.key];
    const has = raw !== undefined && raw.trim() !== "";
    const valid = !has || Number.isFinite(Number(raw));
    const diff = has && valid ? r2(Number(raw) - closing[a.key]) : 0;
    return { ...a, has, valid, diff };
  });
  const pending = rows.filter((r) => r.has && r.valid && r.diff !== 0);

  async function save() {
    setFormError("");
    setSaved("");
    if (rows.some((r) => !r.valid)) return setFormError("One of the balances is not a number.");
    if (!rows.some((r) => r.has)) return setFormError("Enter the closing balance for at least one account.");
    if (pending.length === 0) return setSaved("Already matches. Nothing to change.");

    setSaving(true);
    try {
      await Promise.all(
        pending.map((r) =>
          RechargeService.add({
            date,
            type: "adjust",
            account: r.key,
            mode: null,
            amount: r.diff,
            commission: 0,
            note: "Closing balance",
          })
        )
      );
      setActual({});
      setSaved(`Closing balance saved for ${prettyDay(date)}.`);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Could not save the closing balance.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(e: RechargeEntry) {
    if (!window.confirm(`Delete this ${TYPE_LABEL[e.type].toLowerCase()} of ${money(e.amount)}?`)) return;
    try {
      await RechargeService.remove(e.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the entry.");
    }
  }

  /* ---------- render ---------- */
  if (loading) {
    return (
      <div className="space-y-3" aria-busy="true">
        {[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-white/[0.03]" />)}
      </div>
    );
  }

  const openTotal = totalOf(opening);
  const closeTotal = totalOf(closing);

  return (
    <div>
      <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">Recharge</h1>
      <p className="mt-1.5 text-sm text-neutral-500">Enter the closing balance of each account at the end of the day.</p>

      {error && (
        <p role="alert" className="mt-6 rounded-xl border border-red-500/20 bg-red-950/50 px-4 py-3 text-sm text-red-300">{error}</p>
      )}

      {/* date picker */}
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setDate(shiftDay(date, -1))} className="rounded-xl border border-white/10 px-3 py-2 text-sm text-neutral-300 hover:text-white" aria-label="Previous day">←</button>
        <input type="date" className={`${inputCls} !w-auto`} value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} />
        <button type="button" onClick={() => setDate(shiftDay(date, 1))} disabled={date >= today} className="rounded-xl border border-white/10 px-3 py-2 text-sm text-neutral-300 hover:text-white disabled:opacity-40" aria-label="Next day">→</button>
        {date !== today && (
          <button type="button" onClick={() => setDate(today)} className="rounded-xl border border-white/10 px-3 py-2 text-sm text-neutral-300 hover:text-white">Today</button>
        )}
        <span className="text-sm text-neutral-500">{prettyDay(date)}</span>
      </div>

      {/* totals */}
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Card label="Opening total" value={money(openTotal)} hint="Previous day's closing" />
        <Card
          label="Closing total"
          value={money(closeTotal)}
          tone={closeTotal < 0 ? "text-red-300" : undefined}
          hint={`Operators ${money(walletsOf(closing))} · Cash + account ${money(moneyOf(closing))}`}
        />
        <Card
          label="Day change"
          value={signed(r2(closeTotal - openTotal))}
          tone={changeTone(r2(closeTotal - openTotal))}
        />
      </div>

      {/* closing balance form */}
      <Panel title="Closing balance">
        <div className="rounded-2xl border border-white/10 bg-[#0a0d11] p-5">
          <p className="text-sm text-neutral-400">
            Type the real balance of each account. Leave an account blank to keep its current figure.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((r) => {
              const dayChange = r2((r.has && r.valid ? Number(actual[r.key]) : closing[r.key]) - opening[r.key]);
              return (
                <label key={r.key} className="block text-xs text-neutral-500">
                  {r.label}
                  <span className="ml-1 text-neutral-600">(opening {money(opening[r.key])})</span>
                  <input
                    className={`${inputCls} mt-1`}
                    inputMode="decimal"
                    placeholder={String(closing[r.key])}
                    value={actual[r.key] ?? ""}
                    onChange={(e) => setActual((p) => ({ ...p, [r.key]: e.target.value }))}
                  />
                  <span className={`mt-1 block ${changeTone(dayChange)}`}>
                    {dayChange === 0 ? "No change today" : `${signed(dayChange)} today`}
                  </span>
                </label>
              );
            })}
          </div>

          {formError && <p role="alert" className="mt-3 text-sm text-red-300">{formError}</p>}
          {saved && <p className="mt-3 text-sm text-emerald-300">{saved}</p>}

          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-xs text-neutral-500">Saved to {prettyDay(date)}</p>
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="rounded-xl bg-white px-4 py-2 text-sm font-medium text-black transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save closing balance"}
            </button>
          </div>
        </div>

        {/* what was saved */}
        <div className="mt-3 overflow-hidden rounded-2xl border border-white/10 bg-[#0a0d11]">
          <p className="border-b border-white/10 px-5 py-3 text-xs text-neutral-500">Saved on this day</p>
          {dayEntries.length === 0 ? (
            <p className="p-6 text-center text-sm text-neutral-500">Nothing saved for this day.</p>
          ) : (
            <ul className="divide-y divide-white/5">
              {dayEntries.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <span className="min-w-0 truncate text-white">
                    {TYPE_LABEL[e.type]}
                    {e.account && <span className="text-neutral-500"> · {accountLabel(e.account)}</span>}
                    {e.type !== "adjust" && e.note && <span className="text-neutral-500"> · {e.note}</span>}
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    <span className={e.type === "adjust" ? changeTone(e.amount) : "text-white"}>
                      {e.type === "adjust" ? signed(e.amount) : money(e.amount)}
                    </span>
                    <button type="button" onClick={() => remove(e)} className="text-xs text-neutral-500 hover:text-red-300">Delete</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Panel>

      {/* history */}
      <Panel title="Recent days">
        <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#0a0d11]">
          {history.length === 0 ? (
            <p className="p-6 text-center text-sm text-neutral-500">No days recorded yet.</p>
          ) : (
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr className="border-b border-white/10 text-left text-xs text-neutral-500">
                  <th className="px-5 py-3 font-normal">Date</th>
                  {ACCOUNTS.map((a) => (
                    <th key={a.key} className="px-3 py-3 text-right font-normal">{a.label}</th>
                  ))}
                  <th className="px-3 py-3 text-right font-normal">Total</th>
                  <th className="px-5 py-3 text-right font-normal">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {history.map((h) => (
                  <tr key={h.date} className="cursor-pointer hover:bg-white/[0.02]" onClick={() => setDate(h.date)}>
                    <td className="px-5 py-3 text-white">{shortDay(h.date)}</td>
                    {ACCOUNTS.map((a) => (
                      <td key={a.key} className="px-3 py-3 text-right text-neutral-300">{money(h.balances[a.key])}</td>
                    ))}
                    <td className="px-3 py-3 text-right text-white">{money(h.total)}</td>
                    <td className={`px-5 py-3 text-right ${changeTone(h.change)}`}>{signed(h.change)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <p className="mt-2 text-xs text-neutral-500">Tap a row to open that day and fix its closing balance.</p>
      </Panel>
    </div>
  );
};

export default Recharge;