// Staff side of a wallet charge (D-032). The PENDING request is raised by the caller (in the click
// handler, so it is created exactly once); this dialog only watches it. It polls the request until the
// passenger approves or declines it in their portal, and closing while still waiting cancels it so no
// orphan stays pending. On approval the backend has already written the real payment; we just reload
// the group so the new row and balance show.
import * as React from "react";
import { ShieldCheck, Wallet, X } from "lucide-react";
import { cancelPaymentRequest, getPaymentRequest } from "@/api/wallet";
import { money } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "@/components/ui/dialog";

type Status = "waiting" | "approved" | "declined" | "cancelled";
const POLL_MS = 2500;

export function WalletChargeDialog({
  open, requestId, passengerName, amount, onApproved, onClose,
}: {
  open: boolean;
  requestId: number;
  passengerName: string;
  amount: number;
  onApproved: () => Promise<unknown>; // reload the group once the payment has landed
  onClose: () => void;
}) {
  const [status, setStatus] = React.useState<Status>("waiting");

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setStatus("waiting");

    const poll = async () => {
      try {
        const pr = await getPaymentRequest(requestId);
        if (cancelled) return;
        if (pr.status === "APPROVED") { clearInterval(timer); setStatus("approved"); await onApproved(); }
        else if (pr.status === "DECLINED") { clearInterval(timer); setStatus("declined"); }
        else if (pr.status === "CANCELLED") { clearInterval(timer); setStatus("cancelled"); }
      } catch { /* transient network hiccup — keep polling */ }
    };
    const timer = window.setInterval(poll, POLL_MS);
    void poll(); // check once immediately

    return () => { cancelled = true; clearInterval(timer); };
  }, [open, requestId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Giving up while the request is still pending withdraws it, so nothing orphans as PENDING.
  async function dismiss() {
    if (status === "waiting") {
      try { await cancelPaymentRequest(requestId); } catch { /* may have just resolved; ignore */ }
    }
    onClose();
  }

  const title = status === "approved" ? "Payment approved"
    : status === "declined" ? "Payment declined"
    : status === "cancelled" ? "Request withdrawn" : `Charge ${money(amount)} to a wallet`;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) void dismiss(); }}>
      <DialogContent className="max-w-sm">
        <div className="mb-5 flex items-center gap-2.5">
          <span className="inline-flex size-9 items-center justify-center rounded-md bg-navy-700 text-white"><Wallet className="size-4.5" aria-hidden /></span>
          <div>
            <p className="font-mono text-xs tracking-wide text-muted">CARE WALLET</p>
            <DialogTitle className="text-md">{title}</DialogTitle>
          </div>
        </div>

        {status === "approved" ? (
          <div className="flex flex-col items-center py-4 text-center">
            <span className="mb-3 inline-flex size-12 items-center justify-center rounded-full bg-success-soft"><ShieldCheck className="size-6 text-sea" aria-hidden /></span>
            <p className="text-md font-medium text-ink">{money(amount)} paid from {passengerName}’s wallet</p>
            <DialogFooter className="mt-6 w-full justify-center"><Button variant="primary" onClick={onClose}>Done</Button></DialogFooter>
          </div>
        ) : status === "declined" || status === "cancelled" ? (
          <div className="flex flex-col items-center py-4 text-center">
            <span className="mb-3 inline-flex size-12 items-center justify-center rounded-full bg-paper-2"><X className="size-6 text-ink-2" aria-hidden /></span>
            <p className="text-base text-ink-2">{status === "declined" ? `${passengerName} declined this payment.` : "The request was withdrawn."}</p>
            <DialogFooter className="mt-6 w-full justify-center"><Button variant="secondary" onClick={onClose}>Close</Button></DialogFooter>
          </div>
        ) : (
          <div className="flex flex-col items-center py-6 text-center" aria-live="polite">
            <span className="mb-4 size-8 animate-spin rounded-full border-2 border-rule border-t-sea" aria-hidden />
            <p className="text-base text-ink">Waiting for {passengerName} to approve</p>
            <p className="mt-1 text-sm text-muted">A request for {money(amount)} was sent to their CARE Wallet. They approve or decline it in the portal.</p>
            <DialogFooter className="mt-6 w-full justify-center"><Button variant="ghost" onClick={() => void dismiss()}>Cancel request</Button></DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
