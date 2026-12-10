// Forced password change on first sign-in (MUST_CHANGE_PASSWORD = 'T'). The server makes the real change;
// these live rules mirror a sensible policy for instant feedback. The current (temporary) password comes from
// the login step via router state; on a direct visit we ask for it.
import * as React from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { Check, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, PasswordInput } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorSummary } from "@/components/domain/states";
import { SECURITY_QUESTIONS, CUSTOM_QUESTION } from "./security-questions";
import { cn } from "@/lib/cn";
import { changePassword } from "@/api/auth";
import { ApiError } from "@/api/client";
import { homeFor, useSession } from "@/app/session";
import { AuthLayout } from "./AuthLayout";

export function SetPasswordPage() {
  const { session, update, signOut } = useSession();
  const nav = useNavigate();
  const loc = useLocation();
  const stateCurrent = (loc.state as { currentPassword?: string } | null)?.currentPassword;
  const [current, setCurrent] = React.useState(stateCurrent ?? "");
  const needCurrent = !stateCurrent;
  const [pw, setPw] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [qChoice, setQChoice] = React.useState("");
  const [customQ, setCustomQ] = React.useState("");
  const [answer, setAnswer] = React.useState("");
  const [submitted, setSubmitted] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [serverErr, setServerErr] = React.useState<string | null>(null);
  React.useEffect(() => { document.title = "Choose a new password, CARE Cruise"; }, []);

  if (!session) return <Navigate to="/login" replace />;
  if (!session.mustChangePassword && !busy) return <Navigate to={homeFor(session.role)} replace />;

  const isPassenger = session.role === "PASSENGER";
  const firstName = session.displayName.split(" ")[0];
  const localPart = session.username.split("@")[0].toLowerCase();
  const rules = [
    { id: "len", ok: pw.length >= 10, label: "At least 10 characters" },
    { id: "mix", ok: /[A-Za-z]/.test(pw) && /\d/.test(pw), label: "A letter and a number" },
    { id: "own", ok: pw.length > 0 && !pw.toLowerCase().includes(localPart), label: "Not your username" },
    { id: "new", ok: pw.length > 0 && pw !== current, label: "Different from your current password" },
  ];
  const allOk = rules.every((r) => r.ok);
  const match = confirm.length > 0 && pw === confirm;
  const effectiveQuestion = (qChoice === CUSTOM_QUESTION ? customQ : qChoice).trim();
  const questionOk = effectiveQuestion.length >= 3;
  const answerOk = answer.trim().length >= 2;
  const errors = submitted ? [
    ...(needCurrent && !current ? [{ fieldId: "current-pw", message: "Enter your current password." }] : []),
    ...(!allOk ? [{ fieldId: "new-pw", message: "The new password does not meet every rule." }] : []),
    ...(!match ? [{ fieldId: "confirm-pw", message: "The two passwords do not match." }] : []),
    ...(!questionOk ? [{ fieldId: "security-q", message: "Choose or write a security question." }] : []),
    ...(!answerOk ? [{ fieldId: "security-a", message: "Enter an answer to your security question." }] : []),
  ] : [];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitted(true); setServerErr(null);
    if ((needCurrent && !current) || !allOk || !match || !questionOk || !answerOk) return;
    setBusy(true);
    try {
      await changePassword(current, pw, { question: effectiveQuestion, answer: answer.trim() });
      update({ mustChangePassword: false });
      nav(homeFor(session!.role), { replace: true });
    } catch (ex) {
      setBusy(false);
      setServerErr(ex instanceof ApiError ? ex.detail : "Could not change the password. Try again.");
    }
  }

  return (
    <AuthLayout>
      <h1 className="font-display text-h2 text-ink">Choose a new password</h1>
      <p className="mt-2 text-base text-ink-2">
        {isPassenger ? `Welcome aboard, ${firstName}. Your first password was your date of birth.` : `Welcome, ${firstName}. You signed in with a temporary password.`} Choose your own to continue.
      </p>
      {serverErr ? <p role="alert" className="mt-6 rounded-md bg-danger-soft px-4 py-3 text-base text-ink">{serverErr}</p> : null}
      <div className="mt-6"><ErrorSummary errors={errors} /></div>
      <form onSubmit={submit} noValidate className="mt-6 flex flex-col gap-2">
        <input type="text" name="username" autoComplete="username" value={session.username} readOnly hidden />
        {needCurrent ? (
          <Field id="current-pw" label="Current password" error={submitted && !current ? "Enter your current password." : undefined}>
            <PasswordInput autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className="h-11" autoFocus />
          </Field>
        ) : null}
        <Field id="new-pw" label="New password" error={submitted && !allOk ? "Meet every rule below." : undefined}>
          <PasswordInput autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className="h-11" autoFocus={!needCurrent} />
        </Field>
        <ul className="-mt-1 mb-3 list-none space-y-1.5 p-0" aria-label="Password rules">
          {rules.map((r) => (
            <li key={r.id} className={cn("flex items-center gap-2 text-sm transition-colors duration-(--dur-short)", r.ok ? "text-success" : "text-ink-2")}>
              {r.ok ? <Check className="size-4" aria-hidden /> : <Circle className="size-4 text-muted" aria-hidden />}
              {r.label}<span className="sr-only">{r.ok ? ", met" : ", not met yet"}</span>
            </li>
          ))}
        </ul>
        <Field id="confirm-pw" label="Confirm new password" error={submitted && !match ? "The two passwords do not match." : undefined}>
          <PasswordInput autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="h-11" />
        </Field>

        <div className="mt-4 border-t border-rule pt-4">
          <p className="text-base text-ink-2">Set a security question. If you ever forget your password, answering it lets you set a new one. The answer is not case-sensitive.</p>
        </div>
        <Field id="security-q" label="Security question" error={submitted && !questionOk ? "Choose or write a security question." : undefined}>
          <Select value={qChoice} onValueChange={(v) => { setQChoice(v); if (v !== CUSTOM_QUESTION) setCustomQ(""); }}>
            <SelectTrigger id="security-q" className="h-11"><SelectValue placeholder="Choose a question" /></SelectTrigger>
            <SelectContent>
              {SECURITY_QUESTIONS.map((q) => <SelectItem key={q} value={q}>{q}</SelectItem>)}
              <SelectItem value={CUSTOM_QUESTION}>Write my own question</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        {qChoice === CUSTOM_QUESTION ? (
          <Field id="security-q-custom" label="Your question">
            <Input value={customQ} onChange={(e) => setCustomQ(e.target.value)} className="h-11" placeholder="Type your security question" maxLength={255} />
          </Field>
        ) : null}
        <Field id="security-a" label="Answer" error={submitted && !answerOk ? "Enter an answer to your security question." : undefined}>
          <Input autoComplete="off" value={answer} onChange={(e) => setAnswer(e.target.value)} className="h-11" />
        </Field>

        <Button type="submit" size="xl" variant="primary" loading={busy} className="mt-2 w-full">{busy ? "Saving" : "Save and continue"}</Button>
      </form>
      <button type="button" onClick={() => { signOut(); nav("/login"); }} className="mt-6 text-base text-sea underline-offset-4 hover:underline">Sign out instead</button>
    </AuthLayout>
  );
}
