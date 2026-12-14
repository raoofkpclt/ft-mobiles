import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  TransactionService,
  type PayMode,
  type Transaction,
  type TransactionInput,
  type TxType,
} from "../../service/transactionService";

/* ---------- helpers ---------- */
const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");
const money = (n: number) => `${n < 0 ? "-" : ""}₹${Math.abs(n).toLocaleString("en-IN")}`;
const pad = (n: number) => String(n).padStart(2, "0");
const toDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toMonth = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const shiftDay = (s: string, n: number) => {
  const [y, m, d] = s.split("-").map(Number);
  return toDay(new Date(y, m - 1, d + n));
};
const shiftMonth = (s: string, n: number) => {
  const [y, m] = s.split("-").map(Number);
  return toMonth(new Date(y, m - 1 + n, 1));
};
const prettyDay = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
};
const shortDay = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
};
const prettyMonth = (s: string) => {
  const [y, m] = s.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
};
const sum = (list: Transaction[], type: TxType, mode?: PayMode) =>
  list.filter((t) => t.type === type && (!mode || t.mode === mode)).reduce((a, t) => a + t.amount, 0);

const MODE_LABEL: Record<PayMode, string> = { cash: "Cash", bank: "Bank" };

const PAGE_SIZES = [10, 25, 50];

/* page numbers with ellipsis, e.g. 1 … 4 5 6 … 12 */
function pageItems(total: number, cur: number): (number | "…")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const items: (number | "…")[] = [1];
  const start = Math.max(2, cur - 1);
  const end = Math.min(total - 1, cur + 1);
  if (start > 2) items.push("…");
  for (let i = start; i <= end; i++) items.push(i);
  if (end < total - 1) items.push("…");
  items.push(total);
  return items;
}

const inputCls =
  "w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none transition focus:border-sky-300/60 focus:bg-white/[0.07] disabled:cursor-not-allowed disabled:opacity-50";
const btnGhost =
  "rounded-lg border border-white/10 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-white/25 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300";
const labelCls = "mb-1.5 block text-[13px] text-neutral-400";

/* ---------- modal ---------- */
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-label={title} className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/10 bg-[#0a0d11] p-6 shadow-[0_30px_100px_-20px_rgba(0,0,0,0.9)]">
        <h2 className="mb-5 text-lg font-medium text-white">{title}</h2>
        {children}
      </div>
    </div>
  );
}

