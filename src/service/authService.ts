import { FirebaseError } from "firebase/app";
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type Unsubscribe,
} from "firebase/auth";
import { collection, doc, getDoc, getDocs, limit, query, where } from "firebase/firestore";
import { auth, db } from "../config/firebase";

/* ---------- Types ---------- */
export type Role = "admin" | "sales" | "service" | "sales_service";
export type Area = "sales" | "service" | "staff" | "reports";

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
}

const ROLES: Role[] = ["admin", "sales", "service", "sales_service"];
const isRole = (v: unknown): v is Role => ROLES.includes(v as Role);

/** Landing panel after login, decided by the role stored in Firestore */
export const HOME_BY_ROLE: Record<Role, string> = {
  admin: "/admin",
  sales: "/sales",
  service: "/service",
  sales_service: "/sales-service",
};

/* ---------- Errors ---------- */
/** An error whose message is safe to show to the user. */
export class AuthServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthServiceError";
  }
}

const FIREBASE_MESSAGES: Record<string, string> = {
  "auth/invalid-credential": "Email or password is incorrect.",
  "auth/invalid-email": "Enter a valid email address.",
  "auth/user-disabled": "This account is disabled. Ask the admin for help.",
  "auth/user-not-found": "No account found for that email.",
  "auth/too-many-requests": "Too many attempts. Wait a few minutes and try again.",
  "auth/network-request-failed": "No connection. Check your internet and try again.",
  "permission-denied": "You don't have permission to read your profile. Contact the admin.",
};

function friendly(err: unknown, fallback: string): AuthServiceError {
  if (err instanceof AuthServiceError) return err;
  if (err instanceof FirebaseError)
    return new AuthServiceError(FIREBASE_MESSAGES[err.code] ?? fallback);
  return new AuthServiceError(fallback);
}

/* ---------- Service ---------- */
export const AuthService = {
  /**
   * Find the profile for a signed-in user. Works with both layouts:
   *  1. a document whose "uid" field equals the Auth UID (any document ID), or
   *  2. a document whose ID is the Auth UID.
   * Returns null if missing or the role is invalid.
   */
  async getProfile(uid: string): Promise<UserProfile | null> {
    let data: Partial<UserProfile> | undefined;

    const snap = await getDocs(query(collection(db, "users"), where("uid", "==", uid), limit(1)));
    if (!snap.empty) {
      data = snap.docs[0].data() as Partial<UserProfile>;
    } else {
      try {
        const byId = await getDoc(doc(db, "users", uid));
        if (byId.exists()) data = byId.data() as Partial<UserProfile>;
      } catch {
        /* rules may block reading a missing document; treat as not found */
      }
    }

    if (!data || !isRole(data.role)) return null;
    return {
      uid,
      name: data.name ?? "",
      email: data.email ?? "",
      role: data.role,
      active: data.active === true,
    };
  },

  /** Sign in, then read the role from Firestore. No role is chosen on the login screen. */
  async login(email: string, password: string): Promise<UserProfile> {
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const profile = await AuthService.getProfile(cred.user.uid);

      const reject = async (msg: string): Promise<never> => {
        await signOut(auth);
        throw new AuthServiceError(msg);
      };

      if (!profile)
        return await reject("Your account has no role yet. Ask the admin to set it up.");
      if (!profile.active)
        return await reject("This account is deactivated. Ask the admin to reactivate it.");
      return profile;
    } catch (err) {
      throw friendly(err, "Could not sign in. Try again.");
    }
  },

  async logout(): Promise<void> {
    await signOut(auth);
  },

  async resetPassword(email: string): Promise<void> {
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      throw friendly(err, "Could not send the reset email.");
    }
  },

  /** Subscribe to login state. Gives the profile (or null when logged out / inactive). */
  onAuthChange(callback: (profile: UserProfile | null) => void): Unsubscribe {
    return onAuthStateChanged(auth, async (user) => {
      if (!user) return callback(null);
      try {
        const profile = await AuthService.getProfile(user.uid);
        callback(profile && profile.active ? profile : null);
      } catch {
        callback(null);
      }
    });
  },

  hasRole(profile: UserProfile | null, allowed: Role[]): boolean {
    return !!profile && allowed.includes(profile.role);
  },

  /** Admin sees everything, sales_service sees both sales and service. */
  canAccess(profile: UserProfile | null, area: Area): boolean {
    if (!profile) return false;
    if (profile.role === "admin") return true;
    if (area === "sales") return profile.role === "sales" || profile.role === "sales_service";
    if (area === "service") return profile.role === "service" || profile.role === "sales_service";
    return false; // "staff" and "reports" are admin-only
  },
};