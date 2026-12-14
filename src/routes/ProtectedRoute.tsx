import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { HOME_BY_ROLE, type Role } from "../service/authService";

interface Props {
  /** Roles allowed on this page. Omit to allow any signed-in user. */
  roles?: Role[];
  children: ReactNode;
}

export default function ProtectedRoute({ roles, children }: Props) {
  const { profile, loading } = useAuth();

  if (loading)
    return (
      <div className="grid min-h-screen place-items-center bg-[#06080b]">
        <span className="h-6 w-6 rounded-full border-2 border-neutral-700 border-t-white motion-safe:animate-spin" aria-label="Loading" />
      </div>
    );

  if (!profile) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(profile.role)) return <Navigate to={HOME_BY_ROLE[profile.role]} replace />;

  return <>{children}</>;
}