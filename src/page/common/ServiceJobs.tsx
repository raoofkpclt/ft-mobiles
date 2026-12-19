import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  DEVICE_TYPES,
  STATUS_OPTIONS,
  ServiceJobService,
  type JobInput,
  type LockType,
  type ServiceJob,
  type ServiceStatus,
} from "../../service/serviceJobService";
import Logo from "../../components/Logo";
import { LOGO_HORIZONTAL_SVG, LOGO_ICON_SVG } from "../../assets/logoSvg";

/* ---------- shop details shown on the printed receipt: edit these ---------- */
const SHOP = {
  name: "FT MOBILES",
  address: "Shop address, Kozhikode",
  phone: "+91 9143135161",
  terms: [
    "Collect the device within 30 days of the ready notice. We are not responsible for devices left after that.",
    "Data may be lost during repair. Please keep your own backup.",
    "Advance and service charges are not refundable once parts are ordered.",
    "Bring this slip when collecting the device.",
  ],
};

/* ---------- helpers ---------- */
const messageOf = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");
const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const dateOf = (t: number) => new Date(t).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const statusMeta = (s: ServiceStatus) => STATUS_OPTIONS.find((o) => o.value === s) ?? STATUS_OPTIONS[0];
const LOCK_LABEL: Record<LockType, string> = { none: "No lock", pin: "PIN", password: "Password", pattern: "Pattern" };
const CLOSED: ServiceStatus[] = ["delivered", "returned"];
/* statuses shown as quick filters (delivered / returned are reachable through "All") */
const QUICK_STATUSES: ServiceStatus[] = ["received", "diagnosing", "waiting_parts", "in_repair", "ready"];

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

