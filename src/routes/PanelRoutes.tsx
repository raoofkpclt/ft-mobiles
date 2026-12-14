import type { ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { NAV_BY_ROLE } from "../config/navigation";
import type { Role } from "../service/authService";
import PlaceholderPage from "../page/common/placeholderPage";

interface Props {
  role: Role;
  /** Real pages keyed by their path from NAV_BY_ROLE, e.g. { "/admin/staff": <StaffManagement /> }. Anything missing shows a placeholder. */
  pages?: Record<string, ReactNode>;
}

/** Builds the inner routes of a panel from the same list the sidebar uses. */
export default function PanelRoutes({ role, pages = {} }: Props) {
  const items = NAV_BY_ROLE[role];
  const base = items[0].to;

  return (
    <Routes>
      {items.map((item, i) => {
        const element = pages[item.to] ?? <PlaceholderPage title={item.label} />;
        return i === 0 ? (
          <Route key={item.to} index element={element} />
        ) : (
          <Route key={item.to} path={item.to.slice(base.length + 1)} element={element} />
        );
      })}
      <Route path="*" element={<Navigate to={base} replace />} />
    </Routes>
  );
}