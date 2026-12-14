import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { BillService, ReturnService, type Bill, type PurchaseReturn } from "../../service/purchaseService";
import { SalesService, buildCatalog, productKey, type Product, type Sale } from "../../service/salesService";
import {
  ADD_REASONS,
  AdjustmentService,
  REASON_LABEL,
  REMOVE_REASONS,
  type AdjustReason,
  type StockAdjustment,
} from "../../service/stockService";

/* ---------- helpers ---------- */
const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");
const qtyText = (n: number) => String(Math.round(n * 100) / 100);
const money = (n: number) => `${n < 0 ? "-" : ""}₹${Math.abs(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const pad = (n: number) => String(n).padStart(2, "0");
const toDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const shortDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

const PAGE_SIZES = [10, 25, 50];

const inputCls =
  "w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none transition focus:border-sky-300/60 focus:bg-white/[0.07] disabled:cursor-not-allowed disabled:opacity-50";
const btnGhost =
  "rounded-lg border border-white/10 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-white/25 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300 disabled:cursor-not-allowed disabled:opacity-40";
const labelCls = "mb-1.5 block text-[13px] text-neutral-400";

/* low-stock level is remembered on this device */
const LOW_KEY = "shop.stock.lowAt";
const readLow = () => {
  try {
    const raw = localStorage.getItem(LOW_KEY);
    const n = Number(raw);
    return raw !== null && Number.isFinite(n) && n >= 0 ? n : 3;
  } catch {
    return 3;
  }
};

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
      <div role="dialog" aria-modal="true" aria-label={title} className={`relative max-h-[92vh] w-full overflow-y-auto rounded-3xl border border-white/10 bg-[#0a0d11] p-6 shadow-[0_30px_100px_-20px_rgba(0,0,0,0.9)] ${wide ? "max-w-2xl" : "max-w-lg"}`}>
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

/* ---------- stock status ---------- */
type Status = "ok" | "low" | "out" | "negative";
const statusOf = (p: Product, low: number): Status => (p.stock < 0 ? "negative" : p.stock === 0 ? "out" : p.stock <= low ? "low" : "ok");
const STATUS = {
  ok: { label: "In stock", cls: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200" },
  low: { label: "Low", cls: "border-amber-400/30 bg-amber-400/10 text-amber-200" },
  out: { label: "Out of stock", cls: "border-red-400/30 bg-red-400/10 text-red-200" },
  negative: { label: "Check entries", cls: "border-red-400/30 bg-red-400/10 text-red-200" },
} as const;

/* ---------- adjust stock form ---------- */
function AdjustForm({ products, initial, onClose, onDone }: { products: Product[]; initial?: Product; onClose: () => void; onDone: (msg: string) => void }) {
  const [mode, setMode] = useState<"add" | "remove">("add");
  const [pick, setPick] = useState(initial?.key ?? (products.length ? "" : "__new"));
  const [newName, setNewName] = useState("");
  const [reason, setReason] = useState<AdjustReason>("opening");
  const [qty, setQty] = useState("");
  const [cost, setCost] = useState("");
  const [price, setPrice] = useState("");
  const [date, setDate] = useState(toDay(new Date()));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const firstRef = useRef<HTMLSelectElement>(null);
  useEffect(() => { firstRef.current?.focus(); }, []);

  const isNew = pick === "__new";
  const product = products.find((p) => p.key === pick);
  const reasons = mode === "add" ? ADD_REASONS : REMOVE_REASONS;
  const showPrices = mode === "add" && (isNew || reason === "opening");

  const changeMode = (m: "add" | "remove") => {
    setMode(m);
    setReason(m === "add" ? "opening" : "damaged");
  };
  const changePick = (v: string) => {
    setPick(v);
    if (v === "__new") changeMode("add");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const name = isNew ? newName.trim() : product?.name ?? "";
    if (!name) return setError(isNew ? "Enter the product name." : "Choose the product.");
    if (isNew && products.some((p) => p.key === productKey(name))) return setError("That product already exists. Choose it from the list.");
    const q = Number(qty);
    if (!(q > 0)) return setError("Enter a quantity greater than 0.");
    if (mode === "remove" && product && q > product.stock) return setError(`Only ${qtyText(product.stock)} in stock, so you can't remove ${qtyText(q)}.`);
    const c = showPrices ? Number(cost) || 0 : 0;
    const pr = showPrices ? Number(price) || 0 : 0;
    if (c < 0 || pr < 0) return setError("Prices can't be negative.");
    if (!date) return setError("Choose the date.");
    setError("");
    setBusy(true);
    try {
      await AdjustmentService.add({ name, qty: mode === "add" ? q : -q, reason, cost: c, price: pr, date, note: note.trim() });
      onDone(`${mode === "add" ? "Added" : "Removed"} ${qtyText(q)} × ${name} ${mode === "add" ? "to" : "from"} stock.`);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  const tab = (active: boolean) =>
    `flex-1 rounded-xl border px-4 py-2.5 text-sm transition disabled:cursor-not-allowed disabled:opacity-40 ${active ? "border-white/40 bg-white/10 text-white" : "border-white/10 text-neutral-400 hover:border-white/25"}`;

  return (
    <Modal title="Adjust stock" onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="flex gap-2" role="radiogroup" aria-label="Add or remove">
          <button type="button" role="radio" aria-checked={mode === "add"} className={tab(mode === "add")} onClick={() => changeMode("add")}>Add stock</button>
          <button type="button" role="radio" aria-checked={mode === "remove"} className={tab(mode === "remove")} disabled={isNew} onClick={() => changeMode("remove")}>Remove stock</button>
        </div>

        <label className="block">
          <span className={labelCls}>Product</span>
          <select ref={firstRef} className={inputCls} value={pick} onChange={(e) => changePick(e.target.value)}>
            <option value="" className="bg-[#0a0d11]">Select product</option>
            {products.map((p) => <option key={p.key} value={p.key} className="bg-[#0a0d11]">{p.name} ({qtyText(p.stock)} in stock)</option>)}
            <option value="__new" className="bg-[#0a0d11]">+ New product (not purchased yet)</option>
          </select>
          {product && <span className="mt-1.5 block text-xs text-neutral-500">Current stock: <span className="text-white">{qtyText(product.stock)}</span></span>}
        </label>

        {isNew && (
          <label className="block">
            <span className={labelCls}>New product name</span>
            <input className={inputCls} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Type-C cable" />
          </label>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={labelCls}>Reason</span>
            <select className={inputCls} value={reason} onChange={(e) => setReason(e.target.value as AdjustReason)}>
              {reasons.map((r) => <option key={r} value={r} className="bg-[#0a0d11]">{REASON_LABEL[r]}</option>)}
            </select>
          </label>
          <label className="block">
            <span className={labelCls}>Quantity</span>
            <input type="number" min="0" step="any" inputMode="decimal" className={inputCls} value={qty} onChange={(e) => setQty(e.target.value)} placeholder="0" />
          </label>
        </div>

        {showPrices && (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={labelCls}>Cost price (₹) <span className="text-neutral-600">(optional)</span></span>
              <input type="number" min="0" step="any" inputMode="decimal" className={inputCls} value={cost} onChange={(e) => setCost(e.target.value)} placeholder={product ? String(product.cost || 0) : "0"} />
            </label>
            <label className="block">
              <span className={labelCls}>Selling price (₹) <span className="text-neutral-600">(optional)</span></span>
              <input type="number" min="0" step="any" inputMode="decimal" className={inputCls} value={price} onChange={(e) => setPrice(e.target.value)} placeholder={product ? String(product.price || 0) : "0"} />
            </label>
            <p className="text-xs text-neutral-500 sm:col-span-2">Prices are used only when this product has no purchase yet. Products from purchases keep their purchase prices.</p>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={labelCls}>Date</span>
            <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="block">
            <span className={labelCls}>Note <span className="text-neutral-600">(optional)</span></span>
            <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Dropped, screen cracked" />
          </label>
        </div>

        {error && <div role="alert" className="rounded-xl border border-red-500/20 bg-red-950/50 px-3.5 py-2.5 text-sm text-red-300">{error}</div>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm text-neutral-400 hover:text-white">Cancel</button>
          <button type="submit" disabled={busy} className="rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-neutral-950 transition hover:bg-neutral-200 disabled:cursor-wait disabled:opacity-70">
            {busy ? "Saving…" : "Save adjustment"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------- history of one product ---------- */
type Entry = { date: string; at: number; label: string; qty: number; adjId?: string };

function historyOf(key: string, bills: Bill[], returns: PurchaseReturn[], sales: Sale[], adjustments: StockAdjustment[]): Entry[] {
  const list: Entry[] = [];
  for (const b of bills)
    for (const i of b.items)
      if (productKey(i.name) === key) list.push({ date: b.date, at: b.createdAt, label: `Purchase from ${b.vendorName}${b.billNo ? `, bill ${b.billNo}` : ""}`, qty: i.qty });
  for (const r of returns)
    for (const i of r.items)
      if (productKey(i.name) === key) list.push({ date: r.date, at: r.createdAt, label: `Returned to ${r.vendorName}${r.billNo ? `, bill ${r.billNo}` : ""}`, qty: -i.qty });
  for (const s of sales)
    for (const i of [...s.items, ...s.parts])
      if (productKey(i.name) === key)
        list.push({
          date: toDay(new Date(s.createdAt)),
          at: s.createdAt,
          label: `${s.kind === "product" ? "Sold" : "Used in service"}, bill #${s.billNo}${s.customerName ? `, ${s.customerName}` : ""}`,
          qty: -i.qty,
        });
  for (const a of adjustments)
    if (productKey(a.name) === key) list.push({ date: a.date, at: a.createdAt, label: `${REASON_LABEL[a.reason]}${a.note ? `, ${a.note}` : ""}`, qty: a.qty, adjId: a.id });
  return list.sort((x, y) => (x.date === y.date ? x.at - y.at : x.date < y.date ? -1 : 1));
}

function History({
  product, bills, returns, sales, adjustments, onClose, onRemoveAdjustment,
}: {
  product: Product; bills: Bill[]; returns: PurchaseReturn[]; sales: Sale[]; adjustments: StockAdjustment[];
  onClose: () => void; onRemoveAdjustment: (id: string) => void;
}) {
  const rows = useMemo(() => {
    let run = 0;
    return historyOf(product.key, bills, returns, sales, adjustments).map((e) => ({ ...e, balance: (run = Math.round((run + e.qty) * 100) / 100) }));
  }, [product.key, bills, returns, sales, adjustments]);

  return (
    <Modal title={`${product.name} · stock history`} onClose={onClose} wide>
      <div className="grid gap-2 sm:grid-cols-3">
        <Card label="In stock now" value={qtyText(product.stock)} tone={product.stock <= 0 ? "text-red-300" : "text-white"} />
        <Card label="Cost price" value={money(product.cost)} />
        <Card label="Selling price" value={product.price > 0 ? money(product.price) : "-"} />
      </div>
      <div className="mt-4 overflow-x-auto rounded-2xl border border-white/10">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead className="border-b border-white/10 text-xs text-neutral-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">Date</th>
              <th className="px-4 py-2.5 font-medium">Details</th>
              <th className="px-4 py-2.5 text-right font-medium">Change</th>
              <th className="px-4 py-2.5 text-right font-medium">Stock</th>
              <th className="w-16" />
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {rows.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-neutral-500">No movements yet.</td></tr>}
            {rows.map((e, i) => (
              <tr key={i}>
                <td className="px-4 py-2.5 text-neutral-300">{shortDate(e.date)}</td>
                <td className="px-4 py-2.5 text-neutral-300">{e.label}</td>
                <td className={`px-4 py-2.5 text-right ${e.qty > 0 ? "text-emerald-300" : "text-red-300"}`}>{e.qty > 0 ? "+" : ""}{qtyText(e.qty)}</td>
                <td className="px-4 py-2.5 text-right text-white">{qtyText(e.balance)}</td>
                <td className="pr-3 text-right">
                  {e.adjId && <button className="text-xs text-neutral-500 hover:text-red-300" onClick={() => onRemoveAdjustment(e.adjId!)}>Undo</button>}
                </td>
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
type Filter = "all" | "ok" | "low" | "out";

export default function Stock() {
  const [bills, setBills] = useState<Bill[]>([]);
  const [returns, setReturns] = useState<PurchaseReturn[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [adjustments, setAdjustments] = useState<StockAdjustment[]>([]);
  const [ready, setReady] = useState({ bills: false, returns: false, sales: false, adjustments: false });
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [low, setLow] = useState(readLow);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [adjust, setAdjust] = useState<{ product?: Product } | null>(null);
  const [historyKey, setHistoryKey] = useState<string | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const mark = (k: keyof typeof ready) => setReady((s) => (s[k] ? s : { ...s, [k]: true }));
  const onErr = (e: Error) => setLoadError(e.message);

  useEffect(() => BillService.subscribe((l) => { setBills(l); mark("bills"); }, onErr), []);
  useEffect(() => ReturnService.subscribe((l) => { setReturns(l); mark("returns"); }, onErr), []);
  useEffect(() => SalesService.subscribe((l) => { setSales(l); mark("sales"); }, onErr), []);
  useEffect(() => AdjustmentService.subscribe((l) => { setAdjustments(l); mark("adjustments"); }, onErr), []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => { setPage(1); }, [search, filter, low, pageSize]);

  const changeLow = (v: string) => {
    const n = Math.max(0, Math.floor(Number(v) || 0));
    setLow(n);
    try { localStorage.setItem(LOW_KEY, String(n)); } catch { /* remembering is optional */ }
  };

  const loading = !loadError && Object.values(ready).some((v) => !v);
  const catalog = useMemo(() => buildCatalog(bills, returns, sales, adjustments), [bills, returns, sales, adjustments]);

  /* numbers across all products */
  const counts = useMemo(() => {
    const c = { all: catalog.length, ok: 0, low: 0, out: 0 };
    for (const p of catalog) {
      const s = statusOf(p, low);
      if (s === "ok") c.ok++;
      else if (s === "low") c.low++;
      else c.out++; // out and negative
    }
    return c;
  }, [catalog, low]);
  const costValue = catalog.reduce((a, p) => a + Math.max(0, p.stock) * p.cost, 0);
  const retailValue = catalog.reduce((a, p) => a + Math.max(0, p.stock) * p.price, 0);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((p) => {
      const s = statusOf(p, low);
      const inFilter = filter === "all" || (filter === "out" ? s === "out" || s === "negative" : s === filter);
      return inFilter && (!q || p.name.toLowerCase().includes(q));
    });
  }, [catalog, search, filter, low]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const paged = rows.slice(startIdx, startIdx + pageSize);

  const historyProduct = historyKey ? catalog.find((p) => p.key === historyKey) : undefined;

  const removeAdjustment = async (id: string) => {
    if (!window.confirm("Undo this stock adjustment?")) return;
    try {
      await AdjustmentService.remove(id);
      setToast({ ok: true, text: "Adjustment removed." });
    } catch (e) {
      setToast({ ok: false, text: messageOf(e) });
    }
  };

  const chip = (active: boolean) =>
    `rounded-full border px-3.5 py-1.5 text-xs transition ${active ? "border-white/40 bg-white/10 text-white" : "border-white/10 text-neutral-400 hover:border-white/25"}`;

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "All", count: counts.all },
    { key: "ok", label: "In stock", count: counts.ok },
    { key: "low", label: "Low", count: counts.low },
    { key: "out", label: "Out of stock", count: counts.out },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">Stock management</h1>
          <p className="mt-1.5 text-sm text-neutral-500">Stock goes up with purchases and down with returns and sales. Use Adjust stock for opening stock, damaged items and count corrections.</p>
        </div>
        <button onClick={() => setAdjust({})} className="rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-neutral-950 shadow-[0_10px_30px_-10px_rgba(255,255,255,0.35)] transition hover:bg-neutral-200">
          + Adjust stock
        </button>
      </div>

      {toast && (
        <div role="status" className={`mt-5 rounded-xl border px-4 py-2.5 text-sm ${toast.ok ? "border-emerald-500/20 bg-emerald-950/50 text-emerald-300" : "border-red-500/20 bg-red-950/50 text-red-300"}`}>
          {toast.text}
        </div>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card label="Products" value={String(catalog.length)} hint={`${counts.ok} in stock`} />
        <Card label="Stock value (cost)" value={money(costValue)} hint="Stock left × cost price" />
        <Card label="Stock value (selling)" value={money(retailValue)} hint={retailValue > costValue ? `Possible profit ${money(retailValue - costValue)}` : undefined} />
        <Card label="Needs attention" value={String(counts.low + counts.out)} tone={counts.low + counts.out > 0 ? "text-amber-300" : "text-white"} hint={`${counts.low} low, ${counts.out} out of stock`} />
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search product" aria-label="Search product" className={`${inputCls} max-w-xs`} />
        <label className="flex items-center gap-2 text-xs text-neutral-400">
          Low stock at or below
          <input type="number" min="0" inputMode="numeric" value={low} onChange={(e) => changeLow(e.target.value)} aria-label="Low stock level" className={`${inputCls} w-20 py-1.5`} />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter by stock level">
        {filters.map((f) => (
          <button key={f.key} className={chip(filter === f.key)} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
            {f.label} <span className="text-neutral-500">{f.count}</span>
          </button>
        ))}
      </div>

      <div className="mt-4 overflow-hidden rounded-2xl border border-white/10 bg-[#0a0d11]">
        {loadError ? (
          <p role="alert" className="p-8 text-center text-sm text-red-300">{loadError}</p>
        ) : loading ? (
          <div className="space-y-px" aria-busy="true">
            {[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse bg-white/[0.03]" />)}
          </div>
        ) : rows.length === 0 ? (
          <p className="p-10 text-center text-sm text-neutral-500">
            {catalog.length === 0 ? "No products yet. Add a purchase, or use Adjust stock to enter your opening stock." : "No products match your search or filter."}
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="border-b border-white/10 text-xs text-neutral-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Product</th>
                    <th className="px-5 py-3 font-medium">In stock</th>
                    <th className="px-5 py-3 text-right font-medium">Cost</th>
                    <th className="px-5 py-3 text-right font-medium">Selling</th>
                    <th className="px-5 py-3 text-right font-medium">Stock value</th>
                    <th className="px-5 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {paged.map((p) => {
                    const st = statusOf(p, low);
                    const badge = STATUS[st];
                    return (
                      <tr key={p.key}>
                        <td className="px-5 py-3.5 align-top">
                          <p className="text-white">{p.name}</p>
                          <p className="mt-0.5 text-xs text-neutral-500">
                            Bought {qtyText(p.bought)}
                            {p.returned > 0 && `, returned ${qtyText(p.returned)}`}, sold {qtyText(p.sold)}
                            {p.adjusted !== 0 && `, adjusted ${p.adjusted > 0 ? "+" : ""}${qtyText(p.adjusted)}`}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 align-top">
                          <p className={`text-base font-medium ${p.stock <= 0 ? "text-red-300" : "text-white"}`}>{qtyText(p.stock)}</p>
                          <span className={`mt-1 inline-block rounded-full border px-2.5 py-0.5 text-xs ${badge.cls}`}>{badge.label}</span>
                        </td>
                        <td className="px-5 py-3.5 text-right align-top text-neutral-300">{money(p.cost)}</td>
                        <td className="px-5 py-3.5 text-right align-top text-white">{p.price > 0 ? money(p.price) : "-"}</td>
                        <td className="px-5 py-3.5 text-right align-top text-neutral-300">{money(Math.max(0, p.stock) * p.cost)}</td>
                        <td className="px-5 py-3.5 align-top">
                          <div className="flex justify-end gap-1.5">
                            <button className={btnGhost} onClick={() => setHistoryKey(p.key)}>History</button>
                            <button className={btnGhost} onClick={() => setAdjust({ product: p })}>Adjust</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-3 text-xs text-neutral-400">
              <div className="flex flex-wrap items-center gap-4">
                <span>Showing {startIdx + 1}–{Math.min(startIdx + pageSize, rows.length)} of {rows.length}</span>
                <label className="flex items-center gap-2">
                  Rows
                  <select value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} aria-label="Rows per page" className="rounded-lg border border-white/10 bg-transparent px-2 py-1 text-xs text-white outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300">
                    {PAGE_SIZES.map((n) => <option key={n} value={n} className="bg-[#0a0d11]">{n}</option>)}
                  </select>
                </label>
              </div>
              {totalPages > 1 && (
                <nav className="flex items-center gap-2" aria-label="Pagination">
                  <button className={btnGhost} disabled={safePage === 1} onClick={() => setPage(safePage - 1)}>Prev</button>
                  <span>Page {safePage} of {totalPages}</span>
                  <button className={btnGhost} disabled={safePage === totalPages} onClick={() => setPage(safePage + 1)}>Next</button>
                </nav>
              )}
            </div>
          </>
        )}
      </div>

      {adjust && (
        <AdjustForm
          products={catalog}
          initial={adjust.product}
          onClose={() => setAdjust(null)}
          onDone={(text) => { setAdjust(null); setToast({ ok: true, text }); }}
        />
      )}
      {historyProduct && (
        <History
          product={historyProduct}
          bills={bills}
          returns={returns}
          sales={sales}
          adjustments={adjustments}
          onClose={() => setHistoryKey(null)}
          onRemoveAdjustment={(id) => void removeAdjustment(id)}
        />
      )}
    </div>
  );
}