/* ---------- print receipt (hidden iframe, so no popup blocker) ---------- */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function printReceipt(j: ServiceJob) {
  const balance = j.fees - j.advance;
  const lock = j.lockType === "none" ? "No lock" : `${LOCK_LABEL[j.lockType]} given`; // the PIN / password itself is never printed
  const row = (k: string, v: string) => `<tr><td class="k">${k}</td><td>${esc(v) || "-"}</td></tr>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Service #${j.jobNo}</title>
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
  td { padding: 4px 0; vertical-align: top; border-bottom: 1px dotted #bbb; }
  td.k { width: 34%; color: #555; }
  .money { margin-top: 10px; }
  .money td { font-size: 14px; }
  .money tr:last-child td { font-weight: 700; border-bottom: 2px solid #111; }
  .terms { margin-top: 12px; font-size: 11px; color: #444; padding-left: 16px; }
  .sign { display: flex; justify-content: space-between; margin-top: 36px; font-size: 12px; }
  .sign span { border-top: 1px solid #111; padding-top: 4px; min-width: 120px; text-align: center; }
</style></head><body>
  <div class="wm" aria-hidden="true">${LOGO_ICON_SVG}</div>
  <div class="head">
    <div class="brand" role="img" aria-label="${esc(SHOP.name)}">${LOGO_HORIZONTAL_SVG}</div>
    <div class="shop"><p>${esc(SHOP.address)}</p><p>${esc(SHOP.phone)}</p></div>
  </div>
  <div class="meta"><span>Service receipt #${j.jobNo}</span><span>${dateOf(j.createdAt)}</span></div>
  <table>
    ${row("Customer", j.customerName)}${row("Phone", j.phone)}${row("Place", j.place)}
    ${row("Device", `${j.deviceType} - ${j.brand} ${j.model}`.trim())}
    ${row("Complaint", j.complaint)}${row("Remarks", j.remarks)}
    ${row("Screen lock", lock)}${row("Charger", j.charger ? "Received with device" : "Not received")}
  </table>
  <table class="money">
    <tr><td class="k">Service fees</td><td>${money(j.fees)}</td></tr>
    <tr><td class="k">Advance paid</td><td>${money(j.advance)}</td></tr>
    <tr><td class="k">Balance</td><td>${money(balance)}</td></tr>
  </table>
  <ol class="terms">${SHOP.terms.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>
  <div class="sign"><span>Customer signature</span><span>Authorised signature</span></div>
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

/* ---------- 3x3 pattern pad: tap the dots in the order of the customer's pattern ---------- */
function PatternPad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const seq = value ? value.split("-").map(Number) : [];
  const tap = (n: number) => !seq.includes(n) && onChange([...seq, n].join("-"));
  return (
    <div className="flex items-center gap-4">
      <div className="grid w-fit grid-cols-3 gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
          const idx = seq.indexOf(n);
          return (
            <button
              key={n}
              type="button"
              aria-label={`Dot ${n}`}
              onClick={() => tap(n)}
              className={`grid h-9 w-9 place-items-center rounded-full border text-xs transition ${idx >= 0 ? "border-sky-300/70 bg-sky-300/20 text-white" : "border-white/15 text-transparent hover:border-white/40"}`}
            >
              {idx >= 0 ? idx + 1 : "."}
            </button>
          );
        })}
      </div>
      <div className="text-xs text-neutral-500">
        <p>{seq.length ? `Order: ${value}` : "Tap the dots in order."}</p>
        <button type="button" className={`${btnGhost} mt-2`} onClick={() => onChange("")}>Clear</button>
      </div>
    </div>
  );
}

/* ---------- create / edit form ---------- */
function JobForm({
  job,
  brands,
  onClose,
  onDone,
}: {
  job: ServiceJob | null;
  brands: string[];
  onClose: () => void;
  onDone: (msg: string, printJob?: ServiceJob) => void;
}) {
  const editing = !!job;
  const [customerName, setCustomerName] = useState(job?.customerName ?? "");
  const [phone, setPhone] = useState(job?.phone ?? "");
  const [place, setPlace] = useState(job?.place ?? "");
  const [deviceType, setDeviceType] = useState(job?.deviceType ?? "Mobile");
  const [brand, setBrand] = useState(job?.brand ?? "");
  const [addingBrand, setAddingBrand] = useState(false);
  const [newBrand, setNewBrand] = useState("");
  const [model, setModel] = useState(job?.model ?? "");
  const [complaint, setComplaint] = useState(job?.complaint ?? "");
  const [remarks, setRemarks] = useState(job?.remarks ?? "");
  const [lockType, setLockType] = useState<LockType>(job?.lockType ?? "none");
  const [lockValue, setLockValue] = useState(job?.lockValue ?? "");
  const [charger, setCharger] = useState(job?.charger ?? false);
  const [fees, setFees] = useState(job ? String(job.fees) : "");
  const [advance, setAdvance] = useState(job ? String(job.advance) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const firstRef = useRef<HTMLInputElement>(null);
  useEffect(() => firstRef.current?.focus(), []);

  const feesN = Number(fees) || 0;
  const advN = Number(advance) || 0;

  const confirmBrand = async () => {
    const name = newBrand.trim();
    if (!name) return;
    try {
      await ServiceJobService.addBrand(name);
      setBrand(name);
      setNewBrand("");
      setAddingBrand(false);
    } catch (e) {
      setError(messageOf(e));
    }
  };

  const save = async (andPrint: boolean) => {
    if (busy) return;
    if (!customerName.trim()) return setError("Enter the customer's name.");
    if (phone.replace(/\D/g, "").length < 10) return setError("Enter a valid phone number.");
    if (!brand) return setError("Choose the brand, or add a new one.");
    if (!model.trim()) return setError("Enter the model.");
    if (!complaint.trim()) return setError("Enter the complaint.");
    if (lockType !== "none" && !lockValue.trim()) return setError(`Enter the ${LOCK_LABEL[lockType].toLowerCase()}, or choose "No lock".`);
    if (feesN < 0 || advN < 0) return setError("Amounts can't be negative.");
    if (advN > feesN) return setError("Advance can't be more than the fees. Enter the fees first.");
    setError("");
    setBusy(true);
    const input: JobInput = { customerName, phone, place, deviceType, brand, model, complaint, remarks, lockType, lockValue, charger, fees: feesN, advance: advN };
    try {
      if (job) {
        await ServiceJobService.update(job.id, input);
        onDone("Changes saved.", andPrint ? { ...job, ...input } : undefined);
      } else {
        const created = await ServiceJobService.create(input);
        onDone(`Entry #${created.jobNo} saved.`, andPrint ? created : undefined);
      }
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => { e.preventDefault(); void save(false); };

  return (
    <Modal title={editing ? `Edit entry #${job!.jobNo}` : "New service entry"} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-5">
        {/* customer */}
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block">
            <span className={labelCls}>Customer name</span>
            <input ref={firstRef} className={inputCls} value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="e.g. Anu Mathew" />
          </label>
          <label className="block">
            <span className={labelCls}>Phone</span>
            <input type="tel" className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" />
          </label>
          <label className="block">
            <span className={labelCls}>Place</span>
            <input className={inputCls} value={place} onChange={(e) => setPlace(e.target.value)} placeholder="e.g. Feroke" />
          </label>
        </div>

        {/* device */}
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block">
            <span className={labelCls}>Device</span>
            <select className={inputCls} value={deviceType} onChange={(e) => setDeviceType(e.target.value)}>
              {DEVICE_TYPES.map((d) => <option key={d} value={d} className="bg-[#0a0d11]">{d}</option>)}
            </select>
          </label>
          <label className="block">
            <span className={labelCls}>Brand</span>
            <select
              className={inputCls}
              value={addingBrand ? "__new" : brand}
              onChange={(e) => (e.target.value === "__new" ? setAddingBrand(true) : (setAddingBrand(false), setBrand(e.target.value)))}
            >
              <option value="" className="bg-[#0a0d11]">Select brand</option>
              {brands.map((b) => <option key={b} value={b} className="bg-[#0a0d11]">{b}</option>)}
              {brand && !brands.includes(brand) && <option value={brand} className="bg-[#0a0d11]">{brand}</option>}
              <option value="__new" className="bg-[#0a0d11]">+ Add new brand</option>
            </select>
          </label>
          <label className="block">
            <span className={labelCls}>Model</span>
            <input className={inputCls} value={model} onChange={(e) => setModel(e.target.value)} placeholder="e.g. Galaxy A14" />
          </label>
        </div>

        {addingBrand && (
          <div className="flex gap-2">
            <input
              className={inputCls}
              value={newBrand}
              onChange={(e) => setNewBrand(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void confirmBrand(); } }}
              placeholder="New brand name"
              aria-label="New brand name"
            />
            <button type="button" className={btnGhost} onClick={confirmBrand}>Add brand</button>
          </div>
        )}

        <label className="block">
          <span className={labelCls}>Complaint</span>
          <textarea className={`${inputCls} min-h-[72px] resize-y`} value={complaint} onChange={(e) => setComplaint(e.target.value)} placeholder="e.g. Display broken, not charging" />
        </label>
        <label className="block">
          <span className={labelCls}>Remarks <span className="text-neutral-600">(scratches, condition, accessories)</span></span>
          <textarea className={`${inputCls} min-h-[56px] resize-y`} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="e.g. Back cover cracked, SIM and memory card removed" />
        </label>

        {/* lock + charger */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <span className={labelCls}>Screen lock</span>
            <div role="radiogroup" aria-label="Screen lock" className="flex flex-wrap gap-2">
              {(Object.keys(LOCK_LABEL) as LockType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={lockType === t}
                  onClick={() => { setLockType(t); setLockValue(""); }}
                  className={`rounded-full border px-3.5 py-1.5 text-xs transition ${lockType === t ? "border-sky-300/60 bg-sky-300/10 text-white" : "border-white/10 text-neutral-400 hover:border-white/25"}`}
                >
                  {LOCK_LABEL[t]}
                </button>
              ))}
            </div>
            <div className="mt-3">
              {(lockType === "pin" || lockType === "password") && (
                <input
                  className={inputCls}
                  inputMode={lockType === "pin" ? "numeric" : "text"}
                  value={lockValue}
                  onChange={(e) => setLockValue(e.target.value)}
                  placeholder={lockType === "pin" ? "PIN" : "Password"}
                  autoComplete="off"
                  aria-label={LOCK_LABEL[lockType]}
                />
              )}
              {lockType === "pattern" && <PatternPad value={lockValue} onChange={setLockValue} />}
            </div>
          </div>

          <label className="flex items-start gap-3 self-start rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3">
            <input type="checkbox" checked={charger} onChange={(e) => setCharger(e.target.checked)} className="mt-0.5 h-4 w-4 accent-sky-400" />
            <span>
              <span className="block text-sm text-white">Charger received</span>
              <span className="block text-xs text-neutral-500">Tick if the customer left the charger.</span>
            </span>
          </label>
        </div>

        {/* money */}
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block">
            <span className={labelCls}>Fees (₹)</span>
            <input type="number" min="0" inputMode="numeric" className={inputCls} value={fees} onChange={(e) => setFees(e.target.value)} placeholder="0" />
          </label>
          <label className="block">
            <span className={labelCls}>Advance (₹)</span>
            <input type="number" min="0" inputMode="numeric" className={inputCls} value={advance} onChange={(e) => setAdvance(e.target.value)} placeholder="0" />
          </label>
          <div>
            <span className={labelCls}>Balance</span>
            <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3.5 py-2.5 text-sm text-white">{money(feesN - advN)}</div>
          </div>
        </div>

        {error && <div role="alert" className="rounded-xl border border-red-500/20 bg-red-950/50 px-3.5 py-2.5 text-sm text-red-300">{error}</div>}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm text-neutral-400 hover:text-white">Cancel</button>
          <button type="submit" disabled={busy} className="rounded-xl border border-white/20 px-5 py-2.5 text-sm text-white transition hover:bg-white/10 disabled:cursor-wait disabled:opacity-70">
            {busy ? "Saving…" : editing ? "Save changes" : "Save entry"}
          </button>
          <button type="button" disabled={busy} onClick={() => void save(true)} className="rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-neutral-950 transition hover:bg-neutral-200 disabled:cursor-wait disabled:opacity-70">
            {editing ? "Save and print" : "Save and print receipt"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------- page ---------- */
type Filter = "all" | "open" | ServiceStatus;

export default function ServiceManagement() {
  const [jobs, setJobs] = useState<ServiceJob[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("open");
  const [form, setForm] = useState<{ job: ServiceJob | null } | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(
    () =>
      ServiceJobService.subscribe(
        (list) => { setJobs(list); setLoading(false); setLoadError(""); },
        (e) => { setLoadError(e.message); setLoading(false); }
      ),
    []
  );
  useEffect(() => ServiceJobService.subscribeBrands(setBrands), []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  /* back to page 1 whenever the search, filter or page size changes */
  useEffect(() => { setPage(1); }, [search, filter, pageSize]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((j) => {
      const inFilter = filter === "all" || (filter === "open" ? !CLOSED.includes(j.status) : j.status === filter);
      const hit =
        !q ||
        String(j.jobNo).includes(q) ||
        j.customerName.toLowerCase().includes(q) ||
        j.phone.includes(q) ||
        `${j.brand} ${j.model}`.toLowerCase().includes(q);
      return inFilter && hit;
    });
  }, [jobs, search, filter]);

  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  const safePage = Math.min(page, totalPages); // stays valid if the list shrinks
  const startIdx = (safePage - 1) * pageSize;
  const paged = visible.slice(startIdx, startIdx + pageSize);

  const countOf = (s: ServiceStatus) => jobs.filter((j) => j.status === s).length;
  const chips: { key: Filter; label: string; count: number }[] = [
    { key: "open", label: "Open", count: jobs.filter((j) => !CLOSED.includes(j.status)).length },
    ...QUICK_STATUSES.map((s) => ({ key: s as Filter, label: statusMeta(s).label, count: countOf(s) })),
    { key: "all", label: "All", count: jobs.length },
  ];

  const changeStatus = async (j: ServiceJob, status: ServiceStatus) => {
    try {
      await ServiceJobService.setStatus(j.id, status);
      setToast({ ok: true, text: `#${j.jobNo} marked ${statusMeta(status).label.toLowerCase()}.` });
    } catch (e) {
      setToast({ ok: false, text: messageOf(e) });
    }
  };

  const done = (text: string, printJob?: ServiceJob) => {
    setForm(null);
    setToast({ ok: true, text });
    if (printJob) printReceipt(printJob);
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">Service entries</h1>
          <p className="mt-1.5 text-sm text-neutral-500">Log devices, update repair status and print the customer receipt.</p>
        </div>
        <button onClick={() => setForm({ job: null })} className="rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-neutral-950 shadow-[0_10px_30px_-10px_rgba(255,255,255,0.35)] transition hover:bg-neutral-200">
          + New entry
        </button>
      </div>

      {toast && (
        <div role="status" className={`mt-5 rounded-xl border px-4 py-2.5 text-sm ${toast.ok ? "border-emerald-500/20 bg-emerald-950/50 text-emerald-300" : "border-red-500/20 bg-red-950/50 text-red-300"}`}>
          {toast.text}
        </div>
      )}

      <div className="mt-6 space-y-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search job number, name, phone or model"
          aria-label="Search service entries"
          className={`${inputCls} max-w-sm`}
        />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
          {chips.map((c) => (
            <button
              key={c.key}
              onClick={() => setFilter(c.key)}
              aria-pressed={filter === c.key}
              className={`rounded-full border px-3.5 py-1.5 text-xs transition ${filter === c.key ? "border-white/40 bg-white/10 text-white" : "border-white/10 text-neutral-400 hover:border-white/25"}`}
            >
              {c.label} <span className="text-neutral-500">{c.count}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 overflow-hidden rounded-2xl border border-white/10 bg-[#0a0d11]">
        {loadError ? (
          <p role="alert" className="p-8 text-center text-sm text-red-300">{loadError}</p>
        ) : loading ? (
          <div className="space-y-px" aria-busy="true">
            {[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse bg-white/[0.03]" />)}
          </div>
        ) : visible.length === 0 ? (
          <Empty>{jobs.length === 0 ? "No service entries yet. Add the first device." : "No entries match your search or filter."}</Empty>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="border-b border-white/10 text-xs text-neutral-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Job</th>
                    <th className="px-5 py-3 font-medium">Customer</th>
                    <th className="px-5 py-3 font-medium">Device and complaint</th>
                    <th className="px-5 py-3 font-medium">Amount</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {paged.map((j) => {
                    const meta = statusMeta(j.status);
                    const balance = j.fees - j.advance;
                    return (
                      <tr key={j.id}>
                        <td className="px-5 py-3.5 align-top">
                          <p className="text-white">#{j.jobNo}</p>
                          <p className="text-xs text-neutral-500">{dateOf(j.createdAt)}</p>
                        </td>
                        <td className="px-5 py-3.5 align-top">
                          <p className="text-white">{j.customerName}</p>
                          <p className="text-xs text-neutral-500">{j.phone}{j.place && `, ${j.place}`}</p>
                        </td>
                        <td className="max-w-[260px] px-5 py-3.5 align-top">
                          <p className="text-white">{j.brand} {j.model} <span className="text-xs text-neutral-500">({j.deviceType})</span></p>
                          <p className="truncate text-xs text-neutral-500" title={j.complaint}>{j.complaint}</p>
                        </td>
                        <td className="px-5 py-3.5 align-top text-xs text-neutral-400">
                          <p className="text-sm text-white">{money(j.fees)}</p>
                          <p>Advance {money(j.advance)}</p>
                          <p className={balance > 0 ? "text-amber-300" : "text-emerald-300"}>Balance {money(balance)}</p>
                        </td>
                        <td className="px-5 py-3.5 align-top">
                          <select
                            aria-label={`Status for job ${j.jobNo}`}
                            value={j.status}
                            onChange={(e) => void changeStatus(j, e.target.value as ServiceStatus)}
                            className={`cursor-pointer rounded-full border border-white/10 px-2.5 py-1 text-xs outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300 ${meta.style}`}
                          >
                            {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value} className="bg-[#0a0d11] text-white">{o.label}</option>)}
                          </select>
                        </td>
                        <td className="px-5 py-3.5 align-top">
                          <div className="flex justify-end gap-1.5">
                            <button className={btnGhost} onClick={() => printReceipt(j)}>Print</button>
                            <button className={btnGhost} onClick={() => setForm({ job: j })}>Edit</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* pagination bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-3 text-xs text-neutral-400">
              <div className="flex flex-wrap items-center gap-4">
                <span>
                  Showing {startIdx + 1}–{Math.min(startIdx + pageSize, visible.length)} of {visible.length}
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

      {form && <JobForm job={form.job} brands={brands} onClose={() => setForm(null)} onDone={done} />}
    </div>
  );
}