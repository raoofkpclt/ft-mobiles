import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { NAV_BY_ROLE, ROLE_LABEL, type IconName } from "../config/navigation";
import Logo from "./Logo";

// Dashboard, Transactions and Recharge are shown first for every role.
// Their paths sit in the same folder as the role's dashboard (for example /admin/home -> /admin/recharge),
// so every role gets links inside its own prefix.

type NavIcon = IconName | "recharge";
type NavItem = { to: string; label: string; icon: NavIcon };

const PATHS: Record<NavIcon | "logout", ReactNode> = {
  dashboard: (<><rect x="3" y="3" width="7.5" height="9" rx="2" /><rect x="13.5" y="3" width="7.5" height="5.5" rx="2" /><rect x="13.5" y="11.5" width="7.5" height="9.5" rx="2" /><rect x="3" y="15" width="7.5" height="6" rx="2" /></>),
  staff: (<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" /><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .7 3.2 2.3 3.5 5.2" /></>),
  attendance: (<><rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M8 3v4M16 3v4M3.5 10h17M9 15l2 2 4-4" /></>),
  sales: (<><path d="M3 4h2.5l2 11h10l2-8H7" /><circle cx="9.5" cy="19.5" r="1.3" /><circle cx="17" cy="19.5" r="1.3" /></>),
  service: (<><circle cx="12" cy="12" r="3" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8" /></>),
  purchase: (<><path d="M5 8h14l-1 12H6L5 8z" /><path d="M9 8V6.5a3 3 0 0 1 6 0V8" /></>),
  report: (<><path d="M4 4v16h16" /><path d="M8 16v-4M12 16V8M16 16v-6" /></>),
  stock: (<><path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z" /><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9" /></>),
  transactions: (<><rect x="3" y="6" width="18" height="13" rx="3" /><path d="M3 10h18" /><circle cx="16.5" cy="14.5" r="1.2" /></>),
  recharge: (<><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M12.8 8 10.5 12h3l-2.3 4" /></>),
  profile: (<><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.8-3.6 3.5-5.5 7-5.5s6.2 1.9 7 5.5" /></>),
  logout: (<><path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3" /><path d="M16 8l4 4-4 4M20 12H9" /></>),
};

export const Icon = ({ name }: { name: NavIcon | "logout" }) => (
  <svg viewBox="0 0 24 24" className="h-[19px] w-[19px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {PATHS[name]}
  </svg>
);

export default function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { profile, logout } = useAuth();
  if (!profile) return null;

  const roleItems: NavItem[] = NAV_BY_ROLE[profile.role];

  // pinned first: Dashboard, Transactions, Recharge (same for every role)
  const dashboard = roleItems.find((i) => i.icon === "dashboard") ?? roleItems[0];
  const dir = dashboard.to.slice(0, dashboard.to.lastIndexOf("/") + 1);
  const transactions = roleItems.find((i) => i.icon === "transactions") ?? { to: `${dir}transactions`, label: "Transactions", icon: "transactions" as const };
  const recharge: NavItem = { to: `${dir}recharge`, label: "Recharge", icon: "recharge" };
  const pinned = [dashboard, transactions, recharge];

  // everything else the role already had, in its own order, without duplicates
  const rest = roleItems.filter((i) => !pinned.some((p) => p.to === i.to));
  const items = [...pinned, ...rest];

  const base = dashboard.to; // match exactly so Dashboard doesn't stay active on sub pages
  const initial = (profile.name || profile.email || "?").trim().charAt(0).toUpperCase();

  return (
    <div className="flex h-full flex-col bg-[#0a0d11] text-neutral-200">
      {/* Brand */}
      <NavLink
        to={base}
        onClick={onNavigate}
        aria-label={`FT Mobiles ${ROLE_LABEL[profile.role]} panel`}
        className="flex items-center gap-3 px-6 pb-6 pt-7 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300"
      >
        <Logo variant="icon" height={40} color="#fff" className="shrink-0" aria-hidden="true" />
        <div className="min-w-0 leading-tight">
          <Logo variant="wordmark" height={14} color="#fff" aria-hidden="true" />
          <p className="mt-1.5 text-xs text-neutral-500">{ROLE_LABEL[profile.role]} panel</p>
        </div>
      </NavLink>

      {/* Menu */}
      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3">
        <ul className="space-y-1">
          {items.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.to === base}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `group relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[14px] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300 ${
                    isActive
                      ? "bg-white/[0.08] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]"
                      : "text-neutral-400 hover:bg-white/[0.04] hover:text-white"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && <span aria-hidden="true" className="absolute -left-3 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-sky-300" />}
                    <span className={isActive ? "text-sky-300" : "text-neutral-500 transition group-hover:text-neutral-300"}>
                      <Icon name={item.icon} />
                    </span>
                    {item.label}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      {/* User + logout */}
      <div className="m-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-sky-400/30 to-orange-400/30 text-sm font-medium text-white">{initial}</span>
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm text-white">{profile.name || "User"}</p>
            <p className="truncate text-xs text-neutral-500">{profile.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 py-2 text-[13px] text-neutral-300 transition hover:border-white/25 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300"
        >
          <Icon name="logout" />
          Log out
        </button>
      </div>
    </div>
  );
}