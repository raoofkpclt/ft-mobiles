import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  BillService,
  PaymentService,
  ReturnService,
  VendorService,
  type Bill,
  type BillInput,
  type LineItem,
  type PurchaseReturn,
  type Vendor,
  type VendorInput,
  type VendorPayment,
} from "../../service/purchaseService";
import type { PayMode } from "../../service/transactionService";

/* ---------- helpers ---------- */
const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");
const r2 = (n: number) => Math.round(n * 100) / 100;
const money = (n: number) => `${n < 0 ? "-" : ""}₹${Math.abs(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const pad = (n: number) => String(n).padStart(2, "0");
const toDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const shortDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};
const byNewest = <T extends { date: string; createdAt: number }>(a: T, b: T) =>
  a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1;

const MODE_LABEL: Record<PayMode, string> = { cash: "Cash", bank: "Bank" };

const inputCls =
  "w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none transition focus:border-sky-300/60 focus:bg-white/[0.07] disabled:cursor-not-allowed disabled:opacity-50";
const btnGhost =
  "rounded-lg border border-white/10 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-white/25 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300";
const btnDanger = `${btnGhost} hover:border-red-400/40 hover:text-red-300`;
const labelCls = "mb-1.5 block text-[13px] text-neutral-400";

/* ---------- product rows (used by bills and returns) ----------
   rate = cost price (what you pay the vendor), sell = selling price (purchase bills only) */
type Row = { name: string; qty: string; rate: string; sell: string };
const emptyRow = (): Row => ({ name: "", qty: "1", rate: "", sell: "" });
const rowsOf = (items: LineItem[]): Row[] =>
  items.length
    ? items.map((i) => ({
        name: i.name,
        qty: String(i.qty),
        rate: String(i.rate),
        sell: i.sellingPrice != null ? String(i.sellingPrice) : "",
      }))
    : [emptyRow()];

function parseRows(rows: Row[], needSell = false): { items: LineItem[]; error?: string } {
  const items: LineItem[] = [];
  for (const r of rows) {
    const name = r.name.trim();
    if (!name && !r.rate.trim() && !r.sell.trim()) continue; // blank row
    const qty = Number(r.qty);
    const rate = Number(r.rate);
    const sell = Number(r.sell);
    if (!name) return { items, error: "Enter a product name on every row." };
    if (!(qty > 0)) return { items, error: `Enter a quantity for ${name}.` };
    if (r.rate.trim() === "" || !(rate >= 0)) return { items, error: `Enter the cost price for ${name}.` };
    if (needSell) {
      if (r.sell.trim() === "" || !(sell >= 0)) return { items, error: `Enter the selling price for ${name}.` };
      items.push({ name, qty, rate, sellingPrice: sell, amount: r2(qty * rate) });
    } else {
      items.push({ name, qty, rate, amount: r2(qty * rate) }); // no sellingPrice key: Firestore rejects undefined
    }
  }
  if (!items.length) return { items, error: "Add at least one product." };
  return { items };
}

/* ---------- paging ---------- */
const PAGE_SIZES = [10, 25, 50];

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

type PagerState = {
  page: number; totalPages: number; size: number; start: number; total: number;
  setPage: (p: number) => void; setSize: (n: number) => void;
};

function usePaging<T>(rows: T[], resetKey: string) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  useEffect(() => { setPage(1); }, [resetKey, size]);
  const totalPages = Math.max(1, Math.ceil(rows.length / size));
  const safe = Math.min(page, totalPages);
  const start = (safe - 1) * size;
  const pager: PagerState = { page: safe, totalPages, size, start, total: rows.length, setPage, setSize };
  return { paged: rows.slice(start, start + size), pager };
}

function Pager({ page, totalPages, size, start, total, setPage, setSize }: PagerState) {
  if (total === 0) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-3 text-xs text-neutral-400">
      <div className="flex flex-wrap items-center gap-4">
        <span>Showing {start + 1}–{Math.min(start + size, total)} of {total}</span>
        <label className="flex items-center gap-2">
          Rows
          <select
            value={size}
            onChange={(e) => setSize(Number(e.target.value))}
            aria-label="Rows per page"
            className="rounded-lg border border-white/10 bg-transparent px-2 py-1 text-xs text-white outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300"
          >
            {PAGE_SIZES.map((n) => <option key={n} value={n} className="bg-[#0a0d11]">{n}</option>)}
          </select>
        </label>
      </div>
      {totalPages > 1 && (
        <nav className="flex items-center gap-1" aria-label="Pagination">
          <button className={`${btnGhost} disabled:cursor-not-allowed disabled:opacity-40`} disabled={page === 1} onClick={() => setPage(page - 1)}>Prev</button>
          {pageItems(totalPages, page).map((p, i) =>
            p === "…" ? (
              <span key={`gap-${i}`} className="px-1.5 text-neutral-600">…</span>
            ) : (
              <button
                key={p}
                onClick={() => setPage(p)}
                aria-current={p === page ? "page" : undefined}
                className={`min-w-[32px] rounded-lg border px-2.5 py-1.5 text-xs transition ${p === page ? "border-white/40 bg-white/10 text-white" : "border-white/10 text-neutral-400 hover:border-white/25 hover:text-white"}`}
              >
                {p}
              </button>
            )
          )}
          <button className={`${btnGhost} disabled:cursor-not-allowed disabled:opacity-40`} disabled={page === totalPages} onClick={() => setPage(page + 1)}>Next</button>
        </nav>
      )}
    </div>
  );
}

/* ---------- small shared pieces ---------- */
function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-label={title} className={`relative max-h-[92vh] w-full overflow-y-auto rounded-3xl border border-white/10 bg-[#0a0d11] p-6 shadow-[0_30px_100px_-20px_rgba(0,0,0,0.9)] ${wide ? "max-w-3xl" : "max-w-lg"}`}>
        <h2 className="mb-5 text-lg font-medium text-white">{title}</h2>
        {children}
      </div>
    </div>
  );
}

