import { collection, deleteDoc, doc, getDoc, onSnapshot, orderBy, query, runTransaction, setDoc } from "firebase/firestore";
import { auth, db } from "../config/firebase"; // same import as in purchaseService.ts
import { INCOME_CATEGORIES, TransactionService, type PayMode } from "./transactionService";
import type { Bill, PurchaseReturn } from "./purchaseService";
import type { StockAdjustment } from "./stockService";

/*
  Sales service on Firestore, so every role (admin, sales, service, sales_service) reads and writes
  the same sales. Collection: "sales". Bill numbers come from the counter document counters/salesBills.
*/

export type { PayMode };
export type SaleKind = "product" | "service";

export interface SaleItem {
  id: string;
  name: string;
  qty: number;
  price: number;
  addedLater?: boolean; // part added after the bill was made
}

export interface Payment {
  id: string;
  amount: number;
  mode: PayMode;
  at: number;
}

export interface Sale {
  id: string;
  billNo: number;
  kind: SaleKind;
  createdAt: number;
  createdBy?: string; // uid of the person who made the bill
  customerName: string;
  phone: string;
  jobNo: string; // optional link to a service entry number
  description: string; // service: what was done
  serviceCharge: number; // service: labour / service fee
  items: SaleItem[]; // product sale: the products
  parts: SaleItem[]; // service: parts used (can be added after billing)
  payments: Payment[];
}

export type NewItem = { name: string; qty: number; price: number };

export type SaleInput = {
  kind: SaleKind;
  customerName: string;
  phone: string;
  jobNo: string;
  description: string;
  serviceCharge: number;
  items: NewItem[];
  parts: NewItem[];
  payment?: { amount: number; mode: PayMode };
};

/* ---------- totals ---------- */
const lineTotal = (l: { qty: number; price: number }) => l.qty * l.price;
export const itemsTotal = (list: { qty: number; price: number }[]) => list.reduce((a, l) => a + lineTotal(l), 0);
export const saleTotal = (s: Sale) => (s.kind === "product" ? itemsTotal(s.items) : s.serviceCharge + itemsTotal(s.parts));
export const salePaid = (s: Sale) => s.payments.reduce((a, p) => a + p.amount, 0);
export const saleDue = (s: Sale) => saleTotal(s) - salePaid(s);

/* ---------- products (come from Purchases) ----------
   bought = purchased, returned = sent back to vendor, sold = used in sales and service parts,
   adjusted = manual changes from Stock management (opening stock, damaged, corrections) */
export interface Product {
  key: string;
  name: string;
  cost: number; // latest cost price
  price: number; // latest selling price (0 if the purchase had none)
  bought: number;
  returned: number;
  sold: number;
  adjusted: number;
  stock: number;
}

export const productKey = (name: string) => name.trim().toLowerCase();

export function buildCatalog(bills: Bill[], returns: PurchaseReturn[], sales: Sale[], adjustments: StockAdjustment[] = []): Product[] {
  const map = new Map<string, Product>();
  const ordered = [...bills].sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date < b.date ? -1 : 1));
  for (const b of ordered) {
    for (const i of b.items) {
      const key = productKey(i.name);
      if (!key) continue;
      const p = map.get(key) ?? { key, name: i.name.trim(), cost: 0, price: 0, bought: 0, returned: 0, sold: 0, adjusted: 0, stock: 0 };
      p.name = i.name.trim();
      p.cost = i.rate;
      if (i.sellingPrice != null) p.price = i.sellingPrice; // newest purchase wins
      p.bought += i.qty;
      map.set(key, p);
    }
  }
  for (const r of returns) for (const i of r.items) { const p = map.get(productKey(i.name)); if (p) p.returned += i.qty; }
  for (const s of sales) for (const i of [...s.items, ...s.parts]) { const p = map.get(productKey(i.name)); if (p) p.sold += i.qty; }
  for (const a of adjustments) {
    const key = productKey(a.name);
    if (!key) continue;
    const p = map.get(key) ?? { key, name: a.name.trim(), cost: 0, price: 0, bought: 0, returned: 0, sold: 0, adjusted: 0, stock: 0 };
    if (!p.cost && a.cost > 0) p.cost = a.cost; // opening stock of a product that was never purchased
    if (!p.price && a.price > 0) p.price = a.price;
    p.adjusted += a.qty;
    map.set(key, p);
  }
  const list = [...map.values()];
  for (const p of list) p.stock = p.bought - p.returned - p.sold + p.adjusted;
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

/* ---------- storage (Firestore) ---------- */
const SALES = "sales";
const LOCAL_KEY = "shop.sales.v1"; // where the old version kept sales in each browser
const counterRef = () => doc(db, "counters", "salesBills");

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/* Firestore keeps the id as the document ID, not inside the data, and rejects undefined values */
const strip = ({ id: _id, ...rest }: Sale) =>
  Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));

const fromDoc = (id: string, d: Record<string, unknown>): Sale => {
  const s = d as Partial<Sale>;
  return {
    id,
    billNo: s.billNo ?? 0,
    kind: s.kind ?? "product",
    createdAt: s.createdAt ?? 0,
    createdBy: s.createdBy,
    customerName: s.customerName ?? "",
    phone: s.phone ?? "",
    jobNo: s.jobNo ?? "",
    description: s.description ?? "",
    serviceCharge: s.serviceCharge ?? 0,
    items: s.items ?? [],
    parts: s.parts ?? [],
    payments: s.payments ?? [],
  };
};

