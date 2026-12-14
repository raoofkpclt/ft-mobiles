import { FirebaseError } from "firebase/app";
import {
  Timestamp,
  arrayUnion,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  type DocumentData,
  type Unsubscribe,
} from "firebase/firestore";
import { auth, db } from "../config/firebase";

/* ---------- Types ---------- */
export type ServiceStatus =
  | "received"
  | "diagnosing"
  | "waiting_parts"
  | "in_repair"
  | "ready"
  | "delivered"
  | "returned";

export const STATUS_OPTIONS: {
  value: ServiceStatus;
  label: string;
  style: string;
}[] = [
  { value: "received", label: "Received", style: "bg-sky-400/10 text-sky-300" },
  {
    value: "diagnosing",
    label: "Checking",
    style: "bg-violet-400/10 text-violet-300",
  },
  {
    value: "waiting_parts",
    label: "Waiting for parts",
    style: "bg-amber-400/10 text-amber-300",
  },
  {
    value: "in_repair",
    label: "In repair",
    style: "bg-orange-400/10 text-orange-300",
  },
  {
    value: "ready",
    label: "Ready for pickup",
    style: "bg-emerald-400/10 text-emerald-300",
  },
  {
    value: "delivered",
    label: "Delivered",
    style: "bg-neutral-400/10 text-neutral-300",
  },
  {
    value: "returned",
    label: "Returned (not repaired)",
    style: "bg-red-400/10 text-red-300",
  },
];

export const DEVICE_TYPES = [
  "Mobile",
  "Laptop",
  "Tablet",
  "Smart watch",
  "Other",
];

export const DEFAULT_BRANDS = [
  "Samsung",
  "Apple",
  "Xiaomi",
  "Redmi",
  "Realme",
  "Oppo",
  "Vivo",
  "OnePlus",
  "Honor",
  "Motorola",
  "Nokia",
  "Lenovo",
  "HP",
  "Dell",
  "Asus",
  "Acer",
];

export type LockType = "none" | "pin" | "password" | "pattern";

export interface ServiceJob {
  id: string;
  jobNo: number;
  customerName: string;
  phone: string;
  place: string;
  deviceType: string;
  brand: string;
  model: string;
  complaint: string;
  remarks: string;
  lockType: LockType;
  lockValue: string;
  charger: boolean;
  fees: number;
  advance: number;
  status: ServiceStatus;
  createdBy: string;
  createdAt: number; // epoch ms
  updatedAt: number;
}

export type JobInput = Omit<
  ServiceJob,
  "id" | "jobNo" | "status" | "createdBy" | "createdAt" | "updatedAt"
>;

/* ---------- Helpers ---------- */
const MESSAGES: Record<string, string> = {
  "permission-denied":
    "You don't have permission to do this. Check the Firestore rules.",
  unavailable: "Service unavailable. Try again in a moment.",
  "auth/network-request-failed":
    "No connection. Check your internet and try again.",
};

function friendly(err: unknown, fallback: string): Error {
  if (err instanceof FirebaseError)
    return new Error(MESSAGES[err.code] ?? fallback);
  return new Error(fallback);
}

const ms = (v: unknown) => (v instanceof Timestamp ? v.toMillis() : Date.now()); // pending server timestamp = now

function toJob(id: string, d: DocumentData): ServiceJob {
  return {
    id,
    jobNo: d.jobNo ?? 0,
    customerName: d.customerName ?? "",
    phone: d.phone ?? "",
    place: d.place ?? "",
    deviceType: d.deviceType ?? "Mobile",
    brand: d.brand ?? "",
    model: d.model ?? "",
    complaint: d.complaint ?? "",
    remarks: d.remarks ?? "",
    lockType: d.lockType ?? "none",
    lockValue: d.lockValue ?? "",
    charger: d.charger === true,
    fees: Number(d.fees) || 0,
    advance: Number(d.advance) || 0,
    status: d.status ?? "received",
    createdBy: d.createdBy ?? "",
    createdAt: ms(d.createdAt),
    updatedAt: ms(d.updatedAt),
  };
}

const clean = (i: JobInput): JobInput => ({
  ...i,
  customerName: i.customerName.trim(),
  phone: i.phone.trim(),
  place: i.place.trim(),
  brand: i.brand.trim(),
  model: i.model.trim(),
  complaint: i.complaint.trim(),
  remarks: i.remarks.trim(),
  lockValue: i.lockType === "none" ? "" : i.lockValue.trim(),
});

const SETTINGS = () => doc(db, "settings", "service");

/* ---------- Service ---------- */
export const ServiceJobService = {
  /** Live list of all jobs, newest first. */
  subscribe(
    onData: (jobs: ServiceJob[]) => void,
    onError: (e: Error) => void,
  ): Unsubscribe {
    return onSnapshot(
      query(collection(db, "services"), orderBy("createdAt", "desc")),
      (snap) => onData(snap.docs.map((d) => toJob(d.id, d.data()))),
      (err) => onError(friendly(err, "Could not load service entries.")),
    );
  },

  /** Creates a job with the next job number (1001, 1002, ...). Returns the job so it can be printed right away. */
  async create(input: JobInput): Promise<ServiceJob> {
    const data = clean(input);
    const counterRef = doc(db, "counters", "serviceJobs");
    const ref = doc(collection(db, "services"));
    const createdBy = auth.currentUser?.email ?? "";
    try {
      const jobNo = await runTransaction(db, async (tx) => {
        const snap = await tx.get(counterRef);
        const next =
          (snap.exists() ? Number(snap.data().last) || 1000 : 1000) + 1;
        tx.set(counterRef, { last: next });
        tx.set(ref, {
          ...data,
          jobNo: next,
          status: "received",
          createdBy,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return next;
      });
      const now = Date.now();
      return {
        ...data,
        id: ref.id,
        jobNo,
        status: "received",
        createdBy,
        createdAt: now,
        updatedAt: now,
      };
    } catch (err) {
      throw friendly(err, "Could not save the service entry.");
    }
  },

  async update(id: string, input: JobInput): Promise<void> {
    try {
      await updateDoc(doc(db, "services", id), {
        ...clean(input),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      throw friendly(err, "Could not save changes.");
    }
  },

  async setStatus(id: string, status: ServiceStatus): Promise<void> {
    try {
      await updateDoc(doc(db, "services", id), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      throw friendly(err, "Could not change the status.");
    }
  },

  /** Brand list = built-in list + brands added by staff (shared in Firestore). */
  subscribeBrands(onData: (brands: string[]) => void): Unsubscribe {
    const merge = (extra: string[]) => {
      const seen = new Set<string>();
      return [...DEFAULT_BRANDS, ...extra].filter((b) => {
        const k = b.toLowerCase();
        return seen.has(k) ? false : (seen.add(k), true);
      });
    };
    onData(DEFAULT_BRANDS);
    return onSnapshot(
      SETTINGS(),
      (snap) =>
        onData(merge((snap.data()?.brands as string[] | undefined) ?? [])),
      () => onData(DEFAULT_BRANDS),
    );
  },

  async addBrand(name: string): Promise<void> {
    try {
      await setDoc(
        SETTINGS(),
        { brands: arrayUnion(name.trim()) },
        { merge: true },
      );
    } catch (err) {
      throw friendly(err, "Could not add the brand.");
    }
  },
};
