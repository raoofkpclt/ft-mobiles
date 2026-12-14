import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BillService, PaymentService, ReturnService, type Bill, type PurchaseReturn, type VendorPayment } from "../../service/purchaseService";
import { AdjustmentService, type StockAdjustment } from "../../service/stockService";
import { SalesService, buildCatalog, productKey, saleDue, salePaid, saleTotal, type Sale } from "../../service/salesService";
import { TransactionService, type Transaction } from "../../service/transactionService";
import { ServiceJobService, STATUS_OPTIONS, type ServiceJob, type ServiceStatus } from "../../service/serviceJobService";

/* ---------- helpers ---------- */
const money = (n: number) => `${n < 0 ? "-" : ""}₹${Math.abs(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const pdfMoney = (n: number) => `${n < 0 ? "-" : ""}Rs. ${Math.abs(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`; // PDF fonts have no ₹ sign
const r2 = (n: number) => Math.round(n * 100) / 100;
const pad = (n: number) => String(n).padStart(2, "0");
const toDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDay = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const dayStart = (s: string) => parseDay(s).getTime();
const dayEnd = (s: string) => parseDay(s).getTime() + 24 * 60 * 60 * 1000 - 1;
const shortDay = (s: string) => parseDay(s).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const dateOf = (t: number) => new Date(t).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const MODE_LABEL = { cash: "Cash", bank: "Bank" } as const;
const statusLabel = (s: ServiceStatus) => STATUS_OPTIONS.find((o) => o.value === s)?.label ?? s;
const itemsText = (items: { name: string; qty: number }[]) => items.map((i) => `${i.name} × ${i.qty}`).join(", ");
const byNewest = <T extends { date: string; createdAt: number }>(a: T, b: T) =>
  a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1;
const PAGE_SIZE = 10;

const inputCls =
  "w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none transition focus:border-sky-300/60 focus:bg-white/[0.07] disabled:cursor-not-allowed disabled:opacity-50";
const btnGhost =
  "rounded-lg border border-white/10 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-white/25 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300 disabled:cursor-not-allowed disabled:opacity-40";
const chip = (active: boolean) =>
  `rounded-full border px-3.5 py-1.5 text-xs transition ${active ? "border-white/40 bg-white/10 text-white" : "border-white/10 text-neutral-400 hover:border-white/25"}`;

/* one live feed: data, loading and error */
function useFeed<T>(subscribe: (ok: (l: T[]) => void, err: (e: Error) => void) => () => void) {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(
    () =>
      subscribe(
        (l) => { setData(l); setLoading(false); setError(""); },
        (e) => { setError(e.message); setLoading(false); }
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  return { data, loading, error };
}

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

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="mb-3 text-base font-medium text-white">{title}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
    </section>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-white/10 bg-[#0a0d11]">
      <p className="border-b border-white/10 px-5 py-3 text-xs text-neutral-500">{title}</p>
      {children}
    </div>
  );
}

type Col<T> = { head: string; right?: boolean; cell: (r: T) => ReactNode };

function DataTable<T>({ cols, rows, empty, rowKey }: { cols: Col<T>[]; rows: T[]; empty: string; rowKey: (r: T) => string }) {
  const [page, setPage] = useState(1);
  if (rows.length === 0) return <p className="p-10 text-center text-sm text-neutral-500">{empty}</p>;
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safe = Math.min(page, pages);
  const start = (safe - 1) * PAGE_SIZE;
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-white/10 text-xs text-neutral-500">
            <tr>{cols.map((c) => <th key={c.head} className={`px-5 py-3 font-medium ${c.right ? "text-right" : ""}`}>{c.head}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {rows.slice(start, start + PAGE_SIZE).map((r) => (
              <tr key={rowKey(r)}>
                {cols.map((c) => <td key={c.head} className={`px-5 py-3 align-top ${c.right ? "text-right" : ""}`}>{c.cell(r)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-3 text-xs text-neutral-400">
        <span>Showing {start + 1}–{Math.min(start + PAGE_SIZE, rows.length)} of {rows.length}</span>
        {pages > 1 && (
          <nav className="flex items-center gap-2" aria-label="Pagination">
            <button className={btnGhost} disabled={safe === 1} onClick={() => setPage(safe - 1)}>Prev</button>
            <span>Page {safe} of {pages}</span>
            <button className={btnGhost} disabled={safe === pages} onClick={() => setPage(safe + 1)}>Next</button>
          </nav>
        )}
      </div>
    </>
  );
}

/* ---------- periods ---------- */
const shiftDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return toDay(d);
};
const monthRange = (offset: number): [string, string] => {
  const now = new Date();
  return [toDay(new Date(now.getFullYear(), now.getMonth() + offset, 1)), toDay(new Date(now.getFullYear(), now.getMonth() + offset + 1, 0))];
};
const PRESETS: { key: string; label: string; range: () => [string, string] }[] = [
  { key: "today", label: "Today", range: () => [toDay(new Date()), toDay(new Date())] },
  { key: "yesterday", label: "Yesterday", range: () => [shiftDays(-1), shiftDays(-1)] },
  { key: "week", label: "Last 7 days", range: () => [shiftDays(-6), toDay(new Date())] },
  { key: "month", label: "This month", range: () => monthRange(0) },
  { key: "lastMonth", label: "Last month", range: () => monthRange(-1) },
];

/* ---------- export data ---------- */
type ExportSection = { name: string; head: string[]; rows: (string | number)[][]; money: number[] };
type SumRow = { label: string; value?: number; count?: boolean }; // no value = group heading

type Tab = "overview" | "sales" | "purchases" | "transactions" | "service";
const TABS: { key: Tab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "sales", label: "Sales" },
  { key: "purchases", label: "Purchases" },
  { key: "transactions", label: "Transactions" },
  { key: "service", label: "Service" },
];

/* ---------- page ---------- */
export default function SalesReport() {
  const salesFeed = useFeed<Sale>((ok, err) => SalesService.subscribe(ok, err));
  const billsFeed = useFeed<Bill>((ok, err) => BillService.subscribe(ok, err));
  const paysFeed = useFeed<VendorPayment>((ok, err) => PaymentService.subscribe(ok, err));
  const retsFeed = useFeed<PurchaseReturn>((ok, err) => ReturnService.subscribe(ok, err));
  const txFeed = useFeed<Transaction>((ok, err) => TransactionService.subscribe(ok, err));
  const jobsFeed = useFeed<ServiceJob>((ok, err) => ServiceJobService.subscribe(ok, err));
  const adjFeed = useFeed<StockAdjustment>((ok, err) => AdjustmentService.subscribe(ok, err));

  const [from, setFrom] = useState(() => monthRange(0)[0]);
  const [to, setTo] = useState(() => monthRange(0)[1]);
  const [tab, setTab] = useState<Tab>("overview");
  const [busy, setBusy] = useState<"" | "excel" | "pdf">("");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const feeds = [
    { name: "Sales", f: salesFeed },
    { name: "Purchases", f: billsFeed },
    { name: "Vendor payments", f: paysFeed },
    { name: "Purchase returns", f: retsFeed },
    { name: "Transactions", f: txFeed },
    { name: "Service", f: jobsFeed },
  ];
  const failed = feeds.filter((x) => x.f.error);
  const loading = feeds.some((x) => x.f.loading);
  const profitReady = !billsFeed.error && !retsFeed.error && !adjFeed.error && !billsFeed.loading && !retsFeed.loading && !adjFeed.loading;

  const validRange = !!from && !!to && from <= to;
  const start = validRange ? dayStart(from) : 0;
  const end = validRange ? dayEnd(to) : 0;

  const catalog = useMemo(
    () => buildCatalog(billsFeed.data, retsFeed.data, salesFeed.data, adjFeed.data),
    [billsFeed.data, retsFeed.data, salesFeed.data, adjFeed.data]
  );
  const costOf = useMemo(() => new Map(catalog.map((p) => [p.key, p.cost])), [catalog]);

  const d = useMemo(() => {
    const inDay = (s: string) => validRange && s >= from && s <= to;
    const inMs = (t: number) => validRange && t >= start && t <= end;

    /* sales */
    const sales = salesFeed.data.filter((s) => inMs(s.createdAt)).sort((a, b) => b.createdAt - a.createdAt);
    let billed = 0, cost = 0, due = 0, unknownCost = 0;
    const products = new Map<string, { name: string; qty: number; revenue: number; cost: number }>();
    for (const s of sales) {
      billed += saleTotal(s);
      due += Math.max(0, saleDue(s));
      for (const l of s.kind === "product" ? s.items : s.parts) {
        const key = productKey(l.name);
        if (!costOf.has(key)) unknownCost += 1;
        const unit = costOf.get(key) ?? 0;
        cost += unit * l.qty;
        const p = products.get(key) ?? { name: l.name, qty: 0, revenue: 0, cost: 0 };
        p.qty += l.qty;
        p.revenue += l.qty * l.price;
        p.cost += unit * l.qty;
        products.set(key, p);
      }
    }
    const collected = { cash: 0, bank: 0 };
    for (const s of salesFeed.data) for (const p of s.payments) if (inMs(p.at)) collected[p.mode] += p.amount;
    const topProducts = [...products.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 10);

    /* purchases */
    const bills = billsFeed.data.filter((b) => inDay(b.date)).sort(byNewest);
    const pays = paysFeed.data.filter((p) => inDay(p.date)).sort(byNewest);
    const rets = retsFeed.data.filter((r) => inDay(r.date)).sort(byNewest);
    const bought = bills.reduce((a, b) => a + b.total, 0);
    const paidVendors = pays.reduce((a, p) => a + p.amount, 0);
    const returned = rets.reduce((a, r) => a + r.total, 0);

    /* transactions */
    const txs = txFeed.data.filter((t) => inDay(t.date)).sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1));
    const tsum = (type: "income" | "expense", mode?: "cash" | "bank") =>
      txs.filter((t) => t.type === type && (!mode || t.mode === mode)).reduce((a, t) => a + t.amount, 0);
    const income = tsum("income");
    const expense = tsum("expense");

    /* service */
    const jobs = jobsFeed.data.filter((j) => inMs(j.createdAt)).sort((a, b) => b.createdAt - a.createdAt);
    const fees = jobs.reduce((a, j) => a + j.fees, 0);
    const advance = jobs.reduce((a, j) => a + j.advance, 0);

    return {
      sales, billed: r2(billed), cost: r2(cost), profit: r2(billed - cost), due: r2(due), unknownCost,
      cash: r2(collected.cash), bank: r2(collected.bank), collected: r2(collected.cash + collected.bank), topProducts,
      bills, pays, rets, bought: r2(bought), paidVendors: r2(paidVendors), returned: r2(returned),
      txs, income: r2(income), expense: r2(expense), net: r2(income - expense),
      incomeCash: r2(tsum("income", "cash")), incomeBank: r2(tsum("income", "bank")),
      expenseCash: r2(tsum("expense", "cash")), expenseBank: r2(tsum("expense", "bank")),
      jobs, fees: r2(fees), advance: r2(advance), jobBalance: r2(fees - advance),
      delivered: jobs.filter((j) => j.status === "delivered").length,
      openJobs: jobs.filter((j) => j.status !== "delivered" && j.status !== "returned").length,
    };
  }, [validRange, from, to, start, end, salesFeed.data, billsFeed.data, paysFeed.data, retsFeed.data, txFeed.data, jobsFeed.data, costOf]);

  /* summary + sections for Excel and PDF (a section whose data failed to load is left out) */
  const summary: SumRow[] = [
    { label: "SALES" },
    { label: "Bills", value: d.sales.length, count: true },
    { label: "Total billed", value: d.billed },
    { label: "Collected (cash)", value: d.cash },
    { label: "Collected (bank)", value: d.bank },
    { label: "Balance due", value: d.due },
    ...(profitReady ? [{ label: "Estimated profit", value: d.profit }] : []),
    { label: "PURCHASES" },
    { label: "Purchased", value: d.bought },
    { label: "Paid to vendors", value: d.paidVendors },
    { label: "Returned to vendors", value: d.returned },
    { label: "TRANSACTIONS" },
    { label: "Income", value: d.income },
    { label: "Expenses", value: d.expense },
    { label: "Net", value: d.net },
    { label: "SERVICE" },
    { label: "Jobs received", value: d.jobs.length, count: true },
    { label: "Jobs delivered", value: d.delivered, count: true },
    { label: "Service fees", value: d.fees },
    { label: "Advance received", value: d.advance },
    { label: "Fees balance", value: d.jobBalance },
  ];

  const sections: ExportSection[] = [];
  if (!salesFeed.error)
    sections.push({
      name: "Sales",
      head: ["Bill", "Date", "Customer", "Phone", "Type", "Details", "Total", "Paid", "Balance"],
      money: [6, 7, 8],
      rows: d.sales.map((s) => [
        s.billNo, toDay(new Date(s.createdAt)), s.customerName || "Walk-in", s.phone, s.kind === "product" ? "Product" : "Service",
        s.kind === "product" ? itemsText(s.items) : `${s.description}${s.parts.length ? ` + ${itemsText(s.parts)}` : ""}`,
        saleTotal(s), salePaid(s), saleDue(s),
      ]),
    });
  if (!billsFeed.error)
    sections.push({
      name: "Purchases",
      head: ["Date", "Vendor", "Bill no", "Products", "Total"],
      money: [4],
      rows: d.bills.map((b) => [b.date, b.vendorName, b.billNo, itemsText(b.items), b.total]),
    });
  if (!paysFeed.error)
    sections.push({
      name: "Vendor payments",
      head: ["Date", "Vendor", "Bill", "Mode", "Note", "Amount"],
      money: [5],
      rows: d.pays.map((p) => [p.date, p.vendorName, p.billNo || "On account", MODE_LABEL[p.mode], p.note, p.amount]),
    });
  if (!retsFeed.error)
    sections.push({
      name: "Purchase returns",
      head: ["Date", "Vendor", "Bill", "Products", "Reason", "Amount"],
      money: [5],
      rows: d.rets.map((r) => [r.date, r.vendorName, r.billNo || "-", itemsText(r.items), r.note, r.total]),
    });
  if (!txFeed.error)
    sections.push({
      name: "Transactions",
      head: ["Date", "Type", "Category", "Mode", "Note", "Amount"],
      money: [5],
      rows: d.txs.map((t) => [t.date, t.type === "income" ? "Income" : "Expense", t.category, MODE_LABEL[t.mode], t.note, t.amount]),
    });
  if (!jobsFeed.error)
    sections.push({
      name: "Service",
      head: ["Job", "Date", "Customer", "Phone", "Device", "Complaint", "Status", "Fees", "Advance", "Balance"],
      money: [7, 8, 9],
      rows: d.jobs.map((j) => [
        j.jobNo, toDay(new Date(j.createdAt)), j.customerName, j.phone, `${j.brand} ${j.model}`.trim(), j.complaint,
        statusLabel(j.status), j.fees, j.advance, j.fees - j.advance,
      ]),
    });

  const fileBase = `report-${from}-to-${to}`;
  const canExport = validRange && !loading;

  const exportExcel = async () => {
    setBusy("excel");
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.utils.book_new();
      const sum = XLSX.utils.aoa_to_sheet([
        ["Sales, purchases, transactions and service report"],
        ["Period", `${from} to ${to}`],
        [],
        ["Item", "Value"],
        ...summary.map((r) => (r.value === undefined ? [r.label] : [r.label, r.value])),
      ]);
      sum["!cols"] = [{ wch: 30 }, { wch: 18 }];
      XLSX.utils.book_append_sheet(wb, sum, "Summary");
      for (const sec of sections) {
        const ws = XLSX.utils.aoa_to_sheet([sec.head, ...sec.rows]);
        ws["!cols"] = sec.head.map((h, i) => ({ wch: Math.min(48, Math.max(h.length + 4, ...sec.rows.slice(0, 200).map((r) => String(r[i] ?? "").length + 2))) }));
        XLSX.utils.book_append_sheet(wb, ws, sec.name);
      }
      XLSX.writeFile(wb, `${fileBase}.xlsx`);
      setNotice({ ok: true, text: "Excel file downloaded." });
    } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : "Could not create the Excel file." });
    } finally {
      setBusy("");
    }
  };

  const exportPdf = async () => {
    setBusy("pdf");
    try {
      const { default: JsPDF } = await import("jspdf");
      const { default: autoTable } = await import("jspdf-autotable");
      const doc = new JsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
      const pageH = doc.internal.pageSize.getHeight();
      const lastY = () => (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 30;

      doc.setFontSize(16);
      doc.text("Sales, purchases, transactions and service report", 10, 14);
      doc.setFontSize(10);
      doc.text(`Period: ${shortDay(from)} to ${shortDay(to)}    Generated: ${new Date().toLocaleDateString("en-IN")}`, 10, 21);

      autoTable(doc, {
        startY: 26,
        head: [["Summary", "Value"]],
        body: summary.map((r) =>
          r.value === undefined
            ? [{ content: r.label, colSpan: 2, styles: { fontStyle: "bold" as const, fillColor: [235, 235, 235] as [number, number, number] } }]
            : [r.label, r.count ? String(r.value) : pdfMoney(r.value)]
        ),
        styles: { fontSize: 9 },
        columnStyles: { 1: { halign: "right" } },
        tableWidth: 120,
        margin: { left: 10, right: 10 },
      });

      for (const sec of sections) {
        let y = lastY() + 10;
        if (y > pageH - 40) { doc.addPage(); y = 14; }
        doc.setFontSize(12);
        doc.text(sec.name, 10, y);
        autoTable(doc, {
          startY: y + 3,
          head: [sec.head],
          body: sec.rows.length
            ? sec.rows.map((r) => r.map((v, i) => (sec.money.includes(i) ? pdfMoney(Number(v)) : String(v))))
            : [[{ content: "No entries in this period.", colSpan: sec.head.length, styles: { halign: "center" as const } }]],
          styles: { fontSize: 8 },
          headStyles: { fillColor: [40, 40, 40] },
          columnStyles: Object.fromEntries(sec.money.map((i) => [i, { halign: "right" as const }])),
          margin: { left: 10, right: 10 },
        });
      }

      const pages = doc.getNumberOfPages();
      for (let i = 1; i <= pages; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.text(`Page ${i} of ${pages}`, doc.internal.pageSize.getWidth() - 25, pageH - 6);
      }
      doc.save(`${fileBase}.pdf`);
      setNotice({ ok: true, text: "PDF downloaded." });
    } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : "Could not create the PDF." });
    } finally {
      setBusy("");
    }
  };

  const margin = d.billed > 0 ? Math.round((d.profit / d.billed) * 100) : 0;
  const key = `${tab}|${from}|${to}`; // resets table paging when the tab or period changes

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">Sales report</h1>
          <p className="mt-1.5 text-sm text-neutral-500">Sales, purchases, transactions and service in one report.</p>
        </div>
        <div className="flex gap-2">
          <button className={btnGhost} disabled={!canExport || !!busy} onClick={() => void exportExcel()}>{busy === "excel" ? "Preparing…" : "Download Excel"}</button>
          <button className={btnGhost} disabled={!canExport || !!busy} onClick={() => void exportPdf()}>{busy === "pdf" ? "Preparing…" : "Download PDF"}</button>
        </div>
      </div>

      {notice && (
        <div role="status" className={`mt-5 rounded-xl border px-4 py-2.5 text-sm ${notice.ok ? "border-emerald-500/20 bg-emerald-950/50 text-emerald-300" : "border-red-500/20 bg-red-950/50 text-red-300"}`}>
          {notice.text}
        </div>
      )}

      {/* period */}
      <div className="mt-6 flex flex-wrap items-center gap-1.5" role="group" aria-label="Period">
        {PRESETS.map((p) => {
          const [a, b] = p.range();
          return (
            <button key={p.key} className={chip(from === a && to === b)} aria-pressed={from === a && to === b} onClick={() => { setFrom(a); setTo(b); }}>
              {p.label}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1.5 block text-[13px] text-neutral-400">From</span>
          <input type="date" className={`${inputCls} w-auto`} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[13px] text-neutral-400">To</span>
          <input type="date" className={`${inputCls} w-auto`} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      {!validRange && <p role="alert" className="mt-3 text-sm text-red-300">Choose a start date that is on or before the end date.</p>}

      {failed.length > 0 && (
        <div role="alert" className="mt-5 rounded-xl border border-red-500/20 bg-red-950/50 px-4 py-3 text-sm text-red-300">
          <p>Could not load: {failed.map((x) => x.name).join(", ")}. These sections show zero and are left out of the downloads.</p>
          <p className="mt-1 text-xs text-red-300/80">{failed[0].name}: {failed[0].f.error}</p>
        </div>
      )}

      {/* tabs */}
      <div className="mt-6 flex flex-wrap gap-1.5" role="tablist" aria-label="Report sections">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={chip(tab === t.key)} onClick={() => setTab(t.key)}>{t.label}</button>
        ))}
      </div>

      {loading ? (
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-white/[0.03]" />)}
        </div>
      ) : (
        <>
          {/* OVERVIEW */}
          {tab === "overview" && (
            <>
              <Group title="Sales">
                <Card label="Total billed" value={money(d.billed)} hint={`${d.sales.length} bill${d.sales.length === 1 ? "" : "s"}`} />
                <Card label="Collected" value={money(d.collected)} tone="text-emerald-300" hint={`Cash ${money(d.cash)} · Bank ${money(d.bank)}`} />
                <Card label="Balance due" value={money(d.due)} tone={d.due > 0 ? "text-amber-300" : "text-white"} />
                {profitReady ? (
                  <Card label="Estimated profit" value={money(d.profit)} tone={d.profit >= 0 ? "text-emerald-300" : "text-red-300"} hint={`${margin}% margin`} />
                ) : (
                  <Card label="Estimated profit" value="-" hint="Purchase prices not available" />
                )}
              </Group>
              <Group title="Purchases">
                <Card label="Purchased" value={money(d.bought)} hint={`${d.bills.length} purchase${d.bills.length === 1 ? "" : "s"}`} />
                <Card label="Paid to vendors" value={money(d.paidVendors)} tone="text-emerald-300" hint={`${d.pays.length} payment${d.pays.length === 1 ? "" : "s"}`} />
                <Card label="Returned to vendors" value={money(d.returned)} hint={`${d.rets.length} return${d.rets.length === 1 ? "" : "s"}`} />
              </Group>
              <Group title="Transactions">
                <Card label="Income" value={money(d.income)} tone="text-emerald-300" hint={`Cash ${money(d.incomeCash)} · Bank ${money(d.incomeBank)}`} />
                <Card label="Expenses" value={money(d.expense)} tone="text-red-300" hint={`Cash ${money(d.expenseCash)} · Bank ${money(d.expenseBank)}`} />
                <Card label="Net" value={money(d.net)} tone={d.net >= 0 ? "text-emerald-300" : "text-red-300"} hint={d.net >= 0 ? "Profit for this period" : "Loss for this period"} />
              </Group>
              <Group title="Service">
                <Card label="Jobs received" value={String(d.jobs.length)} hint={`${d.openJobs} still open`} />
                <Card label="Jobs delivered" value={String(d.delivered)} />
                <Card label="Service fees" value={money(d.fees)} hint={`Advance ${money(d.advance)}`} />
                <Card label="Fees balance" value={money(d.jobBalance)} tone={d.jobBalance > 0 ? "text-amber-300" : "text-white"} />
              </Group>
              {profitReady && d.unknownCost > 0 && (
                <p className="mt-4 rounded-xl border border-amber-400/20 bg-amber-400/5 px-3.5 py-2.5 text-xs text-amber-200">
                  {d.unknownCost} sold item{d.unknownCost === 1 ? " has" : "s have"} no purchase price, so its cost is counted as ₹0 and profit may look higher than it is.
                </p>
              )}
            </>
          )}

          {/* SALES */}
          {tab === "sales" && (
            <>
              <Panel title="Top products and parts">
                <DataTable
                  key={key + "top"}
                  rows={d.topProducts}
                  rowKey={(p) => p.name}
                  empty="Nothing sold in this period."
                  cols={[
                    { head: "Product", cell: (p) => <span className="text-white">{p.name}</span> },
                    { head: "Sold", right: true, cell: (p) => <span className="text-neutral-300">{p.qty}</span> },
                    { head: "Revenue", right: true, cell: (p) => <span className="text-white">{money(r2(p.revenue))}</span> },
                    { head: "Profit", right: true, cell: (p) => <span className="text-emerald-300">{profitReady ? money(r2(p.revenue - p.cost)) : "-"}</span> },
                  ]}
                />
              </Panel>
              <Panel title="Bills in this period">
                <DataTable
                  key={key + "sales"}
                  rows={d.sales}
                  rowKey={(s) => s.id}
                  empty="No bills in this period."
                  cols={[
                    { head: "Bill", cell: (s) => <><p className="text-white">#{s.billNo}</p><p className="text-xs text-neutral-500">{dateOf(s.createdAt)}</p></> },
                    { head: "Customer", cell: (s) => <><p className="text-white">{s.customerName || "Walk-in"}</p>{s.phone && <p className="text-xs text-neutral-500">{s.phone}</p>}</> },
                    { head: "Type", cell: (s) => <span className="text-neutral-300">{s.kind === "product" ? "Product" : "Service"}</span> },
                    { head: "Total", right: true, cell: (s) => <span className="text-white">{money(saleTotal(s))}</span> },
                    { head: "Paid", right: true, cell: (s) => <span className="text-emerald-300">{money(salePaid(s))}</span> },
                    { head: "Balance", right: true, cell: (s) => { const due = saleDue(s); return <span className={due > 0 ? "text-amber-300" : "text-neutral-400"}>{due > 0 ? money(due) : "Paid"}</span>; } },
                  ]}
                />
              </Panel>
            </>
          )}

          {/* PURCHASES */}
          {tab === "purchases" && (
            <>
              <Panel title="Purchases">
                <DataTable
                  key={key + "bills"}
                  rows={d.bills}
                  rowKey={(b) => b.id}
                  empty="No purchases in this period."
                  cols={[
                    { head: "Date", cell: (b) => <span className="text-neutral-300">{shortDay(b.date)}</span> },
                    { head: "Vendor", cell: (b) => <span className="text-white">{b.vendorName}</span> },
                    { head: "Bill", cell: (b) => <span className="text-neutral-300">{b.billNo || "-"}</span> },
                    { head: "Products", cell: (b) => <span className="block max-w-[280px] truncate text-neutral-400" title={itemsText(b.items)}>{itemsText(b.items)}</span> },
                    { head: "Total", right: true, cell: (b) => <span className="text-white">{money(b.total)}</span> },
                  ]}
                />
              </Panel>
              <Panel title="Payments to vendors">
                <DataTable
                  key={key + "pays"}
                  rows={d.pays}
                  rowKey={(p) => p.id}
                  empty="No vendor payments in this period."
                  cols={[
                    { head: "Date", cell: (p) => <span className="text-neutral-300">{shortDay(p.date)}</span> },
                    { head: "Vendor", cell: (p) => <span className="text-white">{p.vendorName}</span> },
                    { head: "Bill", cell: (p) => <span className="text-neutral-300">{p.billId ? p.billNo || "(no number)" : "On account"}</span> },
                    { head: "Mode", cell: (p) => <span className="text-neutral-300">{MODE_LABEL[p.mode]}</span> },
                    { head: "Amount", right: true, cell: (p) => <span className="text-emerald-300">{money(p.amount)}</span> },
                  ]}
                />
              </Panel>
              <Panel title="Returns to vendors">
                <DataTable
                  key={key + "rets"}
                  rows={d.rets}
                  rowKey={(r) => r.id}
                  empty="No returns in this period."
                  cols={[
                    { head: "Date", cell: (r) => <span className="text-neutral-300">{shortDay(r.date)}</span> },
                    { head: "Vendor", cell: (r) => <span className="text-white">{r.vendorName}</span> },
                    { head: "Products", cell: (r) => <span className="block max-w-[280px] truncate text-neutral-400" title={itemsText(r.items)}>{itemsText(r.items)}</span> },
                    { head: "Amount", right: true, cell: (r) => <span className="text-white">{money(r.total)}</span> },
                  ]}
                />
              </Panel>
            </>
          )}

          {/* TRANSACTIONS */}
          {tab === "transactions" && (
            <Panel title="Income and expenses">
              <DataTable
                key={key + "tx"}
                rows={d.txs}
                rowKey={(t) => t.id}
                empty="No transactions in this period."
                cols={[
                  { head: "Date", cell: (t) => <span className="text-neutral-300">{shortDay(t.date)}</span> },
                  { head: "Category", cell: (t) => <span className={t.type === "income" ? "text-emerald-200" : "text-red-200"}>{t.category}</span> },
                  { head: "Note", cell: (t) => <span className="block max-w-[260px] truncate text-neutral-400" title={t.note}>{t.note || "-"}</span> },
                  { head: "Mode", cell: (t) => <span className="text-neutral-300">{MODE_LABEL[t.mode]}</span> },
                  { head: "Amount", right: true, cell: (t) => <span className={t.type === "income" ? "text-emerald-300" : "text-red-300"}>{t.type === "income" ? "+" : "-"}{money(t.amount)}</span> },
                ]}
              />
            </Panel>
          )}

          {/* SERVICE */}
          {tab === "service" && (
            <Panel title="Service entries received in this period">
              <DataTable
                key={key + "jobs"}
                rows={d.jobs}
                rowKey={(j) => j.id}
                empty="No service entries in this period."
                cols={[
                  { head: "Job", cell: (j) => <><p className="text-white">#{j.jobNo}</p><p className="text-xs text-neutral-500">{dateOf(j.createdAt)}</p></> },
                  { head: "Customer", cell: (j) => <><p className="text-white">{j.customerName}</p><p className="text-xs text-neutral-500">{j.phone}</p></> },
                  { head: "Device", cell: (j) => <><p className="text-white">{j.brand} {j.model}</p><p className="max-w-[220px] truncate text-xs text-neutral-500" title={j.complaint}>{j.complaint}</p></> },
                  { head: "Status", cell: (j) => <span className="text-neutral-300">{statusLabel(j.status)}</span> },
                  { head: "Fees", right: true, cell: (j) => <span className="text-white">{money(j.fees)}</span> },
                  { head: "Balance", right: true, cell: (j) => { const b = j.fees - j.advance; return <span className={b > 0 ? "text-amber-300" : "text-emerald-300"}>{money(b)}</span>; } },
                ]}
              />
            </Panel>
          )}
        </>
      )}
    </div>
  );
}