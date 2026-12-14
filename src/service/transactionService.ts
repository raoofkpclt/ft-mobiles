import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, updateDoc } from "firebase/firestore";
import { db } from "../config/firebase"; // <-- change to wherever you export your Firestore `db`

export type TxType = "income" | "expense";
export type PayMode = "cash" | "bank";

export const INCOME_CATEGORIES = ["Service", "Sales", "Other income"];
export const EXPENSE_CATEGORIES = [
  "Rent", "Salary", "Electricity", "Parts purchase", "Stock purchase",
  "Transport", "Food", "Other expense",
];

export interface Transaction {
  id: string;
  type: TxType;
  amount: number;
  mode: PayMode;
  category: string;
  note: string;
  date: string; // yyyy-mm-dd (local date)
  createdAt: number;
}

export type TransactionInput = Omit<Transaction, "id" | "createdAt">;

const col = () => collection(db, "transactions");

export const TransactionService = {
  subscribe(onData: (list: Transaction[]) => void, onError: (e: Error) => void) {
    const q = query(col(), orderBy("date", "desc"));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Transaction, "id">) }));
        list.sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : 0));
        onData(list);
      },
      (e) => onError(e)
    );
  },

//   async add(input: TransactionInput) {
//     await addDoc(col(), { ...input, createdAt: Date.now() });
//   },

  async add(input: TransactionInput) {
    const ref = await addDoc(col(), { ...input, createdAt: Date.now() });
    return ref.id;
  },

  async update(id: string, input: TransactionInput) {
    await updateDoc(doc(db, "transactions", id), { ...input });
  },

  async remove(id: string) {
    await deleteDoc(doc(db, "transactions", id));
  },
};