/* One-time move of sales saved by the old version in this browser into Firestore. */
let migration: Promise<void> | null = null;
function importLocalSales(): Promise<void> {
  if (!migration) {
    migration = (async () => {
      let local: Sale[] = [];
      try {
        local = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "[]") as Sale[];
      } catch {
        local = [];
      }
      if (!Array.isArray(local) || local.length === 0) return;

      console.log(`SALES IMPORT: moving ${local.length} sale(s) from this browser to Firestore`);
      for (const s of local) {
        const ref = doc(db, SALES, s.id);
        if (!(await getDoc(ref)).exists()) await setDoc(ref, strip(s));
      }
      // keep new bill numbers above the imported ones
      const top = local.reduce((m, s) => Math.max(m, s.billNo || 0), 0);
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(counterRef());
        const last = snap.exists() ? Number(snap.data().last) || 0 : 0;
        if (top > last) tx.set(counterRef(), { last: top });
      });
      localStorage.removeItem(LOCAL_KEY);
      console.log("SALES IMPORT: done");
    })().catch((e) => {
      console.error("SALES IMPORT FAILED:", e);
      migration = null; // try again next time
    });
  }
  return migration;
}

const withIds = (list: NewItem[], addedLater = false): SaleItem[] =>
  list.map((l) => ({ id: uid(), name: l.name.trim(), qty: l.qty, price: l.price, ...(addedLater ? { addedLater: true } : {}) }));

const pickCategory = (re: RegExp) => INCOME_CATEGORIES.find((c) => re.test(c)) ?? INCOME_CATEGORIES[0];

function describe(s: Sale) {
  const list = s.kind === "product" ? s.items : s.parts;
  const names = list.slice(0, 3).map((l) => `${l.name}${l.qty > 1 ? ` ×${l.qty}` : ""}`).join(", ");
  const more = list.length > 3 ? ` +${list.length - 3} more` : "";
  const what = s.kind === "service" ? [s.description, names].filter(Boolean).join(" · ") : names;
  return `${s.kind === "product" ? "Sale" : "Service"} bill #${s.billNo}${what ? `: ${what}${more}` : ""}`;
}

/* every payment also shows up as income in Transactions */
async function postIncome(s: Sale, amount: number, mode: PayMode): Promise<string | undefined> {
  try {
    await TransactionService.add({
      type: "income",
      amount,
      mode,
      category: s.kind === "product" ? pickCategory(/sale/i) : pickCategory(/service|repair/i),
      note: describe(s),
      date: today(),
    });
    return undefined;
  } catch (e) {
    // the payment is already saved on the bill, so don't fail; tell the caller instead
    return `Saved, but it could not be added to Transactions: ${e instanceof Error ? e.message : "unknown error"}`;
  }
}

/* read, change and save one bill in a single step, so two people never overwrite each other */
async function change(id: string, fn: (s: Sale) => Sale): Promise<Sale> {
  const ref = doc(db, SALES, id);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("This bill no longer exists.");
    const next = fn(fromDoc(snap.id, snap.data()));
    tx.set(ref, strip(next));
    return next;
  });
}

export const SalesService = {
  subscribe(onData: (list: Sale[]) => void, onError?: (e: Error) => void) {
    void importLocalSales();
    const q = query(collection(db, SALES), orderBy("createdAt", "desc"));
    return onSnapshot(
      q,
      (snap) => onData(snap.docs.map((d) => fromDoc(d.id, d.data()))),
      (e) => {
        console.error("SALES READ FAILED:", e);
        onError?.(e);
      }
    );
  },

  async create(input: SaleInput): Promise<{ sale: Sale; warning?: string }> {
    await importLocalSales(); // so a new bill number can't clash with an imported one
    const ref = doc(collection(db, SALES));
    const pay = input.payment && input.payment.amount > 0 ? input.payment : undefined;

    const sale = await runTransaction(db, async (tx) => {
      const counter = await tx.get(counterRef());
      const billNo = (counter.exists() ? Number(counter.data().last) || 0 : 0) + 1;
      const now = Date.now();
      const s: Sale = {
        id: ref.id,
        billNo,
        kind: input.kind,
        createdAt: now,
        createdBy: auth.currentUser?.uid ?? "",
        customerName: input.customerName.trim(),
        phone: input.phone.trim(),
        jobNo: input.jobNo.trim(),
        description: input.description.trim(),
        serviceCharge: input.kind === "service" ? input.serviceCharge : 0,
        items: input.kind === "product" ? withIds(input.items) : [],
        parts: input.kind === "service" ? withIds(input.parts) : [],
        payments: pay ? [{ id: uid(), amount: pay.amount, mode: pay.mode, at: now }] : [],
      };
      tx.set(counterRef(), { last: billNo });
      tx.set(ref, strip(s));
      return s;
    });

    console.log("SALE SAVED TO FIRESTORE:", ref.path, "bill", sale.billNo);
    const warning = pay ? await postIncome(sale, pay.amount, pay.mode) : undefined;
    return { sale, warning };
  },

  /* add parts to a service bill after it was made: the total goes up, the extra shows as balance */
  async addParts(id: string, parts: NewItem[]) {
    await change(id, (s) => {
      if (s.kind !== "service") throw new Error("Parts can only be added to service bills.");
      return { ...s, parts: [...s.parts, ...withIds(parts, true)] };
    });
  },

  async removePart(id: string, partId: string) {
    await change(id, (s) => ({ ...s, parts: s.parts.filter((p) => p.id !== partId) }));
  },

  async addPayment(id: string, amount: number, mode: PayMode): Promise<string | undefined> {
    const next = await change(id, (s) => {
      if (amount > saleDue(s)) throw new Error("That's more than the balance due.");
      return { ...s, payments: [...s.payments, { id: uid(), amount, mode, at: Date.now() }] };
    });
    return postIncome(next, amount, mode);
  },

  async remove(id: string) {
    await deleteDoc(doc(db, SALES, id));
  },
};