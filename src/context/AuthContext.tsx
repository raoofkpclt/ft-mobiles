import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { AuthService, type UserProfile } from "../service/authService";

interface AuthValue {
  profile: UserProfile | null;
  loading: boolean; // true until Firebase has restored (or not) the session
  setProfile: (p: UserProfile | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(
    () => AuthService.onAuthChange((p) => { setProfile(p); setLoading(false); }),
    []
  );

  const logout = async () => { await AuthService.logout(); setProfile(null); };

  return <AuthContext.Provider value={{ profile, loading, setProfile, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
