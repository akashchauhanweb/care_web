// Self-service password recovery via the security question (D-039). Step 1: enter the
// username to fetch the account's question. Step 2: answer it and choose a new password.
// The server verifies the answer (bcrypt, case-insensitive) and sets the new password;
// the user types their own password here.
import * as React from "react";
import { Navigate, useNavigate } from "react-router";
import { Check, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, PasswordInput } from "@/components/ui/input";
import { ErrorSummary } from "@/components/domain/states";
import { cn } from "@/lib/cn";
import { recoveryQuestion, recoveryReset } from "@/api/auth";
import { ApiError } from "@/api/client";
import { useSession } from "@/app/session";
import { AuthLayout } from "./AuthLayout";

export function ForgotPasswordPage() {
  const nav = useNavigate();
  const { session } = useSession();
  const [step, setStep] = React.useState<"username" | "answer" | "done">("username");
  const [username, setUsername] = React.useState("");
  const [question, setQuestion] = React.useState("");
  const [answer, setAnswer] = React.useState("");
  const [pw, setPw] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [submitted, setSubmitted] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [serverErr, setServerErr] = React.useState<string | null>(null);
  React.useEffect(() => { document.title = "Recover your password, CARE Cruise"; }, []);

  if (session) return <Navigate to="/" replace />;

  const localPart = username.split("@")[0].toLowerCase();
  const rules = [
    { id: "len", ok: pw.length >= 10, label: "At least 10 characters" },
    { id: "mix", ok: /[A-Za-z]/.test(pw) && /\d/.test(pw), label: "A letter and a number" },
    { id: "own", ok: pw.length > 0 && !!localPart && !pw.toLowerCase().includes(localPart), label: "Not your username" },
  ];
  const allOk = rules.every((r) => r.ok);
  const match = confirm.length > 0 && pw === confirm;
  const answerOk = answer.trim().length >= 1;
  const errors = submitted && step === "answer" ? [
    ...(!answerOk ? [{ fieldId: "answer", message: "Enter your answer." }] : []),
    ...(!allOk ? [{ fieldId: "new-pw", message: "The new password does not meet every rule." }] : []),
    ...(!match ? [{ fieldId: "confirm-pw", message: "The two passwords do not match." }] : []),
  ] : [];

  async function lookup(e: React.FormEvent) {
    e.preventDefault();
    setServerErr(null);
    if (!username.trim()) return setServerErr("Enter your email or username.");
    setBusy(true);
    try {
      const q = await recoveryQuestion(username.trim());
      setQuestion(q);
      setStep("answer");
      setSubmitted(false);
    } catch (ex) {
      setServerErr(ex instanceof ApiError ? ex.detail : "Could not look up that account. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function reset(e: React.FormEvent) {
    e.preventDefault();
    setSubmitted(true); setServerErr(null);
    if (!answerOk || !allOk || !match) return;
    setBusy(true);
    try {
      await recoveryReset(username.trim(), answer.trim(), pw);
      setStep("done");
    } catch (ex) {
      setBusy(false);
      setServerErr(ex instanceof ApiError ? ex.detail : "Could not reset the password. Try again.");
    }
  }

  if (step === "done") {
    return (
      <AuthLayout>
        <h1 className="font-display text-h2 text-ink">Password reset</h1>
        <p className="mt-2 text-base text-ink-2">Your new password is set. Sign in with it to continue.</p>
        <Button size="xl" variant="primary" className="mt-8 w-full" onClick={() => nav("/login", { replace: true })}>Go to sign in</Button>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <h1 className="font-display text-h2 text-ink">Recover your password</h1>
      <p className="mt-2 text-base text-ink-2">
        {step === "username"
          ? "Enter your email or username. We will ask the security question you set."
          : "Answer your security question and choose a new password."}
      </p>
      {serverErr ? <p role="alert" className="mt-6 rounded-md bg-danger-soft px-4 py-3 text-base text-ink">{serverErr}</p> : null}

      {step === "username" ? (
        <form onSubmit={lookup} noValidate className="mt-8 flex flex-col gap-2">
          <Field id="username" label="Email or username">
            <Input name="username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} className="h-11" autoFocus />
          </Field>
          <Button type="submit" size="xl" variant="primary" loading={busy} className="mt-2 w-full">{busy ? "Looking up" : "Continue"}</Button>
        </form>
      ) : (
        <form onSubmit={reset} noValidate className="mt-6 flex flex-col gap-2">
          <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
          <div className="mt-2"><ErrorSummary errors={errors} /></div>
          <Field id="answer" label={question} error={submitted && !answerOk ? "Enter your answer." : undefined}>
            <Input autoComplete="off" value={answer} onChange={(e) => setAnswer(e.target.value)} className="h-11" autoFocus />
          </Field>
          <Field id="new-pw" label="New password" error={submitted && !allOk ? "Meet every rule below." : undefined}>
            <PasswordInput autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className="h-11" />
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
          <Button type="submit" size="xl" variant="primary" loading={busy} className="mt-2 w-full">{busy ? "Saving" : "Reset password"}</Button>
        </form>
      )}

      <button type="button" onClick={() => nav("/login")} className="mt-6 text-base text-sea underline-offset-4 hover:underline">Back to sign in</button>
    </AuthLayout>
  );
}
