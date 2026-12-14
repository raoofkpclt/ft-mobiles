import type { ReactNode } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import type { Role } from "./service/authService";
import { AuthProvider } from "./context/AuthContext";
import ProtectedRoute from "./routes/ProtectedRoute";
import PublicRoute from "./routes/PublicRoute";
import AppLayout from "./components/AppLayout";
import { NAV_BY_ROLE, PREFIX } from "./config/navigation";
import StaffManagement from "./page/admin/StaffManagement";
import ServiceManagement from "./page/common/ServiceJobs";
import Transactions from "./page/common/Transactions";
import NotFound from "./components/NotFound";
import Login from "./page/common/Login";
import Purchases from "./page/common/Purchases";
import Sales from "./page/common/Sales";
import Stock from "./page/common/Stock";
import Dashboard from "./page/common/Dashboard";
import  Profile from "./page/common/Profile";
import  SalesReport from "./page/admin/SalesReport";

function ComingSoon({ title }: { title: string }) {
  return (
    <div>
      <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">
        {title}
      </h1>
      <p className="mt-2 text-sm text-neutral-500">
        This page is not built yet.
      </p>
    </div>
  );
}

/* URL segment -> page. Swap each ComingSoon for your real page when it exists. */
const PAGES: Record<string, ReactNode> = {
  home: <Dashboard />,
  staff: <StaffManagement />,
  services: <ServiceManagement />,
  transactions: <Transactions />,
  attendance: <ComingSoon title="Attendance" />, // <-- new
  sales: <Sales />,
  purchases: <Purchases />,
  "sales-report": <SalesReport/>,
  stock: <Stock />,
  profile: <Profile/>,
};

const ROLES: Role[] = ["admin", "sales", "service", "sales_service"];

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route
            path="/login"
            element={
              <PublicRoute>
                <Login />
              </PublicRoute>
            }
          />

          {ROLES.map((role) => (
            <Route
              key={role}
              path={PREFIX[role]}
              element={
                <ProtectedRoute roles={[role]}>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<Navigate to="home" replace />} />
              {NAV_BY_ROLE[role].map((item) => {
                const key = item.to.split("/").pop()!;
                return (
                  <Route
                    key={key}
                    path={key}
                    element={PAGES[key] ?? <NotFound />}
                  />
                );
              })}
            </Route>
          ))}

          <Route path="*" element={<NotFound />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
