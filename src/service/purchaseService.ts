import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, updateDoc } from "firebase/firestore";
import { db } from "../config/firebase"; // same import as in transactionService.ts
import { TransactionService, type PayMode } from "./transactionService";

export interface Vendor {
  id: string;
  name: string;
  phone: string;
  place: string;
  openingBalance: number; // amount already owed to the vendor before using this app
  note: string;
  createdAt: number;
}
export type VendorInput = Omit<Vendor, "id" | "createdAt">;

export interface LineItem {
  name: string;
  qty: number;
  rate: number; // cost price: what you pay the vendor
  sellingPrice?: number; // what you sell it for (set on purchase bills, not on returns)
  amount: number; // qty x rate
}

export interface Bill {
  id: string;
  vendorId: string;
  vendorName: string;
  billNo: string;
  date: string; // yyyy-mm-dd
  items: LineItem[];
  total: number;
  note: string;
  createdAt: number;
}
export type BillInput = Omit<Bill, "id" | "createdAt">;

export interface VendorPayment {
  id: string;
  vendorId: string;
  vendorName: string;
  billId: string | null;
  billNo: string;
  amount: number;
  mode: PayMode;
  date: string;
  note: string;
  txId: string | null; // the matching expense in Transactions, if one was recorded
  createdAt: number;
}
export type PaymentInput = Omit<VendorPayment, "id" | "createdAt" | "txId">;

export interface PurchaseReturn {
  id: string;
  vendorId: string;
  vendorName: string;
  billId: string | null;
  billNo: string;
  date: string;
  items: LineItem[];
  total: number;
  note: string;
  createdAt: number;
}
export type ReturnInput = Omit<PurchaseReturn, "id" | "createdAt">;

/* ---------- small Firestore helpers ---------- */
function listen<T>(name: string, onData: (list: T[]) => void, onError: (e: Error) => void) {
  const q = query(collection(db, name), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T)),
    (e) => onError(e)
  );
}
const add = async (name: string, data: object) =>
  (await addDoc(collection(db, name), { ...data, createdAt: Date.now() })).id;
const patch = (name: string, id: string, data: object) => updateDoc(doc(db, name, id), { ...data });
const del = (name: string, id: string) => deleteDoc(doc(db, name, id));

type Sub<T> = (onData: (list: T[]) => void, onError: (e: Error) => void) => () => void;

/* ---------- vendors ---------- */
export const VendorService = {
  subscribe: ((a, b) => listen<Vendor>("vendors", a, b)) as Sub<Vendor>,
  add: (i: VendorInput) => add("vendors", i),
  update: (id: string, i: VendorInput) => patch("vendors", id, i),
  remove: (id: string) => del("vendors", id),
};

/* ---------- purchase bills ---------- */
export const BillService = {
  subscribe: ((a, b) => listen<Bill>("purchases", a, b)) as Sub<Bill>,
  add: (i: BillInput) => add("purchases", i),
  update: (id: string, i: BillInput) => patch("purchases", id, i),
  remove: (id: string) => del("purchases", id),
};

/* ---------- payments to vendors ---------- */
export const PaymentService = {
  subscribe: ((a, b) => listen<VendorPayment>("vendorPayments", a, b)) as Sub<VendorPayment>,

  /* recordExpense: also add it to Transactions as an expense (cash or bank) */
  async add(input: PaymentInput, recordExpense: boolean) {
    let txId: string | null = null;
    if (recordExpense) {
      txId = await TransactionService.add({
        type: "expense",
        amount: input.amount,
        mode: input.mode,
        category: "Stock purchase",
        note: `Paid to ${input.vendorName}${input.billNo ? ` (bill ${input.billNo})` : ""}`,
        date: input.date,
      });
    }
    return add("vendorPayments", { ...input, txId });
  },

  async remove(p: VendorPayment) {
    await del("vendorPayments", p.id);
    if (p.txId) await TransactionService.remove(p.txId);
  },
};

/* ---------- purchase returns ---------- */
export const ReturnService = {
  subscribe: ((a, b) => listen<PurchaseReturn>("purchaseReturns", a, b)) as Sub<PurchaseReturn>,
  add: (i: ReturnInput) => add("purchaseReturns", i),
  remove: (id: string) => del("purchaseReturns", id),
};