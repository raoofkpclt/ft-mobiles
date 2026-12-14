import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { onAuthStateChanged } from "firebase/auth";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  updatePassword,
} from "firebase/auth";
// import { collection, doc, getDoc, getDocs, limit, query, where } from "firebase/firestore";
import { collection, doc, getDoc, getDocs, limit, query, where, type DocumentData } from "firebase/firestore";
import { auth, db } from "../../config/firebase";
import { STAFF_ROLE_OPTIONS } from "../../service/staffService.ts";

/* ---------- helpers ---------- */
type Profile = { name: string; email: string; phone: string; role: string; active: boolean };

const roleLabel = (r: string) =>
  r === "admin" ? "Admin" : STAFF_ROLE_OPTIONS.find((o) => o.value === r)?.label ?? (r || "No role");

const ROLE_STYLE: Record<string, string> = {
  admin: "bg-orange-400/10 text-orange-300",
  sales: "bg-sky-400/10 text-sky-300",
  service: "bg-amber-400/10 text-amber-300",
  sales_service: "bg-violet-400/10 text-violet-300",
};

const authMessage = (e: unknown) => {
  const code = (e as { code?: string })?.code ?? "";
  switch (code) {
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "The old password is incorrect.";
    case "auth/weak-password":
      return "The new password is too weak. Use at least 6 characters.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a few minutes and try again.";
    case "auth/requires-recent-login":
      return "For security, please log out, sign in again and retry.";
    case "auth/network-request-failed":
      return "No internet connection. Check your network and try again.";
    default:
      return e instanceof Error ? e.message : "Something went wrong. Try again.";
  }
};

const inputCls =
  "w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none transition focus:border-sky-300/60 focus:bg-white/[0.07] disabled:cursor-not-allowed disabled:opacity-50";
const btnGhost =
  "rounded-lg border border-white/10 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-white/25 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300 disabled:cursor-not-allowed disabled:opacity-50";
const labelCls = "mb-1.5 block text-[13px] text-neutral-400";

function Notice({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <div
      role={ok ? "status" : "alert"}
      className={`rounded-xl border px-3.5 py-2.5 text-sm ${ok ? "border-emerald-500/20 bg-emerald-950/50 text-emerald-300" : "border-red-500/20 bg-red-950/50 text-red-300"}`}
    >
      {children}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-3.5 text-sm">
      <span className="text-neutral-500">{label}</span>
      <span className="min-w-0 truncate text-right text-white">{children}</span>
    </div>
  );
}

