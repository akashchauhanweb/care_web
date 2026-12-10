// Fake payment gateway (D-026). A demo-only card authorization step shown in front of the real
// POST /groups/{id}/payments for the card methods (Credit, Debit) and for a portal wallet top-up.
// Cash never routes through here (physical money at the desk), and a wallet CHARGE is not a card
// authorization — it is approved by the passenger in their portal, so it uses WalletChargeDialog
// (D-032), not this component. No card data is sent to the backend or stored anywhere: the fields
// below live only in this component's state; on a successful fake authorization the caller records
// the ordinary AK_PAYMENT row (or the wallet top-up). The auth code and masked last-4 are
// display-only — the Part-1 schema has no column for them (D-004).
import * as React from "react";
import { CreditCard, LoaderCircle, Lock, ShieldCheck } from "lucide-react";
import type { PaymentMethod } from "@/mock/types";
import { money, titleCase } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";

type Kind = "PAYMENT" | "REFUND";
type Status = "entry" | "processing" | "approved";

/** Luhn check — real digits only, so the demo can reject an obviously bogus number. */
function luhnOk(digits: string) {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
    alt = !alt;
  }
  return digits.length >= 13 && sum % 10 === 0;
}

const groups4 = (digits: string) => digits.replace(/(.{4})/g, "$1 ").trim();
const randomAuth = () => "AUTH-" + Math.random().toString(16).slice(2, 8).toUpperCase();

export function PaymentGateway({
  open, amount, method, kind, onApproved, onClose,
}: {
  open: boolean;
  amount: number;
  method: PaymentMethod; // CREDIT | DEBIT — a card terminal; never CASH or WALLET
  kind: Kind;
  // Runs the real payment write once the fake authorization clears. Returns whether it landed.
  onApproved: () => Promise<boolean>;
  onClose: () => void;
}) {
  const [status, setStatus] = React.useState<Status>("entry");
  const [card, setCard] = React.useState("");
  const [name, setName] = React.useState("");
  const [exp, setExp] = React.useState("");
  const [cvc, setCvc] = React.useState("");
  const [tried, setTried] = React.useState(false);
  const [auth, setAuth] = React.useState("");
  // Captured when the charge clears: the caller often clears its amount field on success, so the
  // approved panel reads this frozen copy rather than the live (by then empty) prop.
  const [charged, setCharged] = React.useState(0);

  // Reset to a clean terminal every time it opens.
  React.useEffect(() => {
    if (open) { setStatus("entry"); setCard(""); setName(""); setExp(""); setCvc(""); setTried(false); setAuth(""); setCharged(0); }
  }, [open]);

  const digits = card.replace(/\D/g, "");
  const last4 = digits.slice(-4);
  const cardErr = !digits ? "Enter a card number." : !luhnOk(digits) ? "That card number is not valid." : undefined;
  const expErr = !/^\d{2}\/\d{2}$/.test(exp) ? "Use MM/YY." : Number(exp.slice(0, 2)) < 1 || Number(exp.slice(0, 2)) > 12 ? "Month is 01–12." : undefined;
  const cvcErr = !/^\d{3,4}$/.test(cvc) ? "3 or 4 digits." : undefined;
  const cardReady = !cardErr && !expErr && !cvcErr;

  const verb = kind === "REFUND" ? "Refund" : "Charge";
  const past = kind === "REFUND" ? "Refunded" : "Charged";
  // Once approved the caller may have cleared its amount field, so the header reads the frozen copy.
  const headerAmount = status === "approved" ? charged : amount;

  async function authorize() {
    setTried(true);
    if (!cardReady) return;
    setCharged(amount);
    setStatus("processing");
    // Fake processor round-trip. Nothing leaves the browser here.
    await new Promise((r) => setTimeout(r, 1100));
    const ok = await onApproved();
    if (ok) { setAuth(randomAuth()); setStatus("approved"); }
    else onClose(); // the real write failed; useWrite already surfaced the reason
  }

  return (
    // While the fake processor is "working", a close request (Escape, overlay, the corner X) is ignored
    // so the authorization is never interrupted mid-flight; every other state closes normally.
    <Dialog open={open} onOpenChange={(o) => { if (!o && status !== "processing") onClose(); }}>
      <DialogContent className="max-w-sm">
        <div className="mb-5 flex items-center gap-2.5">
          <span className="inline-flex size-9 items-center justify-center rounded-md bg-navy-700 text-white">
            <CreditCard className="size-4.5" aria-hidden />
          </span>
          <div>
            <p className="font-mono text-xs tracking-wide text-muted">CARE SECURE PAY</p>
            <DialogTitle className="text-md">{verb} {money(headerAmount)}</DialogTitle>
          </div>
        </div>

        {status === "approved" ? (
          <div className="flex flex-col items-center py-4 text-center">
            <span className="mb-3 inline-flex size-12 items-center justify-center rounded-full bg-success-soft"><ShieldCheck className="size-6 text-sea" aria-hidden /></span>
            <p className="text-md font-medium text-ink">{past} {money(charged)}</p>
            <p className="mt-1 text-base text-ink-2">{titleCase(method)}{last4 ? ` ending ${last4}` : ""} · authorization <span className="font-mono text-ink">{auth}</span></p>
            <DialogFooter className="mt-6 w-full justify-center"><Button variant="primary" onClick={onClose}>Done</Button></DialogFooter>
          </div>
        ) : status === "processing" ? (
          <div className="flex flex-col items-center py-8 text-center" aria-live="polite">
            <LoaderCircle className="size-7 animate-spin text-sea" aria-hidden />
            <p className="mt-3 text-base text-ink-2">Contacting the processor…</p>
          </div>
        ) : (
          <form noValidate onSubmit={(e) => { e.preventDefault(); authorize(); }} className="flex flex-col gap-1">
            <Field id="pg-card" label="Card number" error={tried ? cardErr : undefined}>
              <Input inputMode="numeric" autoComplete="off" placeholder="4242 4242 4242 4242" value={groups4(digits)}
                onChange={(e) => setCard(e.target.value.replace(/\D/g, "").slice(0, 16))} className="font-mono tracking-wide" />
            </Field>
            <Field id="pg-name" label="Name on card" optional>
              <Input autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field id="pg-exp" label="Expiry" error={tried ? expErr : undefined}>
                <Input inputMode="numeric" autoComplete="off" placeholder="MM/YY" value={exp}
                  onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 4); setExp(v.length > 2 ? `${v.slice(0, 2)}/${v.slice(2)}` : v); }} className="font-mono" />
              </Field>
              <Field id="pg-cvc" label="CVC" error={tried ? cvcErr : undefined}>
                <Input inputMode="numeric" autoComplete="off" placeholder="123" value={cvc}
                  onChange={(e) => setCvc(e.target.value.replace(/\D/g, "").slice(0, 4))} className="font-mono" />
              </Field>
            </div>
            <DialogFooter className="mt-4">
              <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
              <Button type="submit" variant="primary"><Lock aria-hidden />{verb} {money(amount)}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