/* ---------- add / edit form ---------- */
function TxForm({
  tx,
  defaultDate,
  onClose,
  onDone,
}: {
  tx: Transaction | null;
  defaultDate: string;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const editing = !!tx;
  const [type, setType] = useState<TxType>(tx?.type ?? "income");
  const [amount, setAmount] = useState(tx ? String(tx.amount) : "");
  const [mode, setMode] = useState<PayMode>(tx?.mode ?? "cash");
  const [category, setCategory] = useState(tx?.category ?? INCOME_CATEGORIES[0]);
  const [date, setDate] = useState(tx?.date ?? defaultDate);
  const [note, setNote] = useState(tx?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const firstRef = useRef<HTMLInputElement>(null);
  useEffect(() => firstRef.current?.focus(), []);

  const categories = type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const pickType = (t: TxType) => {
    setType(t);
    setCategory((t === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES)[0]);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const amt = Number(amount);
    if (!amt || amt <= 0) return setError("Enter an amount greater than 0.");
    if (!date) return setError("Choose the date.");
    setError("");
    setBusy(true);
    const input: TransactionInput = { type, amount: amt, mode, category, note: note.trim(), date };
    try {
      if (tx) await TransactionService.update(tx.id, input);
      else await TransactionService.add(input);
      onDone(editing ? "Changes saved." : type === "income" ? "Income added." : "Expense added.");
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  const pill = (active: boolean, tone: string) =>
    `flex-1 rounded-xl border px-4 py-2.5 text-sm transition ${active ? tone : "border-white/10 text-neutral-400 hover:border-white/25"}`;

  return (
    <Modal title={editing ? "Edit transaction" : "New transaction"} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-5">
        <div className="flex gap-2" role="radiogroup" aria-label="Type">
          <button type="button" role="radio" aria-checked={type === "income"} onClick={() => pickType("income")} className={pill(type === "income", "border-emerald-400/50 bg-emerald-400/10 text-emerald-200")}>
            Income
          </button>
          <button type="button" role="radio" aria-checked={type === "expense"} onClick={() => pickType("expense")} className={pill(type === "expense", "border-red-400/50 bg-red-400/10 text-red-200")}>
            Expense
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={labelCls}>Amount (₹)</span>
            <input ref={firstRef} type="number" min="0" inputMode="decimal" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
          </label>
          <label className="block">
            <span className={labelCls}>Date</span>
            <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>

        <div>
          <span className={labelCls}>Paid through</span>
          <div className="flex gap-2" role="radiogroup" aria-label="Payment mode">
            {(["cash", "bank"] as PayMode[]).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={pill(mode === m, "border-sky-300/60 bg-sky-300/10 text-white")}>
                {MODE_LABEL[m]}
              </button>
            ))}
          </div>
        </div>

        <label className="block">
          <span className={labelCls}>Category</span>
          <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((c) => <option key={c} value={c} className="bg-[#0a0d11]">{c}</option>)}
          </select>
        </label>

        <label className="block">
          <span className={labelCls}>Note <span className="text-neutral-600">(optional)</span></span>
          <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder={type === "income" ? "e.g. Job #12 screen replacement" : "e.g. Shop rent for December"} />
        </label>

        {error && <div role="alert" className="rounded-xl border border-red-500/20 bg-red-950/50 px-3.5 py-2.5 text-sm text-red-300">{error}</div>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm text-neutral-400 hover:text-white">Cancel</button>
          <button type="submit" disabled={busy} className="rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-neutral-950 transition hover:bg-neutral-200 disabled:cursor-wait disabled:opacity-70">
            {busy ? "Saving…" : editing ? "Save changes" : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------- small summary card ---------- */
function Card({ label, value, tone, hint }: { label: string; value: string; tone?: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#0a0d11] p-4">
      <p className="text-xs text-neutral-500">{label}</p>
      <p className={`mt-1 text-xl font-medium ${tone ?? "text-white"}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-neutral-500">{hint}</p>}
    </div>
  );
}

/* ---------- page ---------- */
type View = "daily" | "monthly";

export default function Transactions() {
  const [all, setAll] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [view, setView] = useState<View>("daily");
  const [day, setDay] = useState(toDay(new Date()));
  const [month, setMonth] = useState(toMonth(new Date()));
  const [typeFilter, setTypeFilter] = useState<"all" | TxType>("all");
  const [modeFilter, setModeFilter] = useState<"all" | PayMode>("all");
  const [form, setForm] = useState<{ tx: Transaction | null } | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(
    () =>
      TransactionService.subscribe(
        (list) => { setAll(list); setLoading(false); setLoadError(""); },
        (e) => { setLoadError(e.message); setLoading(false); }
      ),
    []
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  /* back to page 1 whenever the period, filters or page size change */
  useEffect(() => { setPage(1); }, [view, day, month, typeFilter, modeFilter, pageSize]);

  /* everything in the chosen day or month */
  const period = useMemo(
    () => all.filter((t) => (view === "daily" ? t.date === day : t.date.startsWith(month))),
    [all, view, day, month]
  );

  /* what the table shows (period + type / mode filters) */
  const rows = useMemo(
    () => period.filter((t) => (typeFilter === "all" || t.type === typeFilter) && (modeFilter === "all" || t.mode === modeFilter)),
    [period, typeFilter, modeFilter]
  );

  /* one page of rows */
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages); // stays valid if the list shrinks (e.g. after a delete)
  const startIdx = (safePage - 1) * pageSize;
  const paged = rows.slice(startIdx, startIdx + pageSize);

  const income = sum(period, "income");
  const expense = sum(period, "expense");
  const net = income - expense;

  /* money in hand: all time, so it carries across days and months */
  const cashBalance = sum(all, "income", "cash") - sum(all, "expense", "cash");
  const bankBalance = sum(all, "income", "bank") - sum(all, "expense", "bank");

  /* day-wise totals for the monthly view */
  const byDay = useMemo(() => {
    if (view !== "monthly") return [];
    const map = new Map<string, { income: number; expense: number }>();
    for (const t of period) {
      const row = map.get(t.date) ?? { income: 0, expense: 0 };
      row[t.type] += t.amount;
      map.set(t.date, row);
    }
    return [...map.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [period, view]);

  /* expense totals per category for the period */
  const expenseByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of period) if (t.type === "expense") map.set(t.category, (map.get(t.category) ?? 0) + t.amount);
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [period]);

  const remove = async (t: Transaction) => {
    if (!window.confirm(`Delete this ${t.type} of ${money(t.amount)}?`)) return;
    try {
      await TransactionService.remove(t.id);
      setToast({ ok: true, text: "Transaction deleted." });
    } catch (e) {
      setToast({ ok: false, text: messageOf(e) });
    }
  };

  const done = (text: string) => {
    setForm(null);
    setToast({ ok: true, text });
  };

  const today = toDay(new Date());
  const thisMonth = toMonth(new Date());
  const chip = (active: boolean) =>
    `rounded-full border px-3.5 py-1.5 text-xs transition ${active ? "border-white/40 bg-white/10 text-white" : "border-white/10 text-neutral-400 hover:border-white/25"}`;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">Transactions</h1>
          <p className="mt-1.5 text-sm text-neutral-500">Track income and expenses, by cash or bank, day by day and month by month.</p>
        </div>
        <button onClick={() => setForm({ tx: null })} className="rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-neutral-950 shadow-[0_10px_30px_-10px_rgba(255,255,255,0.35)] transition hover:bg-neutral-200">
          + New transaction
        </button>
      </div>

      {toast && (
        <div role="status" className={`mt-5 rounded-xl border px-4 py-2.5 text-sm ${toast.ok ? "border-emerald-500/20 bg-emerald-950/50 text-emerald-300" : "border-red-500/20 bg-red-950/50 text-red-300"}`}>
          {toast.text}
        </div>
      )}

      {/* period picker */}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="flex gap-1.5" role="group" aria-label="View">
          <button className={chip(view === "daily")} aria-pressed={view === "daily"} onClick={() => setView("daily")}>Daily</button>
          <button className={chip(view === "monthly")} aria-pressed={view === "monthly"} onClick={() => setView("monthly")}>Monthly</button>
        </div>

        {view === "daily" ? (
          <div className="flex items-center gap-1.5">
            <button className={btnGhost} onClick={() => setDay(shiftDay(day, -1))} aria-label="Previous day">‹</button>
            <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Choose day" className={`${inputCls} w-auto py-1.5`} />
            <button className={btnGhost} onClick={() => setDay(shiftDay(day, 1))} aria-label="Next day">›</button>
            {day !== today && <button className={btnGhost} onClick={() => setDay(today)}>Today</button>}
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <button className={btnGhost} onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">‹</button>
            <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label="Choose month" className={`${inputCls} w-auto py-1.5`} />
            <button className={btnGhost} onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month">›</button>
            {month !== thisMonth && <button className={btnGhost} onClick={() => setMonth(thisMonth)}>This month</button>}
          </div>
        )}
        <p className="text-sm text-neutral-400">{view === "daily" ? prettyDay(day) : prettyMonth(month)}</p>
      </div>

      {/* summary */}
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <Card label="Income" value={money(income)} tone="text-emerald-300" hint={`Cash ${money(sum(period, "income", "cash"))} · Bank ${money(sum(period, "income", "bank"))}`} />
        <Card label="Expenses" value={money(expense)} tone="text-red-300" hint={`Cash ${money(sum(period, "expense", "cash"))} · Bank ${money(sum(period, "expense", "bank"))}`} />
        <Card label="Net" value={money(net)} tone={net >= 0 ? "text-emerald-300" : "text-red-300"} hint={net >= 0 ? "Profit for this period" : "Loss for this period"} />
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Card label="Cash in hand (all time)" value={money(cashBalance)} hint={`This period: ${money(sum(period, "income", "cash") - sum(period, "expense", "cash"))}`} />
        <Card label="Bank balance (all time)" value={money(bankBalance)} hint={`This period: ${money(sum(period, "income", "bank") - sum(period, "expense", "bank"))}`} />
      </div>

      {/* monthly: day-wise breakdown + expense categories */}
      {view === "monthly" && byDay.length > 0 && (
        <div className="mt-5 grid gap-3 lg:grid-cols-[2fr_1fr]">
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0a0d11]">
            <p className="border-b border-white/10 px-5 py-3 text-xs text-neutral-500">Day by day (tap a day to open it)</p>
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-neutral-500">
                  <tr>
                    <th className="px-5 py-2 font-medium">Date</th>
                    <th className="px-5 py-2 text-right font-medium">Income</th>
                    <th className="px-5 py-2 text-right font-medium">Expense</th>
                    <th className="px-5 py-2 text-right font-medium">Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {byDay.map(([d, v]) => (
                    <tr key={d} className="cursor-pointer hover:bg-white/[0.03]" onClick={() => { setDay(d); setView("daily"); }}>
                      <td className="px-5 py-2.5 text-white">{shortDay(d)}</td>
                      <td className="px-5 py-2.5 text-right text-emerald-300">{money(v.income)}</td>
                      <td className="px-5 py-2.5 text-right text-red-300">{money(v.expense)}</td>
                      <td className="px-5 py-2.5 text-right text-white">{money(v.income - v.expense)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#0a0d11] p-5">
            <p className="text-xs text-neutral-500">Expenses by category</p>
            {expenseByCategory.length === 0 ? (
              <p className="mt-3 text-sm text-neutral-500">No expenses this month.</p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {expenseByCategory.map(([c, v]) => (
                  <li key={c}>
                    <div className="flex justify-between text-sm">
                      <span className="text-neutral-300">{c}</span>
                      <span className="text-white">{money(v)}</span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-white/5">
                      <div className="h-full rounded-full bg-red-300/60" style={{ width: `${Math.max(4, (v / expense) * 100)}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* filters */}
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by type">
          {(["all", "income", "expense"] as const).map((t) => (
            <button key={t} className={chip(typeFilter === t)} aria-pressed={typeFilter === t} onClick={() => setTypeFilter(t)}>
              {t === "all" ? "All" : t === "income" ? "Income" : "Expenses"}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by payment mode">
          {(["all", "cash", "bank"] as const).map((m) => (
            <button key={m} className={chip(modeFilter === m)} aria-pressed={modeFilter === m} onClick={() => setModeFilter(m)}>
              {m === "all" ? "Cash + Bank" : MODE_LABEL[m]}
            </button>
          ))}
        </div>
      </div>

      {/* list */}
      <div className="mt-4 overflow-hidden rounded-2xl border border-white/10 bg-[#0a0d11]">
        {loadError ? (
          <p role="alert" className="p-8 text-center text-sm text-red-300">{loadError}</p>
        ) : loading ? (
          <div className="space-y-px" aria-busy="true">
            {[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse bg-white/[0.03]" />)}
          </div>
        ) : rows.length === 0 ? (
          <p className="p-10 text-center text-sm text-neutral-500">
            {period.length === 0 ? `No transactions ${view === "daily" ? "on this day" : "this month"}.` : "No transactions match the filters."}
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="border-b border-white/10 text-xs text-neutral-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Date</th>
                    <th className="px-5 py-3 font-medium">Category</th>
                    <th className="px-5 py-3 font-medium">Note</th>
                    <th className="px-5 py-3 font-medium">Mode</th>
                    <th className="px-5 py-3 text-right font-medium">Amount</th>
                    <th className="px-5 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {paged.map((t) => (
                    <tr key={t.id}>
                      <td className="px-5 py-3 align-top text-neutral-300">{shortDay(t.date)}</td>
                      <td className="px-5 py-3 align-top">
                        <span className={`rounded-full border px-2.5 py-0.5 text-xs ${t.type === "income" ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200" : "border-red-400/30 bg-red-400/10 text-red-200"}`}>
                          {t.category}
                        </span>
                      </td>
                      <td className="max-w-[240px] truncate px-5 py-3 align-top text-neutral-400" title={t.note}>{t.note || "-"}</td>
                      <td className="px-5 py-3 align-top text-neutral-300">{MODE_LABEL[t.mode]}</td>
                      <td className={`px-5 py-3 text-right align-top font-medium ${t.type === "income" ? "text-emerald-300" : "text-red-300"}`}>
                        {t.type === "income" ? "+" : "-"}{money(t.amount)}
                      </td>
                      <td className="px-5 py-3 align-top">
                        <div className="flex justify-end gap-1.5">
                          <button className={btnGhost} onClick={() => setForm({ tx: t })}>Edit</button>
                          <button className={`${btnGhost} hover:border-red-400/40 hover:text-red-300`} onClick={() => void remove(t)}>Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* pagination bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-3 text-xs text-neutral-400">
              <div className="flex flex-wrap items-center gap-4">
                <span>
                  Showing {startIdx + 1}–{Math.min(startIdx + pageSize, rows.length)} of {rows.length}
                </span>
                <label className="flex items-center gap-2">
                  Rows
                  <select
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    aria-label="Rows per page"
                    className="rounded-lg border border-white/10 bg-transparent px-2 py-1 text-xs text-white outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300"
                  >
                    {PAGE_SIZES.map((n) => (
                      <option key={n} value={n} className="bg-[#0a0d11]">{n}</option>
                    ))}
                  </select>
                </label>
              </div>

              {totalPages > 1 && (
                <nav className="flex items-center gap-1" aria-label="Pagination">
                  <button
                    className={`${btnGhost} disabled:cursor-not-allowed disabled:opacity-40`}
                    disabled={safePage === 1}
                    onClick={() => setPage(safePage - 1)}
                  >
                    Prev
                  </button>
                  {pageItems(totalPages, safePage).map((p, i) =>
                    p === "…" ? (
                      <span key={`gap-${i}`} className="px-1.5 text-neutral-600">…</span>
                    ) : (
                      <button
                        key={p}
                        onClick={() => setPage(p)}
                        aria-current={p === safePage ? "page" : undefined}
                        className={`min-w-[32px] rounded-lg border px-2.5 py-1.5 text-xs transition ${
                          p === safePage
                            ? "border-white/40 bg-white/10 text-white"
                            : "border-white/10 text-neutral-400 hover:border-white/25 hover:text-white"
                        }`}
                      >
                        {p}
                      </button>
                    )
                  )}
                  <button
                    className={`${btnGhost} disabled:cursor-not-allowed disabled:opacity-40`}
                    disabled={safePage === totalPages}
                    onClick={() => setPage(safePage + 1)}
                  >
                    Next
                  </button>
                </nav>
              )}
            </div>
          </>
        )}
      </div>

      {form && (
        <TxForm
          tx={form.tx}
          defaultDate={view === "daily" ? day : month === thisMonth ? today : `${month}-01`}
          onClose={() => setForm(null)}
          onDone={done}
        />
      )}
    </div>
  );
}