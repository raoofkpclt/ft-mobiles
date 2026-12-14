import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query } from "firebase/firestore";
import { auth, db } from "../config/firebase.ts";

/* ---------- accounts ---------- */
export type Operator = "vi" | "jio" | "airtel" | "forsa" | "bsnl";
export type Mode = "cash" | "bank";
export type AccountKey = Operator | Mode;

export const OPERATORS: { key: Operator; label: string }[] = [
  { key: "vi", label: "Vi" },
  { key: "jio", label: "Jio" },
  { key: "airtel", label: "Airtel" },
  { key: "forsa", label: "Forsa" },
  { key: "bsnl", label: "BSNL" },
];

export const MODES: { key: Mode; label: string }[] = [
  { key: "cash", label: "In hand" },
  { key: "bank", label: "Account" },
];

export const ACCOUNTS: { key: AccountKey; label: string }[] = [...OPERATORS, ...MODES];

export const accountLabel = (k: AccountKey | null | undefined) =>
  ACCOUNTS.find((a) => a.key === k)?.label ?? "";

/* ---------- entries ---------- */
// sale     recharge done for a customer: operator balance goes down, money comes into cash/bank
// topup    balance bought for an operator: operator balance goes up, money goes out of cash/bank
// expense  money out of cash/bank
// income   other money into cash/bank
// transfer money moved between cash and bank (`mode` is the source)
// adjust   tally correction on one account (amount can be negative)
export type EntryType = "sale" | "topup" | "expense" | "income" | "transfer" | "adjust";

export interface RechargeEntry {
  id: string;
  date: string; // YYYY-MM-DD
  type: EntryType;
  account: AccountKey | null;
  mode: Mode | null;
  amount: number;
  commission: number; // only used by sale: operator balance drops by (amount - commission)
  note: string;
  createdAt: number;
  createdBy: string;
}

export type NewEntry = Omit<RechargeEntry, "id" | "createdAt" | "createdBy">;

/* how one entry moves each account's balance */
export function effects(e: RechargeEntry): Partial<Record<AccountKey, number>> {
  const out: Partial<Record<AccountKey, number>> = {};
  const add = (k: AccountKey | null | undefined, v: number) => {
    if (k) out[k] = (out[k] ?? 0) + v;
  };
  const mode: Mode = e.mode ?? "cash";
  const other: Mode = mode === "cash" ? "bank" : "cash";

  switch (e.type) {
    case "sale":
      add(e.account, -(e.amount - (e.commission || 0)));
      add(mode, e.amount);
      break;
    case "topup":
      add(e.account, e.amount);
      add(mode, -e.amount);
      break;
    case "expense":
      add(mode, -e.amount);
      break;
    case "income":
      add(mode, e.amount);
      break;
    case "transfer":
      add(mode, -e.amount);
      add(other, e.amount);
      break;
    case "adjust":
      add(e.account, e.amount);
      break;
  }
  return out;
}

const COL = "recharge_entries";

export const RechargeService = {
  subscribe(ok: (list: RechargeEntry[]) => void, err: (e: Error) => void) {
    const q = query(collection(db, COL), orderBy("createdAt", "asc"));
    return onSnapshot(
      q,
      (snap) => ok(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RechargeEntry, "id">) }))),
      (e) => err(e)
    );
  },

  async add(entry: NewEntry) {
    await addDoc(collection(db, COL), {
      ...entry,
      createdAt: Date.now(),
      createdBy: auth.currentUser?.email ?? "",
    });
  },

  async remove(id: string) {
    await deleteDoc(doc(db, COL, id));
  },
};