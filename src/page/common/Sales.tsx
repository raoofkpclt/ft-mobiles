import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { BillService, ReturnService, type Bill, type PurchaseReturn } from "../../service/purchaseService";
import { AdjustmentService, type StockAdjustment } from "../../service/stockService";
import {
  SalesService,
  buildCatalog,
  productKey,
  itemsTotal,
  saleDue,
  salePaid,
  saleTotal,
  type NewItem,
  type PayMode,
  type Product,
  type Sale,
  type SaleKind,
} from "../../service/salesService";
import Logo from "../../components/Logo";
import { LOGO_HORIZONTAL_SVG, LOGO_ICON_SVG } from "../../assets/logoSvg";

/* ---------- shop details shown on the printed bill: edit these ---------- */
const SHOP = {
  name: "FT MOBILES",
  address: "Shop address, Kozhikode",
  phone: "+91 9143135161",
  note: "Thank you. Please keep this bill for warranty and service.",
};

/* ---------- helpers ---------- */
const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");
const money = (n: number) => `${n < 0 ? "-" : ""}₹${Math.abs(n).toLocaleString("en-IN")}`;
const dateOf = (t: number) => new Date(t).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const sameDay = (t: number) => new Date(t).toDateString() === new Date().toDateString();
const MODE_LABEL: Record<PayMode, string> = { cash: "Cash", bank: "Bank" };
const PAGE_SIZE = 10;

const inputCls =
  "w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none transition focus:border-sky-300/60 focus:bg-white/[0.07] disabled:cursor-not-allowed disabled:opacity-50";
const btnGhost =
  "rounded-lg border border-white/10 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-white/25 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300 disabled:cursor-not-allowed disabled:opacity-40";
const btnPrimary =
  "rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-neutral-950 transition hover:bg-neutral-200 disabled:cursor-wait disabled:opacity-70";
const labelCls = "mb-1.5 block text-[13px] text-neutral-400";

/* ---------- item lines (name, qty, price) ---------- */
type Line = { name: string; qty: string; price: string };
const blankLine = (): Line => ({ name: "", qty: "1", price: "" });
const touched = (l: Line) => l.name.trim() !== "" || l.price !== "";
const lineTotal = (l: Line) => (Number(l.qty) || 0) * (Number(l.price) || 0);

/* returns the valid items, or an error message */
function readLines(lines: Line[], what: string): { items: NewItem[]; error: string } {
  const used = lines.filter(touched);
  for (const l of used) {
    if (!l.name.trim()) return { items: [], error: `Enter the name of each ${what}.` };
    if (!(Number(l.qty) > 0)) return { items: [], error: `Quantity for "${l.name.trim()}" must be at least 1.` };
    if (l.price === "" || Number(l.price) < 0) return { items: [], error: `Enter the price for "${l.name.trim()}".` };
  }
  return { items: used.map((l) => ({ name: l.name.trim(), qty: Number(l.qty), price: Number(l.price) })), error: "" };
}

/* products: from Purchases. Click the name box to pick a product; it fills the selling price and shows the stock.
   note: tells the user why the list is empty (nothing purchased yet, or the purchases failed to load). */
