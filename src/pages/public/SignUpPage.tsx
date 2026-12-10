// Self sign-up for guests (self-service booking, phase 1). A visitor creates their own
// login and can then book without going through staff. Talks to POST /auth/register: a
// returning guest already on file is matched by email and linked to their history; a new
// guest gets a fresh passenger record. The guest picks their own password, so there is no
// forced change on first sign-in. On success they are signed straight in and sent on to
// wherever they were headed (the `next` param), or the portal.
import * as React from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, PasswordInput } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TODAY_ISO } from "@/lib/format";
import type { Gender } from "@/mock/types";
import { register as apiRegister, type RegisterPayload } from "@/api/auth";
import { ApiError } from "@/api/client";
import { homeFor, useSession } from "@/app/session";
import { AuthLayout } from "./AuthLayout";

type Form = Omit<RegisterPayload, "gender"> & { gender: Gender | "" };

const EMPTY: Form = {
  first_name: "", last_name: "", email: "", password: "", date_of_birth: "", gender: "",
  nationality: "", phone: "", street_address: "", city: "", state: "", country: "", postal_code: "",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SignUpPage() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = params.get("next") || "/portal";
  const { session, signIn } = useSession();
  const [f, setF] = React.useState<Form>(EMPTY);
  const [err, setErr] = React.useState<{ field: keyof Form | "form"; msg: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { document.title = "Create your account, CARE Cruise"; }, []);

  if (session && !busy) return <Navigate to={session.mustChangePassword ? "/set-password" : homeFor(session.role)} replace />;

  const set = (k: keyof Form) => (v: string) => { setF((s) => ({ ...s, [k]: v })); setErr(null); };

  function validate(): { field: keyof Form; msg: string } | null {
    if (!f.first_name.trim()) return { field: "first_name", msg: "Enter your first name." };
    if (!f.last_name.trim()) return { field: "last_name", msg: "Enter your last name." };
    if (!EMAIL_RE.test(f.email.trim())) return { field: "email", msg: "Enter an email like name@example.com." };
    if (f.password.length < 8) return { field: "password", msg: "Use at least 8 characters." };
    if (!f.date_of_birth) return { field: "date_of_birth", msg: "Enter your date of birth." };
    if (f.date_of_birth > TODAY_ISO) return { field: "date_of_birth", msg: "Date of birth can't be in the future." };
    if (!f.gender) return { field: "gender", msg: "Choose one." };
    if (!f.nationality.trim()) return { field: "nationality", msg: "Enter your nationality." };
    if (f.phone.trim().length < 7) return { field: "phone", msg: "Enter a phone number." };
    if (!f.street_address.trim()) return { field: "street_address", msg: "Enter your address." };
    if (!f.city.trim()) return { field: "city", msg: "Enter your city." };
    if (!f.country.trim()) return { field: "country", msg: "Enter your country." };
    return null;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const bad = validate();
    if (bad) return setErr(bad);
    setErr(null); setBusy(true);
    const payload: RegisterPayload = {
      ...f,
      gender: f.gender as Gender,
      first_name: f.first_name.trim(), last_name: f.last_name.trim(), email: f.email.trim(),
      nationality: f.nationality.trim(), phone: f.phone.trim(), street_address: f.street_address.trim(),
      city: f.city.trim(), country: f.country.trim(),
      state: f.state?.trim() || undefined, postal_code: f.postal_code?.trim() || undefined,
    };
    try {
      const s = await apiRegister(payload);
      signIn(s);
      nav(next, { replace: true });
    } catch (ex) {
      setBusy(false);
      setErr({ field: "form", msg: ex instanceof ApiError ? ex.detail : "Something went wrong. Try again." });
    }
  }

  return (
    <AuthLayout>
      <h1 className="font-display text-h2 text-ink">Create your account</h1>
      <p className="mt-2 text-base text-ink-2">Book your own voyage and manage it from your portal. Sailed with us before? Use the same email and we'll bring your bookings across.</p>
      {err?.field === "form" ? <p role="alert" className="mt-6 rounded-md bg-danger-soft px-4 py-3 text-base text-ink">{err.msg}</p> : null}

      <form onSubmit={submit} noValidate className="mt-7 grid grid-cols-2 gap-x-4 gap-y-1">
        <Field id="first_name" label="First name" error={err?.field === "first_name" ? err.msg : undefined}>
          <Input autoComplete="given-name" value={f.first_name} onChange={(e) => set("first_name")(e.target.value)} autoFocus />
        </Field>
        <Field id="last_name" label="Last name" error={err?.field === "last_name" ? err.msg : undefined}>
          <Input autoComplete="family-name" value={f.last_name} onChange={(e) => set("last_name")(e.target.value)} />
        </Field>
        <Field id="email" label="Email" className="col-span-2" error={err?.field === "email" ? err.msg : undefined}>
          <Input type="email" autoComplete="email" value={f.email} onChange={(e) => set("email")(e.target.value)} />
        </Field>
        <Field id="password" label="Password" className="col-span-2" helper="At least 8 characters." error={err?.field === "password" ? err.msg : undefined}>
          <PasswordInput autoComplete="new-password" value={f.password} onChange={(e) => set("password")(e.target.value)} />
        </Field>
        <Field id="date_of_birth" label="Date of birth" error={err?.field === "date_of_birth" ? err.msg : undefined}>
          <Input type="date" max={TODAY_ISO} value={f.date_of_birth} onChange={(e) => set("date_of_birth")(e.target.value)} />
        </Field>
        <Field id="gender" label="Gender" error={err?.field === "gender" ? err.msg : undefined}>
          <Select value={f.gender} onValueChange={set("gender")}>
            <SelectTrigger id="gender"><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="FEMALE">Female</SelectItem>
              <SelectItem value="MALE">Male</SelectItem>
              <SelectItem value="OTHER">Other</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field id="nationality" label="Nationality" error={err?.field === "nationality" ? err.msg : undefined}>
          <Input autoComplete="country-name" value={f.nationality} onChange={(e) => set("nationality")(e.target.value)} />
        </Field>
        <Field id="phone" label="Phone" error={err?.field === "phone" ? err.msg : undefined}>
          <Input type="tel" autoComplete="tel" value={f.phone} onChange={(e) => set("phone")(e.target.value)} />
        </Field>
        <Field id="street_address" label="Address" className="col-span-2" error={err?.field === "street_address" ? err.msg : undefined}>
          <Input autoComplete="street-address" value={f.street_address} onChange={(e) => set("street_address")(e.target.value)} />
        </Field>
        <Field id="city" label="City" error={err?.field === "city" ? err.msg : undefined}>
          <Input autoComplete="address-level2" value={f.city} onChange={(e) => set("city")(e.target.value)} />
        </Field>
        <Field id="state" label="State or province" optional>
          <Input autoComplete="address-level1" value={f.state} onChange={(e) => set("state")(e.target.value)} />
        </Field>
        <Field id="country" label="Country" error={err?.field === "country" ? err.msg : undefined}>
          <Input autoComplete="country-name" value={f.country} onChange={(e) => set("country")(e.target.value)} />
        </Field>
        <Field id="postal_code" label="Postal code" optional>
          <Input autoComplete="postal-code" value={f.postal_code} onChange={(e) => set("postal_code")(e.target.value)} />
        </Field>

        <Button type="submit" size="xl" variant="primary" loading={busy} className="col-span-2 mt-3 w-full">
          {busy ? "Creating your account" : "Create account"}
        </Button>
      </form>

      <p className="mt-6 text-base text-ink-2">
        Already have an account?{" "}
        <button type="button" onClick={() => nav("/login")} className="text-sea underline-offset-4 hover:underline">Sign in</button>
      </p>
    </AuthLayout>
  );
}
