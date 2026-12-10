// The signed-in session, backed by the real API. The bearer token (held by the api client in sessionStorage)
// is the source of truth: on load we restore the session by calling /auth/me, so a refresh keeps you signed in
// and always reflects the server's current view of the account. Sign-in/password-change live in @/api/auth.
import * as React from "react";
import type { Role } from "@/mock/types";
import type { Session } from "@/api/auth";
import { getMe, logout } from "@/api/auth";
import { getToken } from "@/api/client";

export type { Session } from "@/api/auth";

interface Ctx {
  session: Session | null;
  initializing: boolean;
  signIn: (s: Session) => void;
  signOut: () => void;
  update: (patch: Partial<Session>) => void;
}
const SessionContext = React.createContext<Ctx | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = React.useState<Session | null>(null);
  const [initializing, setInitializing] = React.useState(true);

  React.useEffect(() => {
    let alive = true;
    if (!getToken()) { setInitializing(false); return; }
    getMe().then((s) => { if (alive) { setSession(s); setInitializing(false); } });
    return () => { alive = false; };
  }, []);

  const value = React.useMemo<Ctx>(() => ({
    session,
    initializing,
    signIn: (s) => setSession(s),
    signOut: () => { logout(); setSession(null); },
    update: (patch) => setSession((s) => (s ? { ...s, ...patch } : s)),
  }), [session, initializing]);

  if (initializing) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-paper text-base text-muted" role="status">
        Loading
      </div>
    );
  }
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const c = React.useContext(SessionContext);
  if (!c) throw new Error("useSession outside SessionProvider");
  return c;
}

/** Where each role lands after sign-in: staff share one shell filtered by role; passengers get the portal. */
export const homeFor = (role: Role) => (role === "PASSENGER" ? "/portal" : "/staff");