function LinesEditor({ lines, onChange, what, addLabel, products, note }: { lines: Line[]; onChange: (l: Line[]) => void; what: string; addLabel: string; products: Product[]; note?: { text: string; error: boolean } }) {
  const [openRow, setOpenRow] = useState<number | null>(null);
  const byKey = useMemo(() => new Map(products.map((p) => [p.key, p])), [products]);
  const set = (i: number, patch: Partial<Line>) => onChange(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const matches = (text: string) => {
    const q = text.trim().toLowerCase();
    if (q && byKey.has(q)) return []; // already an exact product
    return products.filter((p) => !q || p.name.toLowerCase().includes(q)).slice(0, 8);
  };

  const setName = (i: number, name: string) => {
    const l = lines[i];
    const p = byKey.get(productKey(name));
    const before = byKey.get(productKey(l.name));
    const fill = p && p.price > 0 && (l.price === "" || (before && before !== p));
    set(i, fill ? { name, price: String(p.price) } : { name });
  };

  const pick = (i: number, p: Product) => {
    set(i, { name: p.name, ...(p.price > 0 ? { price: String(p.price) } : {}) });
    setOpenRow(null);
  };

  return (
    <div className="space-y-2">
      {note && note.text && (
        <p className={`rounded-xl border px-3 py-2 text-xs ${note.error ? "border-red-500/20 bg-red-950/50 text-red-300" : "border-amber-400/20 bg-amber-400/5 text-amber-200"}`}>{note.text}</p>
      )}
      {lines.map((l, i) => {
        const p = byKey.get(productKey(l.name));
        const qty = Number(l.qty) || 0;
        const list = openRow === i ? matches(l.name) : [];
        return (
          <div key={i}>
            <div className="grid grid-cols-[minmax(0,1fr)_64px_96px_auto] items-center gap-2">
              <div className="relative">
                <input
                  className={inputCls}
                  value={l.name}
                  autoComplete="off"
                  onChange={(e) => { setName(i, e.target.value); setOpenRow(i); }}
                  onFocus={() => setOpenRow(i)}
                  onBlur={() => setOpenRow((r) => (r === i ? null : r))}
                  onKeyDown={(e) => { if (e.key === "Escape" && openRow === i) { e.stopPropagation(); setOpenRow(null); } }}
                  placeholder={products.length ? `Pick or type ${what}` : `${what[0].toUpperCase()}${what.slice(1)} name`}
                  aria-label={`${what} ${i + 1} name`}
                />
                {list.length > 0 && (
                  <ul role="listbox" className="absolute left-0 right-0 top-full z-20 mt-1 max-h-52 overflow-y-auto rounded-xl border border-white/10 bg-[#10151b] py-1 shadow-[0_20px_50px_-15px_rgba(0,0,0,0.9)]">
                    {list.map((pr) => (
                      <li key={pr.key} role="option" aria-selected={false}>
                        <button
                          type="button"
                          onMouseDown={(e) => { e.preventDefault(); pick(i, pr); }}
                          className="flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left text-sm hover:bg-white/5"
                        >
                          <span className="truncate text-white">{pr.name}</span>
                          <span className={`shrink-0 text-xs ${pr.stock <= 0 ? "text-amber-300" : "text-neutral-400"}`}>
                            {pr.stock <= 0 ? "out of stock" : `${pr.stock} in stock`}{pr.price > 0 ? ` · ${money(pr.price)}` : ""}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <input type="number" min="1" inputMode="numeric" className={inputCls} value={l.qty} onChange={(e) => set(i, { qty: e.target.value })} aria-label={`${what} ${i + 1} quantity`} />
              <input type="number" min="0" inputMode="decimal" className={inputCls} value={l.price} onChange={(e) => set(i, { price: e.target.value })} placeholder="Price ₹" aria-label={`${what} ${i + 1} price`} />
              <button
                type="button"
                className={btnGhost}
                disabled={lines.length === 1 && !touched(l)}
                onClick={() => onChange(lines.length === 1 ? [blankLine()] : lines.filter((_, j) => j !== i))}
                aria-label={`Remove ${what} ${i + 1}`}
              >
                ✕
              </button>
            </div>
            {l.name.trim() !== "" && (
              <p className={`mt-1 px-1 text-xs ${p && (p.stock <= 0 || qty > p.stock) ? "text-amber-300" : "text-neutral-500"}`}>
                {!p
                  ? "Not in your purchased products. It will still be billed."
                  : p.stock <= 0
                    ? "Out of stock. Check that the purchase is entered."
                    : qty > p.stock
                      ? `Only ${p.stock} in stock.`
                      : `${p.stock} in stock`}
              </p>
            )}
          </div>
        );
      })}
      <div className="flex items-center justify-between">
        <button type="button" className={btnGhost} onClick={() => onChange([...lines, blankLine()])}>{addLabel}</button>
        <p className="text-xs text-neutral-500">Qty × price = {money(lines.reduce((a, l) => a + lineTotal(l), 0))}</p>
      </div>
    </div>
  );
}

/* ---------- print bill (hidden iframe, so no popup blocker) ---------- */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function printBill(s: Sale) {
  const lines = s.kind === "product" ? s.items : s.parts;
  const rows = [
    ...(s.kind === "service" ? [`<tr><td>${esc(s.description || "Service")}</td><td class="r">1</td><td class="r">${money(s.serviceCharge)}</td><td class="r">${money(s.serviceCharge)}</td></tr>`] : []),
    ...lines.map((l) => `<tr><td>${esc(l.name)}</td><td class="r">${l.qty}</td><td class="r">${money(l.price)}</td><td class="r">${money(l.qty * l.price)}</td></tr>`),
  ].join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Bill #${s.billNo}</title>
<style>
  @page { size: A5; margin: 10mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font: 13px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; color: #111; margin: 0; position: relative; }
  .wm { position: fixed; left: 50%; top: 50%; width: 62%; transform: translate(-50%, -50%); opacity: 0.05; z-index: -1; }
  .wm svg { width: 100%; height: auto; display: block; }
  .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; border-bottom: 2px solid #111; padding-bottom: 8px; }
  .brand svg { height: 46px; width: auto; display: block; }
  .shop { text-align: right; color: #444; font-size: 12px; }
  .shop p { margin: 1px 0; }
  .meta { display: flex; justify-content: space-between; margin: 10px 0; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 11px; color: #555; border-bottom: 1px solid #111; padding: 4px 0; }
  td { padding: 4px 0; border-bottom: 1px dotted #bbb; vertical-align: top; }
  .r { text-align: right; }
  .sum { margin-top: 10px; width: 55%; margin-left: auto; }
  .sum tr:last-child td { font-weight: 700; border-bottom: 2px solid #111; }
  .foot { margin-top: 16px; font-size: 11px; color: #444; text-align: center; }
</style></head><body>
  <div class="wm" aria-hidden="true">${LOGO_ICON_SVG}</div>
  <div class="head">
    <div class="brand" role="img" aria-label="${esc(SHOP.name)}">${LOGO_HORIZONTAL_SVG}</div>
    <div class="shop"><p>${esc(SHOP.address)}</p><p>${esc(SHOP.phone)}</p></div>
  </div>
  <div class="meta"><span>${s.kind === "product" ? "Sale" : "Service"} bill #${s.billNo}</span><span>${dateOf(s.createdAt)}</span></div>
  <p style="margin:0 0 8px">${esc(s.customerName || "Walk-in customer")}${s.phone ? ` &middot; ${esc(s.phone)}` : ""}${s.jobNo ? ` &middot; Service entry #${esc(s.jobNo)}` : ""}</p>
  <table><tr><th>Item</th><th class="r">Qty</th><th class="r">Price</th><th class="r">Amount</th></tr>${rows}</table>
  <table class="sum">
    <tr><td>Total</td><td class="r">${money(saleTotal(s))}</td></tr>
    <tr><td>Paid</td><td class="r">${money(salePaid(s))}</td></tr>
    <tr><td>Balance</td><td class="r">${money(saleDue(s))}</td></tr>
  </table>
  <p class="foot">${esc(SHOP.note)}</p>
</body></html>`;

  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(frame);
  const win = frame.contentWindow!;
  win.document.open();
  win.document.write(html);
  win.document.close();
  setTimeout(() => {
    win.focus();
    win.print();
    setTimeout(() => frame.remove(), 1500);
  }, 250);
}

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
      <div role="dialog" aria-modal="true" aria-label={title} className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-white/10 bg-[#0a0d11] p-6 shadow-[0_30px_100px_-20px_rgba(0,0,0,0.9)]">
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 className="text-lg font-medium text-white">{title}</h2>
          <Logo variant="horizontal" height={30} color="#fff" className="shrink-0 opacity-80" aria-hidden="true" />
        </div>
        {children}
      </div>
    </div>
  );
}

/* ---------- empty state with a faint logo ---------- */
function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="p-10 text-center">
      <Logo variant="icon" height={44} color="#fff" className="mx-auto mb-3 opacity-10" aria-hidden="true" />
      <p className="text-sm text-neutral-500">{children}</p>
    </div>
  );
}

/* ---------- cash / bank picker ---------- */
function ModePicker({ value, onChange, label }: { value: PayMode; onChange: (m: PayMode) => void; label: string }) {
  return (
    <div className="flex gap-2" role="radiogroup" aria-label={label}>
      {(["cash", "bank"] as PayMode[]).map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={value === m}
          onClick={() => onChange(m)}
          className={`flex-1 rounded-xl border px-4 py-2.5 text-sm transition ${value === m ? "border-sky-300/60 bg-sky-300/10 text-white" : "border-white/10 text-neutral-400 hover:border-white/25"}`}
        >
          {MODE_LABEL[m]}
        </button>
      ))}
    </div>
  );
}

/* ---------- new sale / new service bill ---------- */
function NewSaleForm({ products, productNote, initialProduct, onClose, onDone }: { products: Product[]; productNote: { text: string; error: boolean }; initialProduct?: Product; onClose: () => void; onDone: (msg: string, print?: Sale, ok?: boolean) => void }) {
  const [kind, setKind] = useState<SaleKind>("product");
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [jobNo, setJobNo] = useState("");
  const [description, setDescription] = useState("");
  const [charge, setCharge] = useState("");
  const [items, setItems] = useState<Line[]>(() =>
    initialProduct ? [{ name: initialProduct.name, qty: "1", price: initialProduct.price > 0 ? String(initialProduct.price) : "" }] : [blankLine()]
  );
  const [parts, setParts] = useState<Line[]>([blankLine()]);
  const [payAmount, setPayAmount] = useState("");
  const [payTouched, setPayTouched] = useState(false);
  const [payMode, setPayMode] = useState<PayMode>("cash");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const firstRef = useRef<HTMLInputElement>(null);
  useEffect(() => firstRef.current?.focus(), []);

  const isService = kind === "service";
  const total = isService
    ? (Number(charge) || 0) + parts.reduce((a, l) => a + lineTotal(l), 0)
    : items.reduce((a, l) => a + lineTotal(l), 0);
  const paying = Number(payAmount) || 0;

  /* "Received now" follows the bill total until you type your own amount (for an advance) */
  useEffect(() => {
    if (!payTouched) setPayAmount(total > 0 ? String(total) : "");
  }, [total, payTouched]);

  const save = async (andPrint: boolean) => {
    if (busy) return;
    const list = readLines(isService ? parts : items, isService ? "part" : "product");
    if (list.error) return setError(list.error);
    if (isService) {
      if (!description.trim()) return setError("Enter what service was done.");
      if (!(Number(charge) >= 0) || charge === "") return setError("Enter the service charge (0 if it is free).");
    } else {
      if (list.items.length === 0) return setError("Add at least one product.");
    }
    if (phone.trim() && phone.replace(/\D/g, "").length < 10) return setError("Enter a valid phone number, or leave it empty.");
    if (paying < 0) return setError("Amount received can't be negative.");
    if (paying > total) return setError("Amount received can't be more than the bill total.");
    setError("");
    setBusy(true);
    try {
      const { sale: created, warning } = await SalesService.create({
        kind,
        customerName,
        phone,
        jobNo,
        description,
        serviceCharge: Number(charge) || 0,
        items: isService ? [] : list.items,
        parts: isService ? list.items : [],
        payment: paying > 0 ? { amount: paying, mode: payMode } : undefined,
      });
      onDone(
        warning ?? (paying > 0 ? `Bill #${created.billNo} saved and ${money(paying)} added to Transactions.` : `Bill #${created.billNo} saved. Nothing received yet, so nothing added to Transactions.`),
        andPrint ? created : undefined,
        !warning
      );
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => { e.preventDefault(); void save(false); };
  const tab = (active: boolean) =>
    `flex-1 rounded-xl border px-4 py-2.5 text-sm transition ${active ? "border-white/40 bg-white/10 text-white" : "border-white/10 text-neutral-400 hover:border-white/25"}`;

  return (
    <Modal title="New sale" onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-5">
        <div className="flex gap-2" role="radiogroup" aria-label="Bill type">
          <button type="button" role="radio" aria-checked={!isService} className={tab(!isService)} onClick={() => setKind("product")}>Product sale</button>
          <button type="button" role="radio" aria-checked={isService} className={tab(isService)} onClick={() => setKind("service")}>Service</button>
        </div>

        <div className={`grid gap-4 ${isService ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
          <label className="block">
            <span className={labelCls}>Customer name <span className="text-neutral-600">(optional)</span></span>
            <input ref={firstRef} className={inputCls} value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Walk-in customer" />
          </label>
          <label className="block">
            <span className={labelCls}>Phone <span className="text-neutral-600">(optional)</span></span>
            <input type="tel" className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" />
          </label>
          {isService && (
            <label className="block">
              <span className={labelCls}>Service entry # <span className="text-neutral-600">(optional)</span></span>
              <input inputMode="numeric" className={inputCls} value={jobNo} onChange={(e) => setJobNo(e.target.value)} placeholder="e.g. 128" />
            </label>
          )}
        </div>

        {isService ? (
          <>
            <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
              <label className="block">
                <span className={labelCls}>Service done</span>
                <input className={inputCls} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Charging port repair, Galaxy A14" />
              </label>
              <label className="block">
                <span className={labelCls}>Service charge (₹)</span>
                <input type="number" min="0" inputMode="decimal" className={inputCls} value={charge} onChange={(e) => setCharge(e.target.value)} placeholder="0" />
              </label>
            </div>
            <div>
              <span className={labelCls}>Parts used <span className="text-neutral-600">(optional, you can add parts later from the bill)</span></span>
              <LinesEditor lines={parts} onChange={setParts} what="part" addLabel="+ Add part" products={products} note={productNote} />
            </div>
          </>
        ) : (
          <div>
            <span className={labelCls}>Products</span>
            <LinesEditor lines={items} onChange={setItems} what="product" addLabel="+ Add product" products={products} note={productNote} />
          </div>
        )}

        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-neutral-400">Bill total</span>
            <span className="text-xl font-medium text-white">{money(total)}</span>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={labelCls}>Received now (₹)</span>
              <div className="flex gap-2">
                <input type="number" min="0" inputMode="decimal" className={inputCls} value={payAmount} onChange={(e) => { setPayTouched(true); setPayAmount(e.target.value); }} placeholder="0" />
                <button type="button" className={btnGhost} onClick={() => { setPayTouched(false); setPayAmount(String(total)); }} disabled={total <= 0}>Full</button>
              </div>
            </label>
            <div>
              <span className={labelCls}>Received through</span>
              <ModePicker value={payMode} onChange={setPayMode} label="Payment mode" />
            </div>
          </div>
          <p className="mt-3 text-xs text-neutral-500">The amount received is added to Transactions as income when you save. Balance after this: <span className={total - paying > 0 ? "text-amber-300" : "text-emerald-300"}>{money(total - paying)}</span></p>
        </div>

        {error && <div role="alert" className="rounded-xl border border-red-500/20 bg-red-950/50 px-3.5 py-2.5 text-sm text-red-300">{error}</div>}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm text-neutral-400 hover:text-white">Cancel</button>
          <button type="submit" disabled={busy} className="rounded-xl border border-white/20 px-5 py-2.5 text-sm text-white transition hover:bg-white/10 disabled:cursor-wait disabled:opacity-70">
            {busy ? "Saving…" : "Save sale"}
          </button>
          <button type="button" disabled={busy} onClick={() => void save(true)} className={btnPrimary}>Save and print</button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------- open a bill: add parts later, take payment, print ---------- */
function BillModal({ sale, products, productNote, onClose, notify, onDelete }: { sale: Sale; products: Product[]; productNote: { text: string; error: boolean }; onClose: () => void; notify: (ok: boolean, text: string) => void; onDelete: (s: Sale) => void }) {
  const [newParts, setNewParts] = useState<Line[]>([blankLine()]);
  const [payAmount, setPayAmount] = useState("");
  const [payMode, setPayMode] = useState<PayMode>("cash");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const total = saleTotal(sale);
  const paid = salePaid(sale);
  const due = total - paid;
  const lines = sale.kind === "product" ? sale.items : sale.parts;

  const run = async (fn: () => Promise<void>, okText: string) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      notify(true, okText);
      return true;
    } catch (e) {
      setError(messageOf(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const addParts = async () => {
    const list = readLines(newParts, "part");
    if (list.error) return setError(list.error);
    if (list.items.length === 0) return setError("Enter a part name and price first.");
    if (await run(() => SalesService.addParts(sale.id, list.items), `Parts added. Balance is now ${money(due + itemsTotal(list.items))}.`)) setNewParts([blankLine()]);
  };

  const receive = async () => {
    const amt = Number(payAmount);
    if (!(amt > 0)) return setError("Enter the amount received.");
    if (amt > due) return setError("That's more than the balance due.");
    let warning: string | undefined;
    const ok = await run(async () => { warning = await SalesService.addPayment(sale.id, amt, payMode); }, "Payment saved and added to Transactions.");
    if (ok) {
      setPayAmount("");
      if (warning) notify(false, warning);
    }
  };

  return (
    <Modal title={`${sale.kind === "product" ? "Sale" : "Service"} bill #${sale.billNo}`} onClose={onClose}>
      <div className="space-y-5">
        <div className="text-sm text-neutral-400">
          <p className="text-white">{sale.customerName || "Walk-in customer"}{sale.phone && <span className="text-neutral-500">, {sale.phone}</span>}</p>
          <p className="mt-0.5 text-xs text-neutral-500">{dateOf(sale.createdAt)}{sale.jobNo && `, service entry #${sale.jobNo}`}</p>
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-white/10 text-xs text-neutral-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Item</th>
                <th className="px-4 py-2.5 text-right font-medium">Qty</th>
                <th className="px-4 py-2.5 text-right font-medium">Price</th>
                <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                {sale.kind === "service" && <th className="w-10" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {sale.kind === "service" && (
                <tr>
                  <td className="px-4 py-2.5 text-white">{sale.description || "Service"} <span className="text-xs text-neutral-500">(service charge)</span></td>
                  <td className="px-4 py-2.5 text-right text-neutral-300">1</td>
                  <td className="px-4 py-2.5 text-right text-neutral-300">{money(sale.serviceCharge)}</td>
                  <td className="px-4 py-2.5 text-right text-white">{money(sale.serviceCharge)}</td>
                  <td />
                </tr>
              )}
              {lines.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5 text-white">
                    {l.name}
                    {l.addedLater && <span className="ml-2 rounded-full border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 text-[11px] text-amber-200">added later</span>}
                  </td>
                  <td className="px-4 py-2.5 text-right text-neutral-300">{l.qty}</td>
                  <td className="px-4 py-2.5 text-right text-neutral-300">{money(l.price)}</td>
                  <td className="px-4 py-2.5 text-right text-white">{money(l.qty * l.price)}</td>
                  {sale.kind === "service" && (
                    <td className="pr-3 text-right">
                      <button
                        className="text-neutral-500 hover:text-red-300 disabled:opacity-40"
                        disabled={busy}
                        aria-label={`Remove ${l.name}`}
                        onClick={() => { if (window.confirm(`Remove ${l.name} from this bill?`)) void run(() => SalesService.removePart(sale.id, l.id), "Part removed."); }}
                      >
                        ✕
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {sale.kind === "service" && lines.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-3 text-xs text-neutral-500">No parts on this bill yet.</td></tr>
              )}
            </tbody>
          </table>
          <div className="grid grid-cols-3 gap-px border-t border-white/10 bg-white/10 text-center text-xs">
            <div className="bg-[#0a0d11] px-3 py-3"><p className="text-neutral-500">Total</p><p className="mt-0.5 text-sm text-white">{money(total)}</p></div>
            <div className="bg-[#0a0d11] px-3 py-3"><p className="text-neutral-500">Paid</p><p className="mt-0.5 text-sm text-emerald-300">{money(paid)}</p></div>
            <div className="bg-[#0a0d11] px-3 py-3"><p className="text-neutral-500">Balance</p><p className={`mt-0.5 text-sm ${due > 0 ? "text-amber-300" : "text-emerald-300"}`}>{money(due)}</p></div>
          </div>
        </div>

        {sale.kind === "service" && (
          <div>
            <span className={labelCls}>Add parts used after billing</span>
            <LinesEditor lines={newParts} onChange={setNewParts} what="part" addLabel="+ Another part" products={products} note={productNote} />
            <button type="button" className={`${btnGhost} mt-3`} disabled={busy} onClick={() => void addParts()}>Add parts to bill</button>
          </div>
        )}

        {due > 0 && (
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
            <span className={labelCls}>Receive payment</span>
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <div className="flex gap-2">
                <input type="number" min="0" inputMode="decimal" className={inputCls} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder="Amount ₹" aria-label="Amount received" />
                <button type="button" className={btnGhost} onClick={() => setPayAmount(String(due))}>Full</button>
              </div>
              <ModePicker value={payMode} onChange={setPayMode} label="Payment mode" />
              <button type="button" className={btnPrimary} disabled={busy} onClick={() => void receive()}>Receive</button>
            </div>
          </div>
        )}

        {sale.payments.length > 0 && (
          <div>
            <span className={labelCls}>Payments</span>
            <ul className="space-y-1 text-xs text-neutral-400">
              {sale.payments.map((p) => (
                <li key={p.id} className="flex justify-between">
                  <span>{dateOf(p.at)}, {MODE_LABEL[p.mode]}</span>
                  <span className="text-emerald-300">{money(p.amount)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {error && <div role="alert" className="rounded-xl border border-red-500/20 bg-red-950/50 px-3.5 py-2.5 text-sm text-red-300">{error}</div>}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button type="button" className={`${btnGhost} hover:border-red-400/40 hover:text-red-300`} onClick={() => onDelete(sale)}>Delete bill</button>
          <div className="flex gap-2">
            <button type="button" className={btnGhost} onClick={() => printBill(sale)}>Print</button>
            <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm text-neutral-400 hover:text-white">Close</button>
          </div>
        </div>
      </div>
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
type Filter = "all" | "product" | "service" | "due";
type Tab = "sales" | "products";

export default function Sales() {
  const [sales, setSales] = useState<Sale[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [returns, setReturns] = useState<PurchaseReturn[]>([]);
  const [adjustments, setAdjustments] = useState<StockAdjustment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [productError, setProductError] = useState("");
  const [tab, setTab] = useState<Tab>("sales");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [creating, setCreating] = useState<{ product?: Product } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [page, setPage] = useState(1);

  useEffect(
    () =>
      SalesService.subscribe(
        (list) => { setSales(list); setLoading(false); setLoadError(""); },
        (e) => { setLoadError(e.message); setLoading(false); }
      ),
    []
  );
  /* products come from the purchases you entered on the Purchases page */
  useEffect(() => BillService.subscribe((l) => { setBills(l); setProductError(""); }, (e) => setProductError(e.message)), []);
  useEffect(() => ReturnService.subscribe(setReturns, (e) => setProductError(e.message)), []);
  useEffect(() => AdjustmentService.subscribe(setAdjustments, (e) => setProductError(e.message)), []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => { setPage(1); }, [search, filter, tab]);

  const catalog = useMemo(() => buildCatalog(bills, returns, sales, adjustments), [bills, returns, sales, adjustments]);
  const productNote = productError
    ? { error: true, text: `Could not load products from Purchases: ${productError}` }
    : catalog.length === 0
      ? { error: false, text: "No purchased products found. Add a purchase on the Purchases page and its products appear here. You can still type a name." }
      : { error: false, text: "" };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      const inFilter = filter === "all" || (filter === "due" ? saleDue(s) > 0 : s.kind === filter);
      const hit = !q || String(s.billNo).includes(q) || s.customerName.toLowerCase().includes(q) || s.phone.includes(q);
      return inFilter && hit;
    });
  }, [sales, search, filter]);

  const productRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((p) => !q || p.name.toLowerCase().includes(q));
  }, [catalog, search]);

  const count = tab === "sales" ? visible.length : productRows.length;
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const paged = visible.slice(startIdx, startIdx + PAGE_SIZE);
  const pagedProducts = productRows.slice(startIdx, startIdx + PAGE_SIZE);

  const todays = sales.filter((s) => sameDay(s.createdAt));
  const todayTotal = todays.reduce((a, s) => a + saleTotal(s), 0);
  const collectedToday = sales.reduce((a, s) => a + s.payments.filter((p) => sameDay(p.at)).reduce((x, p) => x + p.amount, 0), 0);
  const pending = sales.reduce((a, s) => a + Math.max(0, saleDue(s)), 0);
  const pendingCount = sales.filter((s) => saleDue(s) > 0).length;

  const chips: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "All", count: sales.length },
    { key: "product", label: "Products", count: sales.filter((s) => s.kind === "product").length },
    { key: "service", label: "Service", count: sales.filter((s) => s.kind === "service").length },
    { key: "due", label: "Balance due", count: pendingCount },
  ];

  const openSale = sales.find((s) => s.id === openId) ?? null;
  const notify = (ok: boolean, text: string) => setToast({ ok, text });

  const remove = async (s: Sale) => {
    if (!window.confirm(`Delete bill #${s.billNo}? Income already posted to Transactions will stay there.`)) return;
    try {
      await SalesService.remove(s.id);
      setOpenId(null);
      notify(true, `Bill #${s.billNo} deleted.`);
    } catch (e) {
      notify(false, messageOf(e));
    }
  };

  const done = (text: string, printSale?: Sale, ok = true) => {
    setCreating(null);
    notify(ok, text);
    if (printSale) printBill(printSale);
  };

  const summary = (s: Sale) => {
    const lines = s.kind === "product" ? s.items : s.parts;
    if (s.kind === "product") return lines.map((l) => `${l.name}${l.qty > 1 ? ` ×${l.qty}` : ""}`).join(", ");
    return `${s.description}${lines.length ? ` + ${lines.length} part${lines.length > 1 ? "s" : ""}` : ""}`;
  };

  const chip = (active: boolean) =>
    `rounded-full border px-3.5 py-1.5 text-xs transition ${active ? "border-white/40 bg-white/10 text-white" : "border-white/10 text-neutral-400 hover:border-white/25"}`;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">Sales</h1>
          <p className="mt-1.5 text-sm text-neutral-500">Sell the products you purchased, and bill service work. Parts can be added to a service bill after billing.</p>
        </div>
        <button onClick={() => setCreating({})} className="rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-neutral-950 shadow-[0_10px_30px_-10px_rgba(255,255,255,0.35)] transition hover:bg-neutral-200">
          + Sale
        </button>
      </div>

      {toast && (
        <div role="status" className={`mt-5 rounded-xl border px-4 py-2.5 text-sm ${toast.ok ? "border-emerald-500/20 bg-emerald-950/50 text-emerald-300" : "border-red-500/20 bg-red-950/50 text-red-300"}`}>
          {toast.text}
        </div>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <Card label="Billed today" value={money(todayTotal)} hint={`${todays.length} bill${todays.length === 1 ? "" : "s"}`} />
        <Card label="Collected today" value={money(collectedToday)} tone="text-emerald-300" hint="Added to Transactions as income" />
        <Card label="Balance due (all bills)" value={money(pending)} tone={pending > 0 ? "text-amber-300" : "text-white"} hint={`${pendingCount} open bill${pendingCount === 1 ? "" : "s"}`} />
      </div>

      <div className="mt-6 flex flex-wrap gap-2" role="tablist" aria-label="Sales sections">
        <button role="tab" aria-selected={tab === "sales"} className={chip(tab === "sales")} onClick={() => setTab("sales")}>Sales {sales.length}</button>
        <button role="tab" aria-selected={tab === "products"} className={chip(tab === "products")} onClick={() => setTab("products")}>Products for sale {catalog.length}</button>
      </div>

      <div className="mt-4 space-y-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={tab === "sales" ? "Search bill number, name or phone" : "Search product"}
          aria-label="Search"
          className={`${inputCls} max-w-sm`}
        />
        {tab === "sales" && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter bills">
            {chips.map((c) => (
              <button key={c.key} onClick={() => setFilter(c.key)} aria-pressed={filter === c.key} className={chip(filter === c.key)}>
                {c.label} <span className="text-neutral-500">{c.count}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-5 overflow-hidden rounded-2xl border border-white/10 bg-[#0a0d11]">
        {tab === "sales" ? (
          loadError ? (
            <p role="alert" className="p-8 text-center text-sm text-red-300">{loadError}</p>
          ) : loading ? (
            <div className="space-y-px" aria-busy="true">
              {[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse bg-white/[0.03]" />)}
            </div>
          ) : visible.length === 0 ? (
            <Empty>{sales.length === 0 ? "No sales yet. Add the first one with the Sale button." : "No bills match your search or filter."}</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b border-white/10 text-xs text-neutral-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Bill</th>
                    <th className="px-5 py-3 font-medium">Customer</th>
                    <th className="px-5 py-3 font-medium">Details</th>
                    <th className="px-5 py-3 text-right font-medium">Total</th>
                    <th className="px-5 py-3 text-right font-medium">Balance</th>
                    <th className="px-5 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {paged.map((s) => {
                    const due = saleDue(s);
                    return (
                      <tr key={s.id}>
                        <td className="px-5 py-3.5 align-top">
                          <p className="text-white">#{s.billNo}</p>
                          <p className="text-xs text-neutral-500">{dateOf(s.createdAt)}</p>
                        </td>
                        <td className="px-5 py-3.5 align-top">
                          <p className="text-white">{s.customerName || "Walk-in"}</p>
                          {s.phone && <p className="text-xs text-neutral-500">{s.phone}</p>}
                        </td>
                        <td className="max-w-[280px] px-5 py-3.5 align-top">
                          <span className={`rounded-full border px-2.5 py-0.5 text-xs ${s.kind === "product" ? "border-sky-300/30 bg-sky-300/10 text-sky-200" : "border-violet-300/30 bg-violet-300/10 text-violet-200"}`}>
                            {s.kind === "product" ? "Product" : "Service"}
                          </span>
                          <p className="mt-1 truncate text-xs text-neutral-500" title={summary(s)}>{summary(s)}</p>
                        </td>
                        <td className="px-5 py-3.5 text-right align-top text-white">{money(saleTotal(s))}</td>
                        <td className={`px-5 py-3.5 text-right align-top ${due > 0 ? "text-amber-300" : "text-emerald-300"}`}>{due > 0 ? money(due) : "Paid"}</td>
                        <td className="px-5 py-3.5 align-top">
                          <div className="flex justify-end gap-1.5">
                            <button className={btnGhost} onClick={() => setOpenId(s.id)}>{s.kind === "service" ? "Open / add parts" : "Open"}</button>
                            <button className={btnGhost} onClick={() => printBill(s)}>Print</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : productError ? (
          <p role="alert" className="p-8 text-center text-sm text-red-300">{productError}</p>
        ) : productRows.length === 0 ? (
          <Empty>{catalog.length === 0 ? "No products yet. Add a purchase on the Purchases page and its products show up here for sale." : "No products match your search."}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-white/10 text-xs text-neutral-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Product</th>
                  <th className="px-5 py-3 font-medium">In stock</th>
                  <th className="px-5 py-3 text-right font-medium">Cost price</th>
                  <th className="px-5 py-3 text-right font-medium">Selling price</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {pagedProducts.map((p) => (
                  <tr key={p.key}>
                    <td className="px-5 py-3.5 align-top text-white">{p.name}</td>
                    <td className="px-5 py-3.5 align-top">
                      <span className={`rounded-full border px-2.5 py-0.5 text-xs ${p.stock <= 0 ? "border-red-400/30 bg-red-400/10 text-red-200" : p.stock <= 2 ? "border-amber-400/30 bg-amber-400/10 text-amber-200" : "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"}`}>
                        {p.stock <= 0 ? "Out of stock" : `${p.stock} left`}
                      </span>
                      <p className="mt-1 text-xs text-neutral-500">Bought {p.bought}{p.returned > 0 ? `, returned ${p.returned}` : ""}, sold {p.sold}</p>
                    </td>
                    <td className="px-5 py-3.5 text-right align-top text-neutral-300">{money(p.cost)}</td>
                    <td className="px-5 py-3.5 text-right align-top text-white">{p.price > 0 ? money(p.price) : "-"}</td>
                    <td className="px-5 py-3.5 align-top">
                      <div className="flex justify-end"><button className={btnGhost} onClick={() => setCreating({ product: p })}>Sell</button></div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {count > 0 && !(tab === "sales" && (loadError || loading)) && !(tab === "products" && productError) && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-3 text-xs text-neutral-400">
            <span>Showing {startIdx + 1}–{Math.min(startIdx + PAGE_SIZE, count)} of {count}</span>
            {totalPages > 1 && (
              <nav className="flex items-center gap-2" aria-label="Pagination">
                <button className={btnGhost} disabled={safePage === 1} onClick={() => setPage(safePage - 1)}>Prev</button>
                <span>Page {safePage} of {totalPages}</span>
                <button className={btnGhost} disabled={safePage === totalPages} onClick={() => setPage(safePage + 1)}>Next</button>
              </nav>
            )}
          </div>
        )}
      </div>

      {creating && <NewSaleForm products={catalog} productNote={productNote} initialProduct={creating.product} onClose={() => setCreating(null)} onDone={done} />}
      {openSale && <BillModal sale={openSale} products={catalog} productNote={productNote} onClose={() => setOpenId(null)} notify={notify} onDelete={(s) => void remove(s)} />}
    </div>
  );
}