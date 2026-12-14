import { FirebaseError, getApps, initializeApp } from "firebase/app";
import { createUserWithEmailAndPassword, deleteUser, getAuth, signOut, type UserCredential } from "firebase/auth";
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type DocumentData,
  type Unsubscribe,
} from "firebase/firestore";
import { auth, db } from "../config/firebase";
import { AuthService, AuthServiceError, type Role } from "./authService";

/* ---------- Types ---------- */
export type StaffRole = Exclude<Role, "admin">;

export const STAFF_ROLE_OPTIONS: { value: StaffRole; label: string; hint: string }[] = [
  { value: "sales", label: "Sales staff", hint: "Sales & stock" },
  { value: "service", label: "Service staff", hint: "Service jobs" },
  { value: "sales_service", label: "Sales + Service", hint: "Both desks" },
];
const STAFF_ROLES = STAFF_ROLE_OPTIONS.map((r) => r.value) as Role[];

export interface Staff {
  id: string; // Firestore document ID
  uid: string; // Firebase Auth UID
  name: string;
  email: string;
  phone: string;
  role: StaffRole;
  active: boolean; // false = blocked
  createdAt: number; // epoch ms, 0 if unknown
}

export interface NewStaff {
  name: string;
  email: string;
  password: string;
  phone: string;
  role: StaffRole;
}

export type StaffChanges = Pick<Staff, "name" | "phone" | "role">;

/* ---------- Helpers ---------- */
const MESSAGES: Record<string, string> = {
  "auth/email-already-in-use": "An account with this email already exists.",
  "auth/invalid-email": "Enter a valid email address.",
  "auth/weak-password": "Password is too weak. Use at least 6 characters.",
  "auth/network-request-failed": "No connection. Check your internet and try again.",
  "permission-denied": "You don't have permission to do this. Check the Firestore rules.",
  "unavailable": "Service unavailable. Try again in a moment.",
};

function friendly(err: unknown, fallback: string): AuthServiceError {
  if (err instanceof AuthServiceError) return err;
  if (err instanceof FirebaseError) return new AuthServiceError(MESSAGES[err.code] ?? fallback);
  return new AuthServiceError(fallback);
}

function toStaff(id: string, d: DocumentData): Staff {
  return {
    id,
    uid: d.uid ?? id,
    name: d.name ?? "",
    email: d.email ?? "",
    phone: d.phone ?? "",
    role: d.role,
    active: d.active === true,
    createdAt: d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : 0,
  };
}

/**
 * Creating an Auth user signs that user in. To keep the admin signed in, the new
 * account is created on a second, separate Firebase app instance.
 */
function secondaryAuth() {
  const NAME = "staff-creator";
  const app = getApps().find((a) => a.name === NAME) ?? initializeApp(auth.app.options, NAME);
  return getAuth(app);
}

/* ---------- Service ---------- */
export const StaffService = {
  /** Live list of staff (admins are excluded). Returns an unsubscribe function. */
  subscribe(onData: (staff: Staff[]) => void, onError: (e: AuthServiceError) => void): Unsubscribe {
    return onSnapshot(
      collection(db, "users"),
      (snap) => {
        const list = snap.docs
          .map((d) => toStaff(d.id, d.data()))
          .filter((s) => STAFF_ROLES.includes(s.role))
          .sort((a, b) => b.createdAt - a.createdAt || a.name.localeCompare(b.name));
        onData(list);
      },
      (err) => onError(friendly(err, "Could not load staff."))
    );
  },

  /** Creates the login (Auth) and the profile (Firestore users/{uid}). Rolls back the login if the profile fails. */
  async create(input: NewStaff): Promise<void> {
    const sAuth = secondaryAuth();
    const email = input.email.trim().toLowerCase();
    let created: UserCredential | null = null;
    try {
      created = await createUserWithEmailAndPassword(sAuth, email, input.password);
      const uid = created.user.uid;
      await setDoc(doc(db, "users", uid), {
        uid,
        name: input.name.trim(),
        email,
        phone: input.phone.trim(),
        role: input.role,
        active: true,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      if (created) await deleteUser(created.user).catch(() => undefined);
      throw friendly(err, "Could not create the staff account.");
    } finally {
      await signOut(sAuth).catch(() => undefined);
    }
  },

  /** Email can't be changed from the browser, so only name, phone and role are editable. */
  async update(id: string, changes: StaffChanges): Promise<void> {
    try {
      await updateDoc(doc(db, "users", id), {
        name: changes.name.trim(),
        phone: changes.phone.trim(),
        role: changes.role,
      });
    } catch (err) {
      throw friendly(err, "Could not save changes.");
    }
  },

  /** Block (false) or unblock (true). Blocked staff are rejected at login and signed out on their next session check. */
  async setActive(id: string, active: boolean): Promise<void> {
    try {
      await updateDoc(doc(db, "users", id), { active });
    } catch (err) {
      throw friendly(err, active ? "Could not unblock this account." : "Could not block this account.");
    }
  },

  /** Removes the profile, so the person can no longer sign in. The Auth record itself must be deleted in the Firebase console. */
  async remove(id: string): Promise<void> {
    try {
      await deleteDoc(doc(db, "users", id));
    } catch (err) {
      throw friendly(err, "Could not delete this account.");
    }
  },

  /** Passwords can't be changed from the browser; send a reset link instead. */
  sendResetLink: (email: string) => AuthService.resetPassword(email),
};