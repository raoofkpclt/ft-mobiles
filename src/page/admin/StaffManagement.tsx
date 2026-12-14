import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AuthServiceError } from "../../service/authService";
import { STAFF_ROLE_OPTIONS, StaffService, type Staff, type StaffRole } from "../../service/staffService.ts";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "../../config/firebase";
/* ---------- small helpers ---------- */
const messageOf = (e: unknown) => (e instanceof AuthServiceError ? e.message : "Something went wrong. Try again.");
const roleLabel = (r: StaffRole) => STAFF_ROLE_OPTIONS.find((o) => o.value === r)?.label ?? r;
const ROLE_STYLE: Record<StaffRole, string> = {
  sales: "bg-sky-400/10 text-sky-300",
  service: "bg-amber-400/10 text-amber-300",
  sales_service: "bg-violet-400/10 text-violet-300",
};
const randomPassword = () => {
  const chars = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const buf = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(buf, (n) => chars[n % chars.length]).join("");
};

const inputCls =
  "w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-white placeholder-neutral-500 outline-none transition focus:border-sky-300/60 focus:bg-white/[0.07] disabled:cursor-not-allowed disabled:opacity-50";
const btnGhost =
  "rounded-lg border border-white/10 px-3 py-1.5 text-xs text-neutral-300 transition hover:border-white/25 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300";

/* ---------- modal ---------- */
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-label={title} className="relative w-full max-w-md rounded-3xl border border-white/10 bg-[#0a0d11] p-6 shadow-[0_30px_100px_-20px_rgba(0,0,0,0.9)]">
        <h2 className="mb-5 text-lg font-medium text-white">{title}</h2>
        {children}
      </div>
    </div>
  );
}

