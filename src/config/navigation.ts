// import type { Role } from "../service/authService";

// export type IconName =
//   | "dashboard" | "staff" | "attendance" | "sales" | "service"
//   | "purchase" | "report" | "stock" | "transactions" | "profile";

// export type NavItem = { to: string; label: string; icon: IconName };

// export const ROLE_LABEL: Record<Role, string> = {
//   admin: "Admin",
//   sales: "Sales",
//   service: "Service",
//   sales_service: "Sales and service",
// };

// const PREFIX: Record<Role, string> = {
//   admin: "/admin",
//   sales: "/sales",
//   service: "/service",
//   sales_service: "/sales-service",
// };

// /* every page: the last part of the URL, its label and its icon */
// const PAGE = {
//   home: { path: "home", label: "Dashboard", icon: "dashboard" },
//   staff: { path: "staff", label: "Staff", icon: "staff" },
//   services: { path: "services", label: "Services", icon: "service" },
//   transactions: { path: "transactions", label: "Transactions", icon: "transactions" },
//   attendance: { path: "attendance", label: "Attendance", icon: "attendance" },
//   sales: { path: "sales", label: "Sales", icon: "sales" },
//   purchases: { path: "purchases", label: "Purchases", icon: "purchase" },
//   salesReport: { path: "sales-report", label: "Sales report", icon: "report" },
//   stock: { path: "stock", label: "Stock", icon: "stock" },
//   profile: { path: "profile", label: "Profile", icon: "profile" },
// } as const satisfies Record<string, { path: string; label: string; icon: IconName }>;

// type PageKey = keyof typeof PAGE;

// const build = (role: Role, keys: PageKey[]): NavItem[] =>
//   keys.map((k) => ({ to: `${PREFIX[role]}/${PAGE[k].path}`, label: PAGE[k].label, icon: PAGE[k].icon }));

// /* pages every staff role gets */
// const SALES_PAGES: PageKey[] = ["sales", "purchases", "stock"];
// const tail: PageKey[] = ["services", "transactions", "attendance", "profile"];

// /* the first item must be the dashboard: Sidebar matches it exactly */
// export const NAV_BY_ROLE: Record<Role, NavItem[]> = {
//   admin: build("admin", ["home", "staff", "services", "transactions", "purchases", "sales", "salesReport", "stock", "profile"]),
//   sales: build("sales", ["home", ...SALES_PAGES, ...tail]),
//   service: build("service", ["home", ...tail]),
//   sales_service: build("sales_service", ["home", ...SALES_PAGES, ...tail]),
// };

// export { PREFIX };

import type { Role } from "../service/authService";

export type IconName =
  | "dashboard" | "staff" | "attendance" | "sales" | "service"
  | "purchase" | "report" | "stock" | "transactions" | "recharge" | "profile";

export type NavItem = { to: string; label: string; icon: IconName };

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin",
  sales: "Sales",
  service: "Service",
  sales_service: "Sales and service",
};

const PREFIX: Record<Role, string> = {
  admin: "/admin",
  sales: "/sales",
  service: "/service",
  sales_service: "/sales-service",
};

/* every page: the last part of the URL, its label and its icon */
const PAGE = {
  home: { path: "home", label: "Dashboard", icon: "dashboard" },
  staff: { path: "staff", label: "Staff", icon: "staff" },
  services: { path: "services", label: "Services", icon: "service" },
  transactions: { path: "transactions", label: "Transactions", icon: "transactions" },
  recharge: { path: "recharge", label: "Recharge", icon: "recharge" },
  attendance: { path: "attendance", label: "Attendance", icon: "attendance" },
  sales: { path: "sales", label: "Sales", icon: "sales" },
  purchases: { path: "purchases", label: "Purchases", icon: "purchase" },
  salesReport: { path: "sales-report", label: "Sales report", icon: "report" },
  stock: { path: "stock", label: "Stock", icon: "stock" },
  profile: { path: "profile", label: "Profile", icon: "profile" },
} as const satisfies Record<string, { path: string; label: string; icon: IconName }>;

type PageKey = keyof typeof PAGE;

const build = (role: Role, keys: PageKey[]): NavItem[] =>
  keys.map((k) => ({ to: `${PREFIX[role]}/${PAGE[k].path}`, label: PAGE[k].label, icon: PAGE[k].icon }));

/* pages every staff role gets */
const SALES_PAGES: PageKey[] = ["sales", "purchases", "stock"];
const tail: PageKey[] = ["services", "transactions", "recharge", "attendance", "profile"];

/* the first item must be the dashboard: Sidebar matches it exactly */
export const NAV_BY_ROLE: Record<Role, NavItem[]> = {
  admin: build("admin", ["home", "staff", "services", "transactions", "recharge", "purchases", "sales", "salesReport", "stock", "profile"]),
  sales: build("sales", ["home", ...SALES_PAGES, ...tail]),
  service: build("service", ["home", ...tail]),
  sales_service: build("sales_service", ["home", ...SALES_PAGES, ...tail]),
};

export { PREFIX };