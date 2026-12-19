import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { AuthService, AuthServiceError, HOME_BY_ROLE } from "../../service/authService";
import { useAuth } from "../../context/AuthContext";
import Logo from "../../components/Logo";

const messageOf = (err: unknown) =>
  err instanceof AuthServiceError ? err.message : "Something went wrong. Try again.";

const MailIcon = () => (
  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="5" width="18" height="14" rx="3" />
    <path d="m4 7.5 8 5.5 8-5.5" />
  </svg>
);
const LockIcon = () => (
  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4.5" y="10.5" width="15" height="9.5" rx="3" />
    <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
  </svg>
);
const EyeIcon = ({ off }: { off: boolean }) => (
  <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="2.8" />
    {off && <path d="M4 4l16 16" />}
  </svg>
);

export default function Login() {
  const navigate = useNavigate();
  const { setProfile } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [capsOn, setCapsOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const p = await AuthService.login(email, password);
      setProfile(p);
      navigate(HOME_BY_ROLE[p.role], { replace: true });
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setError("");
    setNotice("");
    if (!email.trim()) return setError("Enter your email first, then select Forgot password.");
    try {
      await AuthService.resetPassword(email);
      setNotice("Reset link sent. Check your inbox.");
    } catch (err) {
      setError(messageOf(err));
    }
  };

  const field =
    "group flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 transition focus-within:border-sky-300/60 focus-within:bg-white/[0.07] focus-within:shadow-[0_0_0_4px_rgba(125,190,255,0.10)]";
  const input = "w-full bg-transparent py-3.5 text-[15px] text-white placeholder-neutral-500 outline-none";

  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden bg-[#06080b] p-4 text-neutral-100">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -left-40 -top-40 h-[480px] w-[480px] rounded-full bg-sky-500/10 blur-[120px]" />
        <div className="absolute -bottom-48 -right-32 h-[460px] w-[460px] rounded-full bg-orange-500/10 blur-[120px]" />
      </div>

      <div className="relative grid w-full max-w-[920px] overflow-hidden rounded-[32px] border border-white/10 bg-[#0a0d11]/90 shadow-[0_40px_120px_-30px_rgba(0,0,0,0.9)] backdrop-blur-xl md:min-h-[600px] md:grid-cols-[1.05fr_1fr]">
        {/* Visual side */}
        <div
          aria-hidden="true"
          className="relative hidden overflow-hidden bg-[radial-gradient(120%_90%_at_30%_20%,#12233a_0%,#080b10_70%)] md:block"
        >
          {/* Brand logo */}
          <div className="absolute left-9 top-9 z-10">
            <Logo variant="horizontal" height={56} color="#fff" />
          </div>

          <div className="absolute left-1/2 top-[44%] h-64 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle_at_35%_30%,#fff_0%,#9fd0ff_18%,#3f78b8_42%,#10233a_72%,transparent_74%)] shadow-[0_0_80px_12px_rgba(80,150,255,0.35),34px_22px_100px_0_rgba(255,110,40,0.45)] motion-safe:animate-[pulse_7s_ease-in-out_infinite]" />
          <div className="absolute -left-[10%] top-[52%] h-12 w-[120%] -rotate-[24deg] bg-gradient-to-r from-transparent via-blue-400/30 to-transparent blur-xl" />
          <div className="absolute -left-[10%] top-[57%] h-8 w-[120%] -rotate-[24deg] bg-gradient-to-r from-transparent via-orange-400/25 to-transparent blur-xl" />
          <p className="absolute bottom-9 left-9 right-9 max-w-[260px] text-[15px] leading-relaxed text-neutral-300">
            Sales, service and stock in one place. Sign in to open your panel.
          </p>
        </div>

        {/* Form side */}
        <form onSubmit={handleSubmit} noValidate className="flex flex-col justify-center gap-4 px-7 py-12 sm:px-14">
          {/* Logo on small screens (the visual side is hidden below md) */}
          <Logo variant="horizontal" height={44} color="#fff" className="mb-2 md:hidden" />

          <div className="mb-3">
            <h1 className="text-[30px] font-medium leading-tight tracking-tight">Welcome back</h1>
            <p className="mt-2 text-sm text-neutral-400">Sign in with your work email.</p>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-[13px] text-neutral-400">Email</span>
            <div className={field}>
              <span className="text-neutral-500 transition group-focus-within:text-sky-300"><MailIcon /></span>
              <input
                type="email"
                placeholder="you@r2digital.com"
                autoComplete="username"
                autoFocus
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={input}
              />
            </div>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-[13px] text-neutral-400">Password</span>
            <div className={field}>
              <span className="text-neutral-500 transition group-focus-within:text-sky-300"><LockIcon /></span>
              <input
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                autoComplete="current-password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyUp={(e) => setCapsOn(e.getModifierState("CapsLock"))}
                onBlur={() => setCapsOn(false)}
                className={input}
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((s) => !s)}
                className="rounded-md p-1 text-neutral-500 transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300"
              >
                <EyeIcon off={showPassword} />
              </button>
            </div>
            {capsOn && <span className="mt-1.5 block text-xs text-amber-300">Caps Lock is on.</span>}
          </label>

          <div className="-mt-1 flex justify-end">
            <button
              type="button"
              onClick={handleReset}
              className="rounded text-[13px] text-neutral-400 transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300"
            >
              Forgot password?
            </button>
          </div>

          {error && (
            <div role="alert" className="rounded-xl border border-red-500/20 bg-red-950/50 px-3.5 py-2.5 text-sm text-red-300">{error}</div>
          )}
          {notice && (
            <div role="status" className="rounded-xl border border-emerald-500/20 bg-emerald-950/50 px-3.5 py-2.5 text-sm text-emerald-300">{notice}</div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-1 rounded-2xl bg-white py-3.5 text-[15px] font-medium text-neutral-950 shadow-[0_10px_30px_-10px_rgba(255,255,255,0.35)] transition hover:bg-neutral-100 active:scale-[0.99] disabled:cursor-wait disabled:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
          >
            {busy ? (
              <span className="inline-flex items-center justify-center gap-2">
                <span className="h-4 w-4 rounded-full border-2 border-neutral-400 border-t-neutral-900 motion-safe:animate-spin" />
                Signing in
              </span>
            ) : (
              "Sign in"
            )}
          </button>

          <p className="mt-3 text-center text-xs leading-relaxed text-neutral-500">
            Accounts are created by your admin. Contact them if you need access.
          </p>
        </form>
      </div>
    </div>
  );
}