/* ---------- create / edit form ---------- */
function StaffForm({ staff, onClose, onDone }: { staff: Staff | null; onClose: () => void; onDone: (msg: string) => void }) {
  const editing = !!staff;
  const [name, setName] = useState(staff?.name ?? "");
  const [email, setEmail] = useState(staff?.email ?? "");
  const [phone, setPhone] = useState(staff?.phone ?? "");
  const [role, setRole] = useState<StaffRole>(staff?.role ?? "sales");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const firstRef = useRef<HTMLInputElement>(null);
  useEffect(() => firstRef.current?.focus(), []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) return setError("Enter the staff member's name.");
    if (!editing) {
      if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Enter a valid email address.");
      if (password.length < 6) return setError("Password must be at least 6 characters.");
    }
    setError("");
    setBusy(true);
    try {
      if (staff) {
        await StaffService.update(staff.id, { name, phone, role });
        onDone("Changes saved.");
      } else {
        await StaffService.create({ name, email, password, phone, role });
        onDone("Staff account created.");
      }
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={editing ? "Edit staff" : "Add staff"} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-[13px] text-neutral-400">Full name</span>
          <input ref={firstRef} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Anu Mathew" />
        </label>

        <label className="block">
          <span className="mb-1.5 block text-[13px] text-neutral-400">Email {editing && <span className="text-neutral-600">(can't be changed)</span>}</span>
          <input type="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} disabled={editing} placeholder="name@r2digital.com" autoComplete="off" />
        </label>

        <label className="block">
          <span className="mb-1.5 block text-[13px] text-neutral-400">Phone <span className="text-neutral-600">(optional)</span></span>
          <input type="tel" className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" />
        </label>

        <fieldset>
          <legend className="mb-1.5 text-[13px] text-neutral-400">Role</legend>
          <div role="radiogroup" className="grid grid-cols-3 gap-2">
            {STAFF_ROLE_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={role === o.value}
                onClick={() => setRole(o.value)}
                className={`rounded-xl border px-2.5 py-2 text-left transition ${role === o.value ? "border-sky-300/60 bg-sky-300/10 text-white" : "border-white/10 text-neutral-400 hover:border-white/25"}`}
              >
                <span className="block text-[13px] font-medium">{o.label}</span>
                <span className="block text-[11px] text-neutral-500">{o.hint}</span>
              </button>
            ))}
          </div>
        </fieldset>

        {!editing && (
          <label className="block">
            <span className="mb-1.5 block text-[13px] text-neutral-400">Temporary password</span>
            <div className="flex gap-2">
              <input
                type={showPw ? "text" : "password"}
                className={inputCls}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="At least 6 characters"
              />
              <button type="button" className={btnGhost} onClick={() => { setPassword(randomPassword()); setShowPw(true); }}>Generate</button>
            </div>
            <button type="button" className="mt-1.5 text-xs text-neutral-500 hover:text-white" onClick={() => setShowPw((s) => !s)}>
              {showPw ? "Hide password" : "Show password"}
            </button>
            <span className="mt-1 block text-xs text-neutral-600">Share it with them privately. They can reset it with Forgot password.</span>
          </label>
        )}

        {error && <div role="alert" className="rounded-xl border border-red-500/20 bg-red-950/50 px-3.5 py-2.5 text-sm text-red-300">{error}</div>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm text-neutral-400 hover:text-white">Cancel</button>
          <button type="submit" disabled={busy} className="rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-neutral-950 transition hover:bg-neutral-200 disabled:cursor-wait disabled:opacity-70">
            {busy ? "Saving…" : editing ? "Save changes" : "Create account"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------- confirm dialog ---------- */
type ConfirmState = { kind: "block" | "delete"; staff: Staff };

function ConfirmDialog({ state, onClose, onDone }: { state: ConfirmState; onClose: () => void; onDone: (msg: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isDelete = state.kind === "delete";

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      if (isDelete) await StaffService.remove(state.staff.id);
      else await StaffService.setActive(state.staff.id, false);
      onDone(isDelete ? "Staff deleted." : "Staff blocked.");
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={isDelete ? "Delete staff?" : "Block staff?"} onClose={onClose}>
      <p className="text-sm leading-relaxed text-neutral-400">
        {isDelete
          ? `${state.staff.name} will lose access and their profile will be removed. Their login record stays in Firebase Authentication until you delete it there.`
          : `${state.staff.name} won't be able to sign in until you unblock them.`}
      </p>
      {error && <div role="alert" className="mt-4 rounded-xl border border-red-500/20 bg-red-950/50 px-3.5 py-2.5 text-sm text-red-300">{error}</div>}
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm text-neutral-400 hover:text-white">Cancel</button>
        <button type="button" onClick={run} disabled={busy} className="rounded-xl bg-red-500 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-red-400 disabled:cursor-wait disabled:opacity-70">
          {busy ? "Please wait…" : isDelete ? "Delete" : "Block"}
        </button>
      </div>
    </Modal>
  );
}

/* ---------- page ---------- */
type Filter = "all" | "active" | "blocked";
type Dialog = { type: "form"; staff: Staff | null } | { type: "confirm"; state: ConfirmState } | null;

export default function StaffManagement() {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
  (async () => {
    const u = auth.currentUser;
    console.log("AUTH UID:", u?.uid, "EMAIL:", u?.email);
    if (!u) return;
    const snap = await getDoc(doc(db, "users", u.uid));
    console.log("PROFILE EXISTS:", snap.exists());
    console.log("PROFILE DATA:", JSON.stringify(snap.data()));
  })();
}, []);

  useEffect(
    () =>
      StaffService.subscribe(
        (list) => { setStaff(list); setLoading(false); setLoadError(""); },
        (e) => { setLoadError(e.message); setLoading(false); }
      ),
    []
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff.filter(
      (s) =>
        (filter === "all" || (filter === "active" ? s.active : !s.active)) &&
        (!q || s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q) || s.phone.includes(q))
    );
  }, [staff, search, filter]);

  const counts = { all: staff.length, active: staff.filter((s) => s.active).length, blocked: staff.filter((s) => !s.active).length };
  const closeDialog = () => setDialog(null);
  const done = (text: string) => { setDialog(null); setToast({ ok: true, text }); };

  const unblock = async (s: Staff) => {
    try { await StaffService.setActive(s.id, true); setToast({ ok: true, text: `${s.name} unblocked.` }); }
    catch (e) { setToast({ ok: false, text: messageOf(e) }); }
  };
  const sendReset = async (s: Staff) => {
    try { await StaffService.sendResetLink(s.email); setToast({ ok: true, text: `Reset link sent to ${s.email}.` }); }
    catch (e) { setToast({ ok: false, text: messageOf(e) }); }
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">Staff management</h1>
          <p className="mt-1.5 text-sm text-neutral-500">Create accounts, change roles and control who can sign in.</p>
        </div>
        <button onClick={() => setDialog({ type: "form", staff: null })} className="rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-neutral-950 shadow-[0_10px_30px_-10px_rgba(255,255,255,0.35)] transition hover:bg-neutral-200">
          + Add staff
        </button>
      </div>

      {toast && (
        <div role="status" className={`mt-5 rounded-xl border px-4 py-2.5 text-sm ${toast.ok ? "border-emerald-500/20 bg-emerald-950/50 text-emerald-300" : "border-red-500/20 bg-red-950/50 text-red-300"}`}>
          {toast.text}
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email or phone"
          aria-label="Search staff"
          className={`${inputCls} max-w-xs`}
        />
        <div className="flex gap-1.5" role="group" aria-label="Filter by status">
          {(["all", "active", "blocked"] as Filter[]).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className={`rounded-full border px-3.5 py-1.5 text-xs capitalize transition ${filter === f ? "border-white/40 bg-white/10 text-white" : "border-white/10 text-neutral-400 hover:border-white/25"}`}
            >
              {f} <span className="text-neutral-500">{counts[f]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 overflow-hidden rounded-2xl border border-white/10 bg-[#0a0d11]">
        {loadError ? (
          <p role="alert" className="p-8 text-center text-sm text-red-300">{loadError}</p>
        ) : loading ? (
          <div className="space-y-px" aria-busy="true">
            {[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse bg-white/[0.03]" />)}
          </div>
        ) : visible.length === 0 ? (
          <p className="p-10 text-center text-sm text-neutral-500">
            {staff.length === 0 ? "No staff yet. Add your first staff member." : "No staff match your search."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-white/10 text-xs uppercase tracking-wide text-neutral-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Staff</th>
                  <th className="px-5 py-3 font-medium">Role</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {visible.map((s) => (
                  <tr key={s.id} className={s.active ? "" : "opacity-70"}>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-sky-400/30 to-orange-400/30 text-sm text-white">
                          {(s.name || s.email).charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-white">{s.name || "Unnamed"}</p>
                          <p className="truncate text-xs text-neutral-500">{s.email}{s.phone && ` · ${s.phone}`}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5"><span className={`rounded-full px-2.5 py-1 text-xs ${ROLE_STYLE[s.role]}`}>{roleLabel(s.role)}</span></td>
                    <td className="px-5 py-3.5">
                      <span className={`inline-flex items-center gap-1.5 text-xs ${s.active ? "text-emerald-300" : "text-red-300"}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${s.active ? "bg-emerald-400" : "bg-red-400"}`} />
                        {s.active ? "Active" : "Blocked"}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex justify-end gap-1.5">
                        <button className={btnGhost} onClick={() => setDialog({ type: "form", staff: s })}>Edit</button>
                        <button className={btnGhost} onClick={() => sendReset(s)}>Reset password</button>
                        {s.active ? (
                          <button className={btnGhost} onClick={() => setDialog({ type: "confirm", state: { kind: "block", staff: s } })}>Block</button>
                        ) : (
                          <button className={btnGhost} onClick={() => unblock(s)}>Unblock</button>
                        )}
                        <button className={`${btnGhost} hover:!border-red-400/50 hover:!text-red-300`} onClick={() => setDialog({ type: "confirm", state: { kind: "delete", staff: s } })}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {dialog?.type === "form" && <StaffForm staff={dialog.staff} onClose={closeDialog} onDone={done} />}
      {dialog?.type === "confirm" && <ConfirmDialog state={dialog.state} onClose={closeDialog} onDone={done} />}
    </div>
  );
}