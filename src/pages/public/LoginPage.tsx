// Sign in for staff and passengers (handoff section 4). Passengers use their booking email; staff use their username.
// Talks to the real API: the server checks the password and returns the session. The demo accounts below are the
// seeded logins (scripts/seed_demo_v2.py + scripts/seed_demo_accounts.py) — handy for the demo, same credentials the
// server expects. Passenger passwords are the date of birth, ddmmyyyy.
import * as React from "react";
import { useNavigate, Navigate } from "react-router";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, PasswordInput } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { login as apiLogin } from "@/api/auth";
import { ApiError } from "@/api/client";
import { homeFor, useSession } from "@/app/session";
import { AuthLayout } from "./AuthLayout";

const demo = [
  { login: "admin@care.test", pw: "Admin#12345", note: "Admin" },
  { login: "yun.agent", pw: "Admin#123456", note: "Staff, trips and bookings" },
  { login: "agent1@care.test", pw: "Agent#123456", note: "Booking agent" },
  { login: "ben.okafor43@example.com", pw: "19121963", note: "Passenger, CARE Aurora booking" },
  { login: "marina.delgado0@example.com", pw: "25091988", note: "Passenger, first sign-in" },
];

export function LoginPage() {
  const nav = useNavigate();
  const { session, signIn } = useSession();
  const [login, setLogin] = React.useState("");
  const [pw, setPw] = React.useState("");
  const [err, setErr] = React.useState<{ field: "login" | "pw" | "form"; msg: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { document.title = "Sign in, CARE Cruise"; }, []);

  if (session && !busy) return <Navigate to={session.mustChangePassword ? "/set-password" : homeFor(session.role)} replace />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!login.trim()) return setErr({ field: "login", msg: "Enter your email or username." });
    if (!pw) return setErr({ field: "pw", msg: "Enter your password." });
    setErr(null); setBusy(true);
    try {
      const s = await apiLogin(login.trim(), pw);
      signIn(s);
      if (s.mustChangePassword) nav("/set-password", { replace: true, state: { currentPassword: pw } });
      else nav(homeFor(s.role), { replace: true });
    } catch (ex) {
      setBusy(false);
      if (ex instanceof ApiError && ex.status === 401) {
        setErr({ field: "pw", msg: "That email or username and password do not match. Check them and try again." });
      } else {
        setErr({ field: "form", msg: ex instanceof ApiError ? ex.detail : "Something went wrong. Try again." });
      }
    }
  }

  function fill(l: string, p: string) { setLogin(l); setPw(p); setErr(null); }

  return (
    <AuthLayout>
      <h1 className="font-display text-h2 text-ink">Sign in</h1>
      <p className="mt-2 text-base text-ink-2">Guests use the email on their booking. Staff use their CARE username.</p>
      {err?.field === "form" ? <p role="alert" className="mt-6 rounded-md bg-danger-soft px-4 py-3 text-base text-ink">{err.msg}</p> : null}
      <form onSubmit={submit} noValidate className="mt-8 flex flex-col gap-2">
        <Field id="login" label="Email or username" error={err?.field === "login" ? err.msg : undefined}>
          <Input name="username" autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} className="h-11" autoFocus />
        </Field>
        <Field id="password" label="Password" error={err?.field === "pw" ? err.msg : undefined}>
          <PasswordInput name="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} className="h-11" />
        </Field>
        <Button type="submit" size="xl" variant="primary" loading={busy} className="mt-2 w-full">{busy ? "Signing in" : "Sign in"}</Button>
      </form>

      <div className="mt-6">
        <button type="button" onClick={() => nav("/forgot-password")} className="text-base text-sea underline-offset-4 hover:underline">Forgot password?</button>
      </div>

      <DemoAccounts onPick={fill} />
    </AuthLayout>
  );
}

function DemoAccounts({ onPick }: { onPick: (login: string, pw: string) => void }) {
  const [open, setOpen] = React.useState(true);
  return (
    <section className="mt-10 border-t border-rule pt-5" aria-label="Demo accounts">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center justify-between text-left">
        <span id="demo-title" className="text-sm font-medium text-ink">Demo accounts</span>
        <ChevronDown className={cn("size-4 text-muted transition-transform duration-(--dur-short)", open && "rotate-180")} aria-hidden />
      </button>
      {open ? (
        <>
          <p className="mt-1 text-sm text-muted">Seeded logins. Pick one to fill the form.</p>
          <ul className="mt-3 list-none divide-y divide-rule p-0">
            {demo.map((d) => (
              <li key={d.login}>
                <button type="button" onClick={() => onPick(d.login, d.pw)} className="-mx-1 flex w-full items-center justify-between gap-4 rounded-xs px-1 py-2 text-left hover:bg-paper-2">
                  <span className="min-w-0">
                    <span className="block truncate font-mono text-sm text-ink">{d.login}</span>
                    <span className="block text-xs text-muted">{d.note}</span>
                  </span>
                  <span className="font-mono text-xs text-ink-2">{d.pw}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
