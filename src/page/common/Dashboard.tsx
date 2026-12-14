import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
// import { collection, doc, getDoc, getDocs, limit, query, where } from "firebase/firestore";
import { collection, doc, getDoc, getDocs, limit, query, where, type DocumentData } from "firebase/firestore";
import { auth, db } from "../../config/firebase.ts";
import { SalesService, buildCatalog, saleDue, saleTotal, type Sale } from "../../service/salesService.ts";
import {
  BillService,
  PaymentService,
  ReturnService,
  VendorService,
  type Bill,
  type PurchaseReturn,
  type Vendor,
  type VendorPayment,
} from "../../service/purchaseService.ts";
import { AdjustmentService, type StockAdjustment } from "../../service/stockService.ts";
import { TransactionService, type Transaction } from "../../service/transactionService.ts";
import { ServiceJobService, STATUS_OPTIONS, type ServiceJob, type ServiceStatus } from "../../service/serviceJobService.ts";
import { StaffService, type Staff } from "../../service/staffService.ts";

/* ---------- edit these to match your router ---------- */
const ROUTES = {
  sales: "/admin/sales",
  service: "/admin/services",
  stock: "/admin/stock",
  transactions: "/admin/transactions",
  purchases: "/admin/purchases",
  staff: "/admin/staff",
};
const ADMIN_ROLE = "admin"; // compared in lowercase against the profile's role
const LOW_STOCK = 3;

