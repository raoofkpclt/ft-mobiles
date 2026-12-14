import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query } from "firebase/firestore";
import { db } from "../config/firebase"; // same import as in purchaseService.ts

/*
  Manual stock changes: opening stock, damaged or lost items, corrections.
  Normal stock moves come from Purchases (in), purchase returns (out) and Sales (out),
  so they are not stored here.
*/

export type AdjustReason = "opening" | "found" | "correction_add" | "damaged" | "lost" | "correction_remove" | "own_use";

export const REASON_LABEL: Record<AdjustReason, string> = {
  opening: "Opening stock",
  found: "Stock found",
  correction_add: "Count correction (add)",
  damaged: "Damaged",
  lost: "Lost or stolen",
  correction_remove: "Count correction (remove)",
  own_use: "Used in shop",
};

export const ADD_REASONS: AdjustReason[] = ["opening", "found", "correction_add"];
export const REMOVE_REASONS: AdjustReason[] = ["damaged", "lost", "own_use", "correction_remove"];

export interface StockAdjustment {
  id: string;
  name: string;
  qty: number; // + adds stock, - removes stock
  reason: AdjustReason;
  cost: number; // only used for opening stock of a product you never purchased (0 otherwise)
  price: number; // same, for the selling price
  date: string; // yyyy-mm-dd
  note: string;
  createdAt: number;
}
export type AdjustmentInput = Omit<StockAdjustment, "id" | "createdAt">;

export const AdjustmentService = {
  subscribe(onData: (list: StockAdjustment[]) => void, onError: (e: Error) => void) {
    const q = query(collection(db, "stockAdjustments"), orderBy("createdAt", "desc"));
    return onSnapshot(
      q,
      (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as StockAdjustment)),
      (e) => onError(e)
    );
  },
  async add(input: AdjustmentInput) {
    return (await addDoc(collection(db, "stockAdjustments"), { ...input, createdAt: Date.now() })).id;
  },
  remove: (id: string) => deleteDoc(doc(db, "stockAdjustments", id)),
};