function Card({ label, value, tone, hint }: { label: string; value: string; tone?: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#0a0d11] p-4">
      <p className="text-xs text-neutral-500">{label}</p>
      <p className={`mt-1 text-xl font-medium ${tone ?? "text-white"}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-neutral-500">{hint}</p>}
    </div>
  );
}

function Panel({ loadError, loading, empty, children }: { loadError: string; loading: boolean; empty: string | null; children: ReactNode }) {
  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-white/10 bg-[#0a0d11]">
      {loadError ? (
        <p role="alert" className="p-8 text-center text-sm text-red-300">{loadError}</p>
      ) : loading ? (
        <div className="space-y-px" aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse bg-white/[0.03]" />)}
        </div>
      ) : empty ? (
        <p className="p-10 text-center text-sm text-neutral-500">{empty}</p>
      ) : (
        children
      )}
    </div>
  );
}

const ErrorBox = ({ text }: { text: string }) =>
  text ? <div role="alert" className="rounded-xl border border-red-500/20 bg-red-950/50 px-3.5 py-2.5 text-sm text-red-300">{text}</div> : null;

function FormButtons({ busy, onClose, label }: { busy: boolean; onClose: () => void; label: string }) {
  return (
    <div className="flex justify-end gap-2 pt-1">
      <button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm text-neutral-400 hover:text-white">Cancel</button>
      <button type="submit" disabled={busy} className="rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-neutral-950 transition hover:bg-neutral-200 disabled:cursor-wait disabled:opacity-70">
        {busy ? "Saving…" : label}
      </button>
    </div>
  );
}

function ModePicker({ mode, onChange }: { mode: PayMode; onChange: (m: PayMode) => void }) {
  return (
    <div className="flex gap-2" role="radiogroup" aria-label="Payment mode">
      {(["cash", "bank"] as PayMode[]).map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={mode === m}
          onClick={() => onChange(m)}
          className={`flex-1 rounded-xl border px-4 py-2.5 text-sm transition ${mode === m ? "border-sky-300/60 bg-sky-300/10 text-white" : "border-white/10 text-neutral-400 hover:border-white/25"}`}
        >
          {MODE_LABEL[m]}
        </button>
      ))}
    </div>
  );
}

/* showSell: purchase bills show cost price + selling price; returns show a single rate */
function ItemsEditor({ rows, onChange, names, showSell }: { rows: Row[]; onChange: (r: Row[]) => void; names: string[]; showSell?: boolean }) {
  const set = (i: number, p: Partial<Row>) => onChange(rows.map((r, idx) => (idx === i ? { ...r, ...p } : r)));
  const total = rows.reduce((a, r) => a + (Number(r.qty) || 0) * (Number(r.rate) || 0), 0);
  const c = showSell
    ? { name: "sm:col-span-3", qty: "col-span-2 sm:col-span-2", rate: "col-span-3 sm:col-span-2", amount: "col-span-3 sm:col-span-2", remove: "col-span-1 sm:col-span-1" }
    : { name: "sm:col-span-5", qty: "col-span-3 sm:col-span-2", rate: "col-span-4 sm:col-span-2", amount: "col-span-3 sm:col-span-2", remove: "col-span-2 sm:col-span-1" };
  return (
    <div>
      <datalist id="product-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
      <div className="mb-1.5 hidden grid-cols-12 gap-2 text-[13px] text-neutral-400 sm:grid">
        <span className={showSell ? "col-span-3" : "col-span-5"}>Product</span>
        <span className="col-span-2">Qty</span>
        <span className="col-span-2">{showSell ? "Cost price (₹)" : "Rate (₹)"}</span>
        {showSell && <span className="col-span-2">Selling price (₹)</span>}
        <span className="col-span-2 text-right">Amount</span>
      </div>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-12 items-center gap-2">
            <input list="product-names" aria-label="Product" className={`${inputCls} col-span-12 ${c.name}`} value={r.name} onChange={(e) => set(i, { name: e.target.value })} placeholder="Product name" />
            <input type="number" min="0" step="any" inputMode="decimal" aria-label="Quantity" className={`${inputCls} ${c.qty}`} value={r.qty} onChange={(e) => set(i, { qty: e.target.value })} placeholder="Qty" />
            <input type="number" min="0" step="any" inputMode="decimal" aria-label={showSell ? "Cost price" : "Rate"} className={`${inputCls} ${c.rate}`} value={r.rate} onChange={(e) => set(i, { rate: e.target.value })} placeholder={showSell ? "Cost" : "Rate"} />
            {showSell && (
              <input type="number" min="0" step="any" inputMode="decimal" aria-label="Selling price" className={`${inputCls} col-span-3 sm:col-span-2`} value={r.sell} onChange={(e) => set(i, { sell: e.target.value })} placeholder="Sell" />
            )}
            <div className={`${c.amount} text-right text-sm text-white`}>{money(r2((Number(r.qty) || 0) * (Number(r.rate) || 0)))}</div>
            <button
              type="button"
              aria-label="Remove product"
              disabled={rows.length === 1}
              onClick={() => onChange(rows.filter((_, idx) => idx !== i))}
              className={`${c.remove} rounded-lg border border-white/10 py-2 text-xs text-neutral-400 transition hover:border-red-400/40 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-30`}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between">
        <button type="button" className={btnGhost} onClick={() => onChange([...rows, emptyRow()])}>+ Add product</button>
        <p className="text-sm text-neutral-400">Total <span className="ml-2 text-base font-medium text-white">{money(r2(total))}</span></p>
      </div>
    </div>
  );
}

function VendorSelect({ vendors, value, onChange, disabled }: { vendors: Vendor[]; value: string; onChange: (id: string) => void; disabled?: boolean }) {
  return (
    <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} aria-label="Vendor">
      <option value="" className="bg-[#0a0d11]">Select vendor</option>
      {vendors.map((v) => <option key={v.id} value={v.id} className="bg-[#0a0d11]">{v.name}</option>)}
    </select>
  );
}

/* ---------- vendor form ---------- */
function VendorForm({ vendor, onClose, onDone }: { vendor: Vendor | null; onClose: () => void; onDone: (msg: string) => void }) {
  const editing = !!vendor;
  const [name, setName] = useState(vendor?.name ?? "");
  const [phone, setPhone] = useState(vendor?.phone ?? "");
  const [place, setPlace] = useState(vendor?.place ?? "");
  const [opening, setOpening] = useState(vendor ? String(vendor.openingBalance) : "");
  const [note, setNote] = useState(vendor?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const firstRef = useRef<HTMLInputElement>(null);
  useEffect(() => { firstRef.current?.focus(); }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) return setError("Enter the vendor name.");
    const open = opening.trim() === "" ? 0 : Number(opening);
    if (!Number.isFinite(open)) return setError("Enter a valid opening balance.");
    setError("");
    setBusy(true);
    const input: VendorInput = { name: name.trim(), phone: phone.trim(), place: place.trim(), openingBalance: r2(open), note: note.trim() };
    try {
      if (vendor) await VendorService.update(vendor.id, input);
      else await VendorService.add(input);
      onDone(editing ? "Vendor updated." : "Vendor added.");
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={editing ? "Edit vendor" : "Add vendor"} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <label className="block">
          <span className={labelCls}>Vendor name</span>
          <input ref={firstRef} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sharaf Mobile Parts" />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={labelCls}>Phone</span>
            <input type="tel" className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" />
          </label>
          <label className="block">
            <span className={labelCls}>Place</span>
            <input className={inputCls} value={place} onChange={(e) => setPlace(e.target.value)} placeholder="e.g. Calicut" />
          </label>
        </div>
        <label className="block">
          <span className={labelCls}>Opening balance (₹) <span className="text-neutral-600">amount you already owe them</span></span>
          <input type="number" step="any" inputMode="decimal" className={inputCls} value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0" />
        </label>
        <label className="block">
          <span className={labelCls}>Note <span className="text-neutral-600">(optional)</span></span>
          <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Pays by cheque only" />
        </label>
        <ErrorBox text={error} />
        <FormButtons busy={busy} onClose={onClose} label={editing ? "Save changes" : "Add vendor"} />
      </form>
    </Modal>
  );
}

/* ---------- purchase form ---------- */
function BillForm({
  bill, vendors, bills, names, onClose, onDone,
}: {
  bill: Bill | null; vendors: Vendor[]; bills: Bill[]; names: string[];
  onClose: () => void; onDone: (msg: string, ok?: boolean) => void;
}) {
  const editing = !!bill;
  const [vendorId, setVendorId] = useState(bill?.vendorId ?? "");
  const [billNo, setBillNo] = useState(bill?.billNo ?? "");
  const [date, setDate] = useState(bill?.date ?? toDay(new Date()));
  const [rows, setRows] = useState<Row[]>(rowsOf(bill?.items ?? []));
  const [note, setNote] = useState(bill?.note ?? "");
  const [paidNow, setPaidNow] = useState("");
  const [paidMode, setPaidMode] = useState<PayMode>("cash");
  const [recordExpense, setRecordExpense] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const total = r2(rows.reduce((a, r) => a + (Number(r.qty) || 0) * (Number(r.rate) || 0), 0));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const vendor = vendors.find((v) => v.id === vendorId);
    if (!vendor) return setError("Choose the vendor.");
    if (!date) return setError("Choose the bill date.");
    const parsed = parseRows(rows, true); // purchases need cost price and selling price
    if (parsed.error) return setError(parsed.error);
    const no = billNo.trim();
    if (no && bills.some((b) => b.id !== bill?.id && b.vendorId === vendorId && b.billNo.toLowerCase() === no.toLowerCase()))
      return setError(`${vendor.name} already has a bill numbered ${no}.`);
    const billTotal = r2(parsed.items.reduce((a, i) => a + i.amount, 0));
    const paid = Number(paidNow) || 0;
    if (!editing && (paid < 0 || paid > billTotal)) return setError("Paid now must be between 0 and the bill total.");
    setError("");
    setBusy(true);
    const input: BillInput = { vendorId, vendorName: vendor.name, billNo: no, date, items: parsed.items, total: billTotal, note: note.trim() };
    try {
      if (bill) {
        await BillService.update(bill.id, input);
        return onDone("Purchase updated.");
      }
      const id = await BillService.add(input);
      if (paid > 0) {
        try {
          await PaymentService.add(
            { vendorId, vendorName: vendor.name, billId: id, billNo: no, amount: paid, mode: paidMode, date, note: "Paid with bill" },
            recordExpense
          );
        } catch (err) {
          return onDone(`Purchase saved, but the payment failed: ${messageOf(err)} Add it with the Pay button.`, false);
        }
      }
      onDone("Purchase saved.");
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={editing ? "Edit purchase" : "New purchase"} onClose={onClose} wide>
      <form onSubmit={submit} noValidate className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block">
            <span className={labelCls}>Vendor</span>
            <VendorSelect vendors={vendors} value={vendorId} onChange={setVendorId} disabled={editing} />
          </label>
          <label className="block">
            <span className={labelCls}>Bill number</span>
            <input className={inputCls} value={billNo} onChange={(e) => setBillNo(e.target.value)} placeholder="e.g. INV-2041" />
          </label>
          <label className="block">
            <span className={labelCls}>Date</span>
            <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>

        <div>
          <span className={labelCls}>Products <span className="text-neutral-600">(cost price is what you pay the vendor, selling price is what you sell it for)</span></span>
          <ItemsEditor rows={rows} onChange={setRows} names={names} showSell />
        </div>

        {!editing && (
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
            <p className="mb-3 text-sm text-white">Paid now <span className="text-neutral-500">(leave empty if nothing is paid yet)</span></p>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className={labelCls}>Amount (₹)</span>
                <input type="number" min="0" step="any" inputMode="decimal" className={inputCls} value={paidNow} onChange={(e) => setPaidNow(e.target.value)} placeholder="0" />
              </label>
              <div>
                <span className={labelCls}>Paid through</span>
                <ModePicker mode={paidMode} onChange={setPaidMode} />
              </div>
            </div>
            {Number(paidNow) > 0 && (
              <label className="mt-3 flex items-center gap-2 text-xs text-neutral-400">
                <input type="checkbox" checked={recordExpense} onChange={(e) => setRecordExpense(e.target.checked)} className="h-4 w-4 accent-sky-400" />
                Also record it as an expense in Transactions
              </label>
            )}
            <p className="mt-3 text-xs text-neutral-500">Balance due on this bill: <span className="text-white">{money(r2(total - (Number(paidNow) || 0)))}</span></p>
          </div>
        )}

        <label className="block">
          <span className={labelCls}>Note <span className="text-neutral-600">(optional)</span></span>
          <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Delivered by courier" />
        </label>

        <ErrorBox text={error} />
        <FormButtons busy={busy} onClose={onClose} label={editing ? "Save changes" : "Save purchase"} />
      </form>
    </Modal>
  );
}

/* ---------- payment form ---------- */
type BillStat = { paid: number; returned: number; due: number; status: "paid" | "part" | "unpaid" };

function PaymentForm({
  vendors, bills, billStat, balanceOf, initial, onClose, onDone,
}: {
  vendors: Vendor[]; bills: Bill[]; billStat: (b: Bill) => BillStat; balanceOf: (vendorId: string) => number;
  initial: { vendorId?: string; billId?: string }; onClose: () => void; onDone: (msg: string) => void;
}) {
  const [vendorId, setVendorId] = useState(initial.vendorId ?? "");
  const [billId, setBillId] = useState(initial.billId ?? "");
  const [amount, setAmount] = useState(() => {
    const b = bills.find((x) => x.id === initial.billId);
    return b ? String(Math.max(0, billStat(b).due)) : "";
  });
  const [mode, setMode] = useState<PayMode>("cash");
  const [date, setDate] = useState(toDay(new Date()));
  const [note, setNote] = useState("");
  const [recordExpense, setRecordExpense] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const vendorBills = bills
    .filter((b) => b.vendorId === vendorId && (billStat(b).due > 0 || b.id === billId))
    .sort(byNewest);

  const pickBill = (id: string) => {
    setBillId(id);
    const b = bills.find((x) => x.id === id);
    if (b && !amount) setAmount(String(Math.max(0, billStat(b).due)));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const vendor = vendors.find((v) => v.id === vendorId);
    if (!vendor) return setError("Choose the vendor.");
    const amt = Number(amount);
    if (!(amt > 0)) return setError("Enter an amount greater than 0.");
    if (!date) return setError("Choose the date.");
    setError("");
    setBusy(true);
    const bill = bills.find((b) => b.id === billId);
    try {
      await PaymentService.add(
        { vendorId, vendorName: vendor.name, billId: bill ? bill.id : null, billNo: bill?.billNo ?? "", amount: r2(amt), mode, date, note: note.trim() },
        recordExpense
      );
      onDone("Payment saved.");
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  return (
    <Modal title="Pay vendor" onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <label className="block">
          <span className={labelCls}>Vendor</span>
          <VendorSelect vendors={vendors} value={vendorId} onChange={(id) => { setVendorId(id); setBillId(""); }} />
          {vendorId && <span className="mt-1.5 block text-xs text-neutral-500">Current balance: <span className="text-white">{money(balanceOf(vendorId))}</span></span>}
        </label>

        <label className="block">
          <span className={labelCls}>Against bill <span className="text-neutral-600">(optional)</span></span>
          <select className={inputCls} value={billId} onChange={(e) => pickBill(e.target.value)} disabled={!vendorId}>
            <option value="" className="bg-[#0a0d11]">On account (no particular bill)</option>
            {vendorBills.map((b) => (
              <option key={b.id} value={b.id} className="bg-[#0a0d11]">
                {b.billNo || "No number"} · {shortDate(b.date)} · due {money(billStat(b).due)}
              </option>
            ))}
          </select>
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={labelCls}>Amount (₹)</span>
            <input type="number" min="0" step="any" inputMode="decimal" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
          </label>
          <label className="block">
            <span className={labelCls}>Date</span>
            <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>

        <div>
          <span className={labelCls}>Paid through</span>
          <ModePicker mode={mode} onChange={setMode} />
        </div>

        <label className="block">
          <span className={labelCls}>Note <span className="text-neutral-600">(optional)</span></span>
          <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Part payment" />
        </label>

        <label className="flex items-center gap-2 text-xs text-neutral-400">
          <input type="checkbox" checked={recordExpense} onChange={(e) => setRecordExpense(e.target.checked)} className="h-4 w-4 accent-sky-400" />
          Also record it as an expense in Transactions
        </label>

        <ErrorBox text={error} />
        <FormButtons busy={busy} onClose={onClose} label="Save payment" />
      </form>
    </Modal>
  );
}

/* ---------- return form ---------- */
function ReturnForm({
  vendors, bills, names, initial, onClose, onDone,
}: {
  vendors: Vendor[]; bills: Bill[]; names: string[];
  initial: { vendorId?: string; billId?: string }; onClose: () => void; onDone: (msg: string) => void;
}) {
  const [vendorId, setVendorId] = useState(initial.vendorId ?? "");
  const [billId, setBillId] = useState(initial.billId ?? "");
  const [date, setDate] = useState(toDay(new Date()));
  const [rows, setRows] = useState<Row[]>(() => {
    const b = bills.find((x) => x.id === initial.billId);
    return b ? rowsOf(b.items) : [emptyRow()];
  });
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const vendorBills = bills.filter((b) => b.vendorId === vendorId).sort(byNewest);

  /* picking a bill fills the products from it, if nothing is typed yet */
  const pickBill = (id: string) => {
    setBillId(id);
    const b = bills.find((x) => x.id === id);
    const untouched = rows.every((r) => !r.name.trim() && !r.rate.trim());
    if (b && untouched) setRows(rowsOf(b.items));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const vendor = vendors.find((v) => v.id === vendorId);
    if (!vendor) return setError("Choose the vendor.");
    if (!date) return setError("Choose the date.");
    const parsed = parseRows(rows); // returns don't need a selling price
    if (parsed.error) return setError(parsed.error);
    setError("");
    setBusy(true);
    const bill = bills.find((b) => b.id === billId);
    try {
      await ReturnService.add({
        vendorId,
        vendorName: vendor.name,
        billId: bill ? bill.id : null,
        billNo: bill?.billNo ?? "",
        date,
        items: parsed.items,
        total: r2(parsed.items.reduce((a, i) => a + i.amount, 0)),
        note: note.trim(),
      });
      onDone("Return saved.");
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  return (
    <Modal title="Return products to vendor" onClose={onClose} wide>
      <form onSubmit={submit} noValidate className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block">
            <span className={labelCls}>Vendor</span>
            <VendorSelect vendors={vendors} value={vendorId} onChange={(id) => { setVendorId(id); setBillId(""); }} />
          </label>
          <label className="block">
            <span className={labelCls}>From bill <span className="text-neutral-600">(optional)</span></span>
            <select className={inputCls} value={billId} onChange={(e) => pickBill(e.target.value)} disabled={!vendorId}>
              <option value="" className="bg-[#0a0d11]">No particular bill</option>
              {vendorBills.map((b) => (
                <option key={b.id} value={b.id} className="bg-[#0a0d11]">{b.billNo || "No number"} · {shortDate(b.date)}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={labelCls}>Date</span>
            <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>

        <div>
          <span className={labelCls}>Products returned <span className="text-neutral-600">(set the quantity you are sending back)</span></span>
          <ItemsEditor rows={rows} onChange={setRows} names={names} />
        </div>

        <label className="block">
          <span className={labelCls}>Reason / note <span className="text-neutral-600">(optional)</span></span>
          <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Faulty displays" />
        </label>

        <p className="text-xs text-neutral-500">The return amount is deducted from what you owe this vendor.</p>
        <ErrorBox text={error} />
        <FormButtons busy={busy} onClose={onClose} label="Save return" />
      </form>
    </Modal>
  );
}

/* ---------- vendor ledger ---------- */
type VStat = { opening: number; billed: number; paid: number; returned: number; balance: number };

function Ledger({
  vendor, stat, bills, payments, returns, onClose,
}: { vendor: Vendor; stat: VStat; bills: Bill[]; payments: VendorPayment[]; returns: PurchaseReturn[]; onClose: () => void }) {
  const entries = useMemo(() => {
    type E = { date: string; createdAt: number; label: string; plus: number; minus: number };
    const list: E[] = [];
    for (const b of bills) if (b.vendorId === vendor.id) list.push({ date: b.date, createdAt: b.createdAt, label: `Bill ${b.billNo || "(no number)"} · ${b.items.length} item${b.items.length === 1 ? "" : "s"}`, plus: b.total, minus: 0 });
    for (const p of payments) if (p.vendorId === vendor.id) list.push({ date: p.date, createdAt: p.createdAt, label: `Payment · ${MODE_LABEL[p.mode]}${p.billNo ? ` · bill ${p.billNo}` : ""}`, plus: 0, minus: p.amount });
    for (const r of returns) if (r.vendorId === vendor.id) list.push({ date: r.date, createdAt: r.createdAt, label: `Return${r.billNo ? ` · bill ${r.billNo}` : ""}`, plus: 0, minus: r.total });
    list.sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1));
    let run = vendor.openingBalance;
    return list.map((e) => ({ ...e, balance: (run = r2(run + e.plus - e.minus)) }));
  }, [vendor, bills, payments, returns]);

  return (
    <Modal title={`${vendor.name} · statement`} onClose={onClose} wide>
      <div className="grid gap-2 sm:grid-cols-4">
        <Card label="Opening" value={money(stat.opening)} />
        <Card label="Billed" value={money(stat.billed)} />
        <Card label="Paid + returned" value={money(r2(stat.paid + stat.returned))} />
        <Card label={stat.balance < 0 ? "Advance with vendor" : "You owe"} value={money(Math.abs(stat.balance))} tone={stat.balance > 0 ? "text-amber-300" : "text-emerald-300"} />
      </div>
      <div className="mt-4 overflow-x-auto rounded-2xl border border-white/10">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead className="border-b border-white/10 text-xs text-neutral-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">Date</th>
              <th className="px-4 py-2.5 font-medium">Details</th>
              <th className="px-4 py-2.5 text-right font-medium">Billed</th>
              <th className="px-4 py-2.5 text-right font-medium">Paid / returned</th>
              <th className="px-4 py-2.5 text-right font-medium">Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            <tr>
              <td className="px-4 py-2.5 text-neutral-500">-</td>
              <td className="px-4 py-2.5 text-neutral-300">Opening balance</td>
              <td className="px-4 py-2.5" /><td className="px-4 py-2.5" />
              <td className="px-4 py-2.5 text-right text-white">{money(stat.opening)}</td>
            </tr>
            {entries.map((e, i) => (
              <tr key={i}>
                <td className="px-4 py-2.5 text-neutral-300">{shortDate(e.date)}</td>
                <td className="px-4 py-2.5 text-neutral-300">{e.label}</td>
                <td className="px-4 py-2.5 text-right text-amber-300">{e.plus ? money(e.plus) : ""}</td>
                <td className="px-4 py-2.5 text-right text-emerald-300">{e.minus ? money(e.minus) : ""}</td>
                <td className="px-4 py-2.5 text-right text-white">{money(e.balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-5 flex justify-end">
        <button onClick={onClose} className="rounded-xl border border-white/20 px-5 py-2.5 text-sm text-white transition hover:bg-white/10">Close</button>
      </div>
    </Modal>
  );
}

/* ---------- page ---------- */
type Tab = "bills" | "vendors" | "payments" | "returns";
type ModalState =
  | { kind: "vendor"; vendor: Vendor | null }
  | { kind: "bill"; bill: Bill | null }
  | { kind: "payment"; vendorId?: string; billId?: string }
  | { kind: "return"; vendorId?: string; billId?: string }
  | { kind: "ledger"; vendorId: string };

const STATUS = {
  paid: { label: "Paid", cls: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200" },
  part: { label: "Part paid", cls: "border-amber-400/30 bg-amber-400/10 text-amber-200" },
  unpaid: { label: "Unpaid", cls: "border-red-400/30 bg-red-400/10 text-red-200" },
} as const;

const ZERO: VStat = { opening: 0, billed: 0, paid: 0, returned: 0, balance: 0 };

export default function Purchases() {
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [payments, setPayments] = useState<VendorPayment[]>([]);
  const [returns, setReturns] = useState<PurchaseReturn[]>([]);
  const [ready, setReady] = useState({ vendors: false, bills: false, payments: false, returns: false });
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState<Tab>("bills");
  const [search, setSearch] = useState("");
  const [vendorFilter, setVendorFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | BillStat["status"]>("all");
  const [modal, setModal] = useState<ModalState | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const mark = (k: keyof typeof ready) => setReady((s) => (s[k] ? s : { ...s, [k]: true }));
  const onErr = (e: Error) => setLoadError(e.message);

  useEffect(() => VendorService.subscribe((l) => { setVendors(l); mark("vendors"); }, onErr), []);
  useEffect(() => BillService.subscribe((l) => { setBills(l); mark("bills"); }, onErr), []);
  useEffect(() => PaymentService.subscribe((l) => { setPayments(l); mark("payments"); }, onErr), []);
  useEffect(() => ReturnService.subscribe((l) => { setReturns(l); mark("returns"); }, onErr), []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const loading = !loadError && Object.values(ready).some((v) => !v);

  /* ----- numbers ----- */
  const sortedVendors = useMemo(() => [...vendors].sort((a, b) => a.name.localeCompare(b.name)), [vendors]);
  const vendorName = (id: string, fallback: string) => vendors.find((v) => v.id === id)?.name ?? fallback;

  const vendorStats = useMemo(() => {
    const m = new Map<string, VStat>();
    for (const v of vendors) m.set(v.id, { opening: v.openingBalance, billed: 0, paid: 0, returned: 0, balance: 0 });
    for (const b of bills) { const s = m.get(b.vendorId); if (s) s.billed += b.total; }
    for (const p of payments) { const s = m.get(p.vendorId); if (s) s.paid += p.amount; }
    for (const r of returns) { const s = m.get(r.vendorId); if (s) s.returned += r.total; }
    for (const s of m.values()) s.balance = r2(s.opening + s.billed - s.paid - s.returned);
    return m;
  }, [vendors, bills, payments, returns]);
  const statOf = (id: string) => vendorStats.get(id) ?? ZERO;

  const billStat = useMemo(() => {
    const paid = new Map<string, number>();
    const ret = new Map<string, number>();
    for (const p of payments) if (p.billId) paid.set(p.billId, (paid.get(p.billId) ?? 0) + p.amount);
    for (const r of returns) if (r.billId) ret.set(r.billId, (ret.get(r.billId) ?? 0) + r.total);
    return (b: Bill): BillStat => {
      const pd = paid.get(b.id) ?? 0;
      const rt = ret.get(b.id) ?? 0;
      const due = r2(b.total - pd - rt);
      return { paid: pd, returned: rt, due, status: due <= 0 ? "paid" : pd + rt > 0 ? "part" : "unpaid" };
    };
  }, [payments, returns]);

  const month = toDay(new Date()).slice(0, 7);
  const payable = r2([...vendorStats.values()].reduce((a, s) => a + Math.max(0, s.balance), 0));
  const advance = r2([...vendorStats.values()].reduce((a, s) => a + Math.max(0, -s.balance), 0));
  const withDues = [...vendorStats.values()].filter((s) => s.balance > 0).length;
  const monthBills = bills.filter((b) => b.date.startsWith(month));
  const monthPaid = payments.filter((p) => p.date.startsWith(month)).reduce((a, p) => a + p.amount, 0);
  const monthReturns = returns.filter((r) => r.date.startsWith(month)).reduce((a, r) => a + r.total, 0);

  const productNames = useMemo(() => {
    const set = new Set<string>();
    for (const b of bills) for (const i of b.items) set.add(i.name);
    for (const r of returns) for (const i of r.items) set.add(i.name);
    return [...set].sort();
  }, [bills, returns]);

  /* ----- filtered lists ----- */
  const q = search.trim().toLowerCase();
  const hitVendor = (id: string, fallback: string, extra = "") =>
    !q || vendorName(id, fallback).toLowerCase().includes(q) || extra.toLowerCase().includes(q);

  const billRows = useMemo(
    () =>
      bills
        .filter((b) => (vendorFilter === "all" || b.vendorId === vendorFilter)
          && (statusFilter === "all" || billStat(b).status === statusFilter)
          && hitVendor(b.vendorId, b.vendorName, b.billNo))
        .sort(byNewest),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bills, vendors, q, vendorFilter, statusFilter, billStat]
  );
  const vendorRows = useMemo(
    () => sortedVendors.filter((v) => !q || `${v.name} ${v.phone} ${v.place}`.toLowerCase().includes(q)),
    [sortedVendors, q]
  );
  const payRows = useMemo(
    () => payments.filter((p) => (vendorFilter === "all" || p.vendorId === vendorFilter) && hitVendor(p.vendorId, p.vendorName, `${p.billNo} ${p.note}`)).sort(byNewest),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [payments, vendors, q, vendorFilter]
  );
  const retRows = useMemo(
    () => returns.filter((r) => (vendorFilter === "all" || r.vendorId === vendorFilter) && hitVendor(r.vendorId, r.vendorName, `${r.billNo} ${r.note}`)).sort(byNewest),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [returns, vendors, q, vendorFilter]
  );

  const billPg = usePaging(billRows, `${q}|${vendorFilter}|${statusFilter}`);
  const vendorPg = usePaging(vendorRows, q);
  const payPg = usePaging(payRows, `${q}|${vendorFilter}`);
  const retPg = usePaging(retRows, `${q}|${vendorFilter}`);

  /* ----- actions ----- */
  const attempt = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); setToast({ ok: true, text: ok }); } catch (e) { setToast({ ok: false, text: messageOf(e) }); }
  };

  const open = (m: ModalState) => {
    if (vendors.length === 0 && m.kind !== "vendor") {
      setTab("vendors");
      return setToast({ ok: false, text: "Add a vendor first." });
    }
    setModal(m);
  };

  const done = (text: string, ok = true) => { setModal(null); setToast({ ok, text }); };

  const removeVendor = (v: Vendor) => {
    const used = bills.some((b) => b.vendorId === v.id) || payments.some((p) => p.vendorId === v.id) || returns.some((r) => r.vendorId === v.id);
    if (used) return setToast({ ok: false, text: `${v.name} has bills, payments or returns, so it can't be deleted.` });
    if (window.confirm(`Delete vendor ${v.name}?`)) void attempt(() => VendorService.remove(v.id), "Vendor deleted.");
  };
  const removeBill = (b: Bill) => {
    if (payments.some((p) => p.billId === b.id) || returns.some((r) => r.billId === b.id))
      return setToast({ ok: false, text: "This purchase has payments or returns. Delete those first." });
    if (window.confirm(`Delete purchase ${b.billNo || ""} of ${money(b.total)}?`)) void attempt(() => BillService.remove(b.id), "Purchase deleted.");
  };
  const removePayment = (p: VendorPayment) => {
    const extra = p.txId ? " Its expense entry in Transactions will be deleted too." : "";
    if (window.confirm(`Delete this payment of ${money(p.amount)}?${extra}`)) void attempt(() => PaymentService.remove(p), "Payment deleted.");
  };
  const removeReturn = (r: PurchaseReturn) => {
    if (window.confirm(`Delete this return of ${money(r.total)}?`)) void attempt(() => ReturnService.remove(r.id), "Return deleted.");
  };

  const chip = (active: boolean) =>
    `rounded-full border px-3.5 py-1.5 text-xs transition ${active ? "border-white/40 bg-white/10 text-white" : "border-white/10 text-neutral-400 hover:border-white/25"}`;

  const primary: Record<Tab, { label: string; run: () => void }> = {
    bills: { label: "+ Purchase", run: () => open({ kind: "bill", bill: null }) },
    vendors: { label: "+ Add vendor", run: () => open({ kind: "vendor", vendor: null }) },
    payments: { label: "+ New payment", run: () => open({ kind: "payment" }) },
    returns: { label: "+ New return", run: () => open({ kind: "return" }) },
  };

  const showVendorFilter = tab !== "vendors";
  const ledgerVendor = modal?.kind === "ledger" ? vendors.find((v) => v.id === modal.vendorId) : undefined;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">Purchases</h1>
          <p className="mt-1.5 text-sm text-neutral-500">Vendor purchases, payments, returns and what you owe each vendor.</p>
        </div>
        <button onClick={primary[tab].run} className="rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-neutral-950 shadow-[0_10px_30px_-10px_rgba(255,255,255,0.35)] transition hover:bg-neutral-200">
          {primary[tab].label}
        </button>
      </div>

      {toast && (
        <div role="status" className={`mt-5 rounded-xl border px-4 py-2.5 text-sm ${toast.ok ? "border-emerald-500/20 bg-emerald-950/50 text-emerald-300" : "border-red-500/20 bg-red-950/50 text-red-300"}`}>
          {toast.text}
        </div>
      )}

      {/* summary */}
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card label="Total payable to vendors" value={money(payable)} tone={payable > 0 ? "text-amber-300" : "text-white"} hint={`${withDues} vendor${withDues === 1 ? "" : "s"} with dues${advance > 0 ? ` · advance ${money(advance)}` : ""}`} />
        <Card label="Purchases this month" value={money(r2(monthBills.reduce((a, b) => a + b.total, 0)))} hint={`${monthBills.length} purchase${monthBills.length === 1 ? "" : "s"}`} />
        <Card label="Paid this month" value={money(r2(monthPaid))} tone="text-emerald-300" />
        <Card label="Returns this month" value={money(r2(monthReturns))} />
      </div>

      {/* tabs + filters */}
      <div className="mt-6 flex flex-wrap items-center gap-2" role="tablist" aria-label="Purchases sections">
        {([["bills", `Purchases ${bills.length}`], ["vendors", `Vendors ${vendors.length}`], ["payments", `Payments ${payments.length}`], ["returns", `Returns ${returns.length}`]] as [Tab, string][]).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={chip(tab === k)} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={tab === "vendors" ? "Search vendor, phone or place" : "Search vendor or bill number"}
          aria-label="Search"
          className={`${inputCls} max-w-xs`}
        />
        {showVendorFilter && (
          <select value={vendorFilter} onChange={(e) => setVendorFilter(e.target.value)} aria-label="Filter by vendor" className={`${inputCls} w-auto max-w-[220px]`}>
            <option value="all" className="bg-[#0a0d11]">All vendors</option>
            {sortedVendors.map((v) => <option key={v.id} value={v.id} className="bg-[#0a0d11]">{v.name}</option>)}
          </select>
        )}
        {tab === "bills" && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
            {(["all", "unpaid", "part", "paid"] as const).map((s) => (
              <button key={s} className={chip(statusFilter === s)} aria-pressed={statusFilter === s} onClick={() => setStatusFilter(s)}>
                {s === "all" ? "All" : STATUS[s].label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* PURCHASES */}
      {tab === "bills" && (
        <Panel loadError={loadError} loading={loading} empty={billRows.length === 0 ? (bills.length === 0 ? "No purchases yet. Add the first purchase." : "No purchases match your search or filter.") : null}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-sm">
              <thead className="border-b border-white/10 text-xs text-neutral-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium">Bill</th>
                  <th className="px-5 py-3 font-medium">Vendor</th>
                  <th className="px-5 py-3 font-medium">Products</th>
                  <th className="px-5 py-3 text-right font-medium">Total</th>
                  <th className="px-5 py-3 text-right font-medium">Paid / returned</th>
                  <th className="px-5 py-3 text-right font-medium">Due</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {billPg.paged.map((b) => {
                  const st = billStat(b);
                  const badge = STATUS[st.status];
                  const tip = b.items.map((i) => `${i.name} × ${i.qty}: cost ${money(i.rate)}${i.sellingPrice != null ? `, sell ${money(i.sellingPrice)}` : ""}`).join("\n");
                  return (
                    <tr key={b.id}>
                      <td className="px-5 py-3 align-top text-neutral-300">{shortDate(b.date)}</td>
                      <td className="px-5 py-3 align-top text-white">{b.billNo || "-"}</td>
                      <td className="px-5 py-3 align-top text-white">{vendorName(b.vendorId, b.vendorName)}</td>
                      <td className="max-w-[220px] px-5 py-3 align-top">
                        <p className="truncate text-neutral-300" title={tip}>{b.items.map((i) => i.name).join(", ")}</p>
                        <p className="text-xs text-neutral-500">{b.items.length} item{b.items.length === 1 ? "" : "s"}</p>
                      </td>
                      <td className="px-5 py-3 text-right align-top text-white">{money(b.total)}</td>
                      <td className="px-5 py-3 text-right align-top text-xs text-neutral-400">
                        <p className="text-sm text-emerald-300">{money(st.paid)}</p>
                        {st.returned > 0 && <p>Returned {money(st.returned)}</p>}
                      </td>
                      <td className={`px-5 py-3 text-right align-top font-medium ${st.due > 0 ? "text-amber-300" : "text-neutral-400"}`}>{money(Math.max(0, st.due))}</td>
                      <td className="px-5 py-3 align-top"><span className={`rounded-full border px-2.5 py-0.5 text-xs ${badge.cls}`}>{badge.label}</span></td>
                      <td className="px-5 py-3 align-top">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {st.due > 0 && <button className={btnGhost} onClick={() => open({ kind: "payment", vendorId: b.vendorId, billId: b.id })}>Pay</button>}
                          <button className={btnGhost} onClick={() => open({ kind: "return", vendorId: b.vendorId, billId: b.id })}>Return</button>
                          <button className={btnGhost} onClick={() => open({ kind: "bill", bill: b })}>Edit</button>
                          <button className={btnDanger} onClick={() => removeBill(b)}>Delete</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager {...billPg.pager} />
        </Panel>
      )}

      {/* VENDORS */}
      {tab === "vendors" && (
        <Panel loadError={loadError} loading={loading} empty={vendorRows.length === 0 ? (vendors.length === 0 ? "No vendors yet. Add your first vendor." : "No vendors match your search.") : null}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left text-sm">
              <thead className="border-b border-white/10 text-xs text-neutral-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Vendor</th>
                  <th className="px-5 py-3 font-medium">Phone</th>
                  <th className="px-5 py-3 text-right font-medium">Billed</th>
                  <th className="px-5 py-3 text-right font-medium">Paid</th>
                  <th className="px-5 py-3 text-right font-medium">Returned</th>
                  <th className="px-5 py-3 text-right font-medium">Balance</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {vendorPg.paged.map((v) => {
                  const s = statOf(v.id);
                  return (
                    <tr key={v.id}>
                      <td className="px-5 py-3 align-top">
                        <p className="text-white">{v.name}</p>
                        <p className="text-xs text-neutral-500">{v.place || "-"}</p>
                      </td>
                      <td className="px-5 py-3 align-top text-neutral-300">{v.phone || "-"}</td>
                      <td className="px-5 py-3 text-right align-top text-neutral-300">{money(r2(s.billed))}</td>
                      <td className="px-5 py-3 text-right align-top text-emerald-300">{money(r2(s.paid))}</td>
                      <td className="px-5 py-3 text-right align-top text-neutral-300">{money(r2(s.returned))}</td>
                      <td className="px-5 py-3 text-right align-top">
                        <p className={`font-medium ${s.balance > 0 ? "text-amber-300" : s.balance < 0 ? "text-emerald-300" : "text-neutral-400"}`}>{money(Math.abs(s.balance))}</p>
                        <p className="text-xs text-neutral-500">{s.balance > 0 ? "You owe" : s.balance < 0 ? "Advance" : "Settled"}</p>
                      </td>
                      <td className="px-5 py-3 align-top">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button className={btnGhost} onClick={() => setModal({ kind: "ledger", vendorId: v.id })}>Statement</button>
                          <button className={btnGhost} onClick={() => open({ kind: "payment", vendorId: v.id })}>Pay</button>
                          <button className={btnGhost} onClick={() => open({ kind: "vendor", vendor: v })}>Edit</button>
                          <button className={btnDanger} onClick={() => removeVendor(v)}>Delete</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager {...vendorPg.pager} />
        </Panel>
      )}

      {/* PAYMENTS */}
      {tab === "payments" && (
        <Panel loadError={loadError} loading={loading} empty={payRows.length === 0 ? (payments.length === 0 ? "No payments yet." : "No payments match your search or filter.") : null}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-white/10 text-xs text-neutral-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium">Vendor</th>
                  <th className="px-5 py-3 font-medium">Bill</th>
                  <th className="px-5 py-3 font-medium">Mode</th>
                  <th className="px-5 py-3 font-medium">Note</th>
                  <th className="px-5 py-3 text-right font-medium">Amount</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {payPg.paged.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3 align-top text-neutral-300">{shortDate(p.date)}</td>
                    <td className="px-5 py-3 align-top text-white">{vendorName(p.vendorId, p.vendorName)}</td>
                    <td className="px-5 py-3 align-top text-neutral-300">{p.billId ? p.billNo || "(no number)" : "On account"}</td>
                    <td className="px-5 py-3 align-top text-neutral-300">{MODE_LABEL[p.mode]}</td>
                    <td className="max-w-[220px] truncate px-5 py-3 align-top text-neutral-400" title={p.note}>{p.note || "-"}</td>
                    <td className="px-5 py-3 text-right align-top font-medium text-emerald-300">{money(p.amount)}</td>
                    <td className="px-5 py-3 align-top">
                      <div className="flex justify-end"><button className={btnDanger} onClick={() => removePayment(p)}>Delete</button></div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager {...payPg.pager} />
        </Panel>
      )}

      {/* RETURNS */}
      {tab === "returns" && (
        <Panel loadError={loadError} loading={loading} empty={retRows.length === 0 ? (returns.length === 0 ? "No returns yet." : "No returns match your search or filter.") : null}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-white/10 text-xs text-neutral-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium">Vendor</th>
                  <th className="px-5 py-3 font-medium">Bill</th>
                  <th className="px-5 py-3 font-medium">Products returned</th>
                  <th className="px-5 py-3 font-medium">Reason</th>
                  <th className="px-5 py-3 text-right font-medium">Amount</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {retPg.paged.map((r) => (
                  <tr key={r.id}>
                    <td className="px-5 py-3 align-top text-neutral-300">{shortDate(r.date)}</td>
                    <td className="px-5 py-3 align-top text-white">{vendorName(r.vendorId, r.vendorName)}</td>
                    <td className="px-5 py-3 align-top text-neutral-300">{r.billId ? r.billNo || "(no number)" : "-"}</td>
                    <td className="max-w-[240px] px-5 py-3 align-top">
                      <p className="truncate text-neutral-300" title={r.items.map((i) => `${i.name} × ${i.qty}`).join(", ")}>{r.items.map((i) => `${i.name} × ${i.qty}`).join(", ")}</p>
                    </td>
                    <td className="max-w-[180px] truncate px-5 py-3 align-top text-neutral-400" title={r.note}>{r.note || "-"}</td>
                    <td className="px-5 py-3 text-right align-top font-medium text-white">{money(r.total)}</td>
                    <td className="px-5 py-3 align-top">
                      <div className="flex justify-end"><button className={btnDanger} onClick={() => removeReturn(r)}>Delete</button></div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager {...retPg.pager} />
        </Panel>
      )}

      {/* modals */}
      {modal?.kind === "vendor" && <VendorForm vendor={modal.vendor} onClose={() => setModal(null)} onDone={done} />}
      {modal?.kind === "bill" && <BillForm bill={modal.bill} vendors={sortedVendors} bills={bills} names={productNames} onClose={() => setModal(null)} onDone={done} />}
      {modal?.kind === "payment" && (
        <PaymentForm vendors={sortedVendors} bills={bills} billStat={billStat} balanceOf={(id) => statOf(id).balance} initial={{ vendorId: modal.vendorId, billId: modal.billId }} onClose={() => setModal(null)} onDone={done} />
      )}
      {modal?.kind === "return" && (
        <ReturnForm vendors={sortedVendors} bills={bills} names={productNames} initial={{ vendorId: modal.vendorId, billId: modal.billId }} onClose={() => setModal(null)} onDone={done} />
      )}
      {ledgerVendor && <Ledger vendor={ledgerVendor} stat={statOf(ledgerVendor.id)} bills={bills} payments={payments} returns={returns} onClose={() => setModal(null)} />}
    </div>
  );
}