/* ---------- helpers ---------- */
const money = (n: number) => `${n < 0 ? "-" : ""}₹${Math.abs(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const pad = (n: number) => String(n).padStart(2, "0");
const toDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const sameDay = (t: number) => new Date(t).toDateString() === new Date().toDateString();
const r2 = (n: number) => Math.round(n * 100) / 100;
const statusMeta = (s: ServiceStatus) => STATUS_OPTIONS.find((o) => o.value === s) ?? STATUS_OPTIONS[0];
const CLOSED: ServiceStatus[] = ["delivered", "returned"];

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

/* who is signed in: the users document whose `uid` field matches the auth uid */
type Profile = { role: string; name: string; email: string };

function useProfile() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(
    () =>
      onAuthStateChanged(auth, async (u) => {
        if (!u) {
          setProfile(null);
          setLoading(false);
          return;
        }
        try {
          // profiles have auto IDs, with the auth uid stored in the `uid` field
          // const byField = await getDocs(query(collection(db, "users"), where("uid", "==", u.uid), limit(1)));
          // let data = byField.docs[0]?.data();

          // // fallback: profile whose document ID is the uid
          // if (!data) {
          //   const byId = await getDoc(doc(db, "users", u.uid));
          //   data = byId.data();
          // }
          const byField = await getDocs(query(collection(db, "users"), where("uid", "==", u.uid), limit(1)));
          let data: DocumentData | undefined = byField.docs[0]?.data();

          // fallback: profile whose document ID is the uid
          if (!data) {
            const byId = await getDoc(doc(db, "users", u.uid));
            data = byId.data();
          }
          console.log("DASHBOARD PROFILE:", u.uid, !!data, JSON.stringify(data));
          if (!data) setError(`No profile found for ${u.email}. Add a users document with uid "${u.uid}" and a role.`);

          const raw = data?.role ?? data?.userRole ?? data?.type ?? "";
          setProfile({
            role: String(raw).trim().toLowerCase(),
            name: String(data?.name ?? data?.displayName ?? u.displayName ?? ""),
            email: u.email ?? "",
          });
        } catch (e) {
          console.error("DASHBOARD PROFILE READ FAILED:", e);
          setError(e instanceof Error ? e.message : "Could not read your profile.");
          setProfile({ role: "", name: "", email: u.email ?? "" });
        }
        setLoading(false);
      }),
    []
  );

  return { profile, error, loading };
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

function Section({
  title, to, linkLabel, error, loading, children,
}: { title: string; to?: string; linkLabel?: string; error?: string; loading?: boolean; children: ReactNode }) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-medium text-white">{title}</h2>
        {to && <Link to={to} className="text-xs text-neutral-400 hover:text-white">{linkLabel ?? "Open"} →</Link>}
      </div>
      {error ? (
        <p role="alert" className="rounded-xl border border-red-500/20 bg-red-950/50 px-4 py-3 text-sm text-red-300">{error}</p>
      ) : loading ? (
        <div className="grid gap-3 sm:grid-cols-3" aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-white/[0.03]" />)}
        </div>
      ) : (
        children
      )}
    </section>
  );
}

function List({ title, empty, isEmpty, children }: { title: string; empty: string; isEmpty: boolean; children: ReactNode }) {
  return (
    <div className="mt-3 overflow-hidden rounded-2xl border border-white/10 bg-[#0a0d11]">
      <p className="border-b border-white/10 px-5 py-3 text-xs text-neutral-500">{title}</p>
      {isEmpty ? <p className="p-6 text-center text-sm text-neutral-500">{empty}</p> : <ul className="divide-y divide-white/5">{children}</ul>}
    </div>
  );
}

/* ---------- sales (admin, sales, sales_service) ---------- */
function SalesPanel() {
  const { data: sales, loading, error } = useFeed<Sale>((ok, err) => SalesService.subscribe(ok, err));
  const todays = sales.filter((s) => sameDay(s.createdAt));
  const billed = todays.reduce((a, s) => a + saleTotal(s), 0);
  const collected = sales.reduce((a, s) => a + s.payments.filter((p) => sameDay(p.at)).reduce((x, p) => x + p.amount, 0), 0);
  const open = sales.filter((s) => saleDue(s) > 0);
  const pending = open.reduce((a, s) => a + saleDue(s), 0);
  const recent = [...sales].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5);

  return (
    <Section title="Sales" to={ROUTES.sales} error={error} loading={loading}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card label="Billed today" value={money(billed)} hint={`${todays.length} bill${todays.length === 1 ? "" : "s"}`} />
        <Card label="Collected today" value={money(collected)} tone="text-emerald-300" />
        <Card label="Balance due" value={money(pending)} tone={pending > 0 ? "text-amber-300" : "text-white"} hint={`${open.length} open bill${open.length === 1 ? "" : "s"}`} />
      </div>
      <List title="Recent bills" empty="No sales yet." isEmpty={recent.length === 0}>
        {recent.map((s) => {
          const due = saleDue(s);
          return (
            <li key={s.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <span className="text-white">#{s.billNo} <span className="text-neutral-500">· {s.customerName || "Walk-in"}</span></span>
              <span className="text-right">
                <span className="text-white">{money(saleTotal(s))}</span>
                {due > 0 && <span className="ml-2 text-xs text-amber-300">due {money(due)}</span>}
              </span>
            </li>
          );
        })}
      </List>
    </Section>
  );
}

/* ---------- service (admin, service, sales_service) ---------- */
function ServicePanel() {
  const { data: jobs, loading, error } = useFeed<ServiceJob>((ok, err) => ServiceJobService.subscribe(ok, err));
  const open = jobs.filter((j) => !CLOSED.includes(j.status));
  const count = (s: ServiceStatus) => jobs.filter((j) => j.status === s).length;
  const oldest = [...open].sort((a, b) => a.createdAt - b.createdAt).slice(0, 5);

  return (
    <Section title="Service" to={ROUTES.service} error={error} loading={loading}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card label="Open jobs" value={String(open.length)} />
        <Card label="Ready for pickup" value={String(count("ready"))} tone="text-emerald-300" />
        <Card label="Waiting for parts" value={String(count("waiting_parts"))} tone={count("waiting_parts") > 0 ? "text-amber-300" : "text-white"} />
      </div>
      <List title="Oldest open jobs" empty="No open jobs." isEmpty={oldest.length === 0}>
        {oldest.map((j) => {
          const meta = statusMeta(j.status);
          return (
            <li key={j.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <span className="min-w-0 truncate text-white">#{j.jobNo} <span className="text-neutral-500">· {j.customerName} · {j.brand} {j.model}</span></span>
              <span className={`shrink-0 rounded-full border border-white/10 px-2.5 py-0.5 text-xs ${meta.style}`}>{meta.label}</span>
            </li>
          );
        })}
      </List>
    </Section>
  );
}

/* ---------- low stock (admin, sales, sales_service) ---------- */
function StockPanel() {
  const bills = useFeed<Bill>((ok, err) => BillService.subscribe(ok, err));
  const returns = useFeed<PurchaseReturn>((ok, err) => ReturnService.subscribe(ok, err));
  const sales = useFeed<Sale>((ok, err) => SalesService.subscribe(ok, err));
  const adj = useFeed<StockAdjustment>((ok, err) => AdjustmentService.subscribe(ok, err));

  const catalog = useMemo(
    () => buildCatalog(bills.data, returns.data, sales.data, adj.data),
    [bills.data, returns.data, sales.data, adj.data]
  );
  const attention = catalog.filter((p) => p.stock <= LOW_STOCK).sort((a, b) => a.stock - b.stock);
  const out = attention.filter((p) => p.stock <= 0).length;
  const error = bills.error || returns.error || sales.error || adj.error;
  const loading = bills.loading || returns.loading || sales.loading || adj.loading;

  return (
    <Section title="Stock" to={ROUTES.stock} error={error} loading={loading}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card label="Products" value={String(catalog.length)} />
        <Card label="Low stock" value={String(attention.length - out)} tone={attention.length - out > 0 ? "text-amber-300" : "text-white"} hint={`${LOW_STOCK} or fewer left`} />
        <Card label="Out of stock" value={String(out)} tone={out > 0 ? "text-red-300" : "text-white"} />
      </div>
      <List title="Needs attention" empty="Everything is well stocked." isEmpty={attention.length === 0}>
        {attention.slice(0, 6).map((p) => (
          <li key={p.key} className="flex items-center justify-between px-5 py-3 text-sm">
            <span className="text-white">{p.name}</span>
            <span className={p.stock <= 0 ? "text-red-300" : "text-amber-300"}>{p.stock <= 0 ? "Out of stock" : `${p.stock} left`}</span>
          </li>
        ))}
      </List>
    </Section>
  );
}

/* ---------- admin only: money ---------- */
function MoneyPanel() {
  const { data: all, loading, error } = useFeed<Transaction>((ok, err) => TransactionService.subscribe(ok, err));
  const today = toDay(new Date());
  const sum = (list: Transaction[], type: "income" | "expense", mode?: "cash" | "bank") =>
    list.filter((t) => t.type === type && (!mode || t.mode === mode)).reduce((a, t) => a + t.amount, 0);
  const todays = all.filter((t) => t.date === today);
  const income = sum(todays, "income");
  const expense = sum(todays, "expense");
  const cash = sum(all, "income", "cash") - sum(all, "expense", "cash");
  const bank = sum(all, "income", "bank") - sum(all, "expense", "bank");

  return (
    <Section title="Money" to={ROUTES.transactions} error={error} loading={loading}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card label="Income today" value={money(income)} tone="text-emerald-300" />
        <Card label="Expenses today" value={money(expense)} tone="text-red-300" />
        <Card label="Cash in hand" value={money(cash)} />
        <Card label="Bank balance" value={money(bank)} />
      </div>
    </Section>
  );
}

/* ---------- admin only: what you owe vendors ---------- */
function PayablePanel() {
  const vendors = useFeed<Vendor>((ok, err) => VendorService.subscribe(ok, err));
  const bills = useFeed<Bill>((ok, err) => BillService.subscribe(ok, err));
  const pays = useFeed<VendorPayment>((ok, err) => PaymentService.subscribe(ok, err));
  const rets = useFeed<PurchaseReturn>((ok, err) => ReturnService.subscribe(ok, err));

  const owing = useMemo(() => {
    const m = new Map<string, { name: string; balance: number }>();
    for (const v of vendors.data) m.set(v.id, { name: v.name, balance: v.openingBalance });
    for (const b of bills.data) { const s = m.get(b.vendorId); if (s) s.balance += b.total; }
    for (const p of pays.data) { const s = m.get(p.vendorId); if (s) s.balance -= p.amount; }
    for (const r of rets.data) { const s = m.get(r.vendorId); if (s) s.balance -= r.total; }
    return [...m.entries()]
      .map(([id, s]) => ({ id, name: s.name, balance: r2(s.balance) }))
      .filter((s) => s.balance > 0)
      .sort((a, b) => b.balance - a.balance);
  }, [vendors.data, bills.data, pays.data, rets.data]);

  const error = vendors.error || bills.error || pays.error || rets.error;
  const loading = vendors.loading || bills.loading || pays.loading || rets.loading;
  const total = r2(owing.reduce((a, s) => a + s.balance, 0));
  const monthKey = toDay(new Date()).slice(0, 7);
  const monthBought = bills.data.filter((b) => b.date.startsWith(monthKey)).reduce((a, b) => a + b.total, 0);

  return (
    <Section title="Purchases" to={ROUTES.purchases} error={error} loading={loading}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card label="Payable to vendors" value={money(total)} tone={total > 0 ? "text-amber-300" : "text-white"} hint={`${owing.length} vendor${owing.length === 1 ? "" : "s"} with dues`} />
        <Card label="Purchases this month" value={money(r2(monthBought))} />
      </div>
      <List title="Biggest dues" empty="No dues. All vendors are settled." isEmpty={owing.length === 0}>
        {owing.slice(0, 5).map((s) => (
          <li key={s.id} className="flex items-center justify-between px-5 py-3 text-sm">
            <span className="text-white">{s.name}</span>
            <span className="text-amber-300">{money(s.balance)}</span>
          </li>
        ))}
      </List>
    </Section>
  );
}

/* ---------- admin only: staff ---------- */
function StaffPanel() {
  const { data: staff, loading, error } = useFeed<Staff>((ok, err) => StaffService.subscribe(ok, err));
  const active = staff.filter((s) => s.active).length;
  const blocked = staff.length - active;

  return (
    <Section title="Staff" to={ROUTES.staff} linkLabel="Manage" error={error} loading={loading}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card label="Total staff" value={String(staff.length)} />
        <Card label="Active" value={String(active)} tone="text-emerald-300" />
        <Card label="Blocked" value={String(blocked)} tone={blocked > 0 ? "text-red-300" : "text-white"} />
      </div>
    </Section>
  );
}

/* ---------- page ---------- */
const Dashboard = () => {
  const { profile, error, loading } = useProfile();

  if (loading) {
    return (
      <div className="space-y-3" aria-busy="true">
        {[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-white/[0.03]" />)}
      </div>
    );
  }

  const role = profile?.role ?? "";
  const isAdmin = role === ADMIN_ROLE;
  const canSales = isAdmin || role === "sales" || role === "sales_service";
  const canService = isAdmin || role === "service" || role === "sales_service";
  const hasRole = canSales || canService;

  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const first = profile?.name ? profile.name.split(" ")[0] : profile?.email ?? "";

  return (
    <div>
      <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">{greet}{first ? `, ${first}` : ""}</h1>
      <p className="mt-1.5 text-sm text-neutral-500">
        {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}
      </p>

      {error && (
        <p role="alert" className="mt-6 rounded-xl border border-red-500/20 bg-red-950/50 px-4 py-3 text-sm text-red-300">
          Could not load your profile: {error}
        </p>
      )}

      {isAdmin && <MoneyPanel />}
      {canSales && <SalesPanel />}
      {canService && <ServicePanel />}
      {canSales && <StockPanel />}
      {isAdmin && <PayablePanel />}
      {isAdmin && <StaffPanel />}

      {!hasRole && !error && (
        <p className="mt-8 rounded-xl border border-white/10 bg-[#0a0d11] p-6 text-center text-sm text-neutral-500">
          Your account has no role yet. Ask the admin to assign one.
        </p>
      )}
    </div>
  );
};

export default Dashboard;