/* ---------- change password with the old password ---------- */
function ChangePassword() {
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const user = auth.currentUser;
    if (!user || !user.email) return setMsg({ ok: false, text: "You are not signed in." });
    if (!oldPw) return setMsg({ ok: false, text: "Enter your old password." });
    if (newPw.length < 6) return setMsg({ ok: false, text: "New password must be at least 6 characters." });
    if (newPw === oldPw) return setMsg({ ok: false, text: "New password must be different from the old one." });
    if (newPw !== confirm) return setMsg({ ok: false, text: "New password and confirmation do not match." });

    setMsg(null);
    setBusy(true);
    try {
      // Firebase needs a fresh login before a password change, so check the old password first
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, oldPw));
      await updatePassword(user, newPw);
      setOldPw("");
      setNewPw("");
      setConfirm("");
      setMsg({ ok: true, text: "Password changed. Use the new password next time you sign in." });
    } catch (err) {
      setMsg({ ok: false, text: authMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <label className="block">
        <span className={labelCls}>Old password</span>
        <input type={show ? "text" : "password"} className={inputCls} value={oldPw} onChange={(e) => setOldPw(e.target.value)} autoComplete="current-password" />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={labelCls}>New password</span>
          <input type={show ? "text" : "password"} className={inputCls} value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" placeholder="At least 6 characters" />
        </label>
        <label className="block">
          <span className={labelCls}>Confirm new password</span>
          <input type={show ? "text" : "password"} className={inputCls} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
        </label>
      </div>
      <button type="button" className="text-xs text-neutral-500 hover:text-white" onClick={() => setShow((s) => !s)}>
        {show ? "Hide passwords" : "Show passwords"}
      </button>

      {msg && <Notice ok={msg.ok}>{msg.text}</Notice>}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={busy}
          className="rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-neutral-950 transition hover:bg-neutral-200 disabled:cursor-wait disabled:opacity-70"
        >
          {busy ? "Changing…" : "Change password"}
        </button>
      </div>
    </form>
  );
}

/* ---------- send a reset link by email ---------- */
function ResetLink({ email }: { email: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const send = async () => {
    if (busy || !email) return;
    setBusy(true);
    setMsg(null);
    try {
      await sendPasswordResetEmail(auth, email);
      setMsg({ ok: true, text: `Reset link sent to ${email}. Check your inbox and spam folder.` });
    } catch (err) {
      setMsg({ ok: false, text: authMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-neutral-400">Forgot your old password? We will email a link to <span className="text-white">{email || "your email"}</span> where you can set a new one.</p>
      {msg && <Notice ok={msg.ok}>{msg.text}</Notice>}
      <button type="button" className={btnGhost} disabled={busy || !email} onClick={() => void send()}>
        {busy ? "Sending…" : "Send reset link"}
      </button>
    </div>
  );
}

/* ---------- page ---------- */
export default function Profile() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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
                   const byField = await getDocs(query(collection(db, "users"), where("uid", "==", u.uid), limit(1)));
          let data: DocumentData | undefined = byField.docs[0]?.data();

          // fallback: profile whose document ID is the uid
          if (!data) {
            const byId = await getDoc(doc(db, "users", u.uid));
            data = byId.data();
          }
          setProfile({
            name: String(data?.name ?? u.displayName ?? ""),
            email: String(data?.email ?? u.email ?? ""),
            phone: String(data?.phone ?? ""),
            role: String(data?.role ?? "").trim().toLowerCase(),
            active: data?.active !== false,
          });
          setError("");
        } catch (e) {
          setError(e instanceof Error ? e.message : "Could not load your profile.");
          setProfile({ name: u.displayName ?? "", email: u.email ?? "", phone: "", role: "", active: true });
        }
        setLoading(false);
      }),
    []
  );

  if (loading) {
    return (
      <div className="space-y-3" aria-busy="true">
        {[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-white/[0.03]" />)}
      </div>
    );
  }

  if (!profile) {
    return <p className="rounded-xl border border-white/10 bg-[#0a0d11] p-6 text-center text-sm text-neutral-500">Please sign in to see your profile.</p>;
  }

  const initial = (profile.name || profile.email || "?").charAt(0).toUpperCase();

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">Profile</h1>
      <p className="mt-1.5 text-sm text-neutral-500">Your account details and password.</p>

      {error && <div className="mt-5"><Notice ok={false}>Could not load all details: {error}</Notice></div>}

      {/* details */}
      <div className="mt-6 overflow-hidden rounded-2xl border border-white/10 bg-[#0a0d11]">
        <div className="flex items-center gap-4 border-b border-white/10 px-5 py-5">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-gradient-to-br from-sky-400/30 to-orange-400/30 text-xl text-white">{initial}</span>
          <div className="min-w-0">
            <p className="truncate text-lg font-medium text-white">{profile.name || "Unnamed"}</p>
            <span className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs ${ROLE_STYLE[profile.role] ?? "bg-white/5 text-neutral-300"}`}>{roleLabel(profile.role)}</span>
          </div>
        </div>
        <div className="divide-y divide-white/5">
          <Row label="Name">{profile.name || "-"}</Row>
          <Row label="Email">{profile.email || "-"}</Row>
          <Row label="Phone">{profile.phone || "-"}</Row>
          <Row label="Role">{roleLabel(profile.role)}</Row>
          <Row label="Status">
            <span className={`inline-flex items-center gap-1.5 ${profile.active ? "text-emerald-300" : "text-red-300"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${profile.active ? "bg-emerald-400" : "bg-red-400"}`} />
              {profile.active ? "Active" : "Blocked"}
            </span>
          </Row>
        </div>
      </div>

      {/* change password */}
      <section className="mt-6 rounded-2xl border border-white/10 bg-[#0a0d11] p-5">
        <h2 className="mb-4 text-base font-medium text-white">Change password</h2>
        <ChangePassword />
      </section>

      {/* reset link */}
      <section className="mt-6 rounded-2xl border border-white/10 bg-[#0a0d11] p-5">
        <h2 className="mb-3 text-base font-medium text-white">Reset by email link</h2>
        <ResetLink email={profile.email} />
      </section>
    </div>
  );
}