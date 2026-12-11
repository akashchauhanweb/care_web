// Guest self-service checkout (self-service booking, phase 2). A signed-in passenger
// books a cabin for themselves and their party, then pays — cabin → party → pay →
// confirmed. One POST /me/bookings does the real work atomically (group, cabin under
// the §7 lock, occupants, payment); this page just gathers the choices. Companions are
// resolved by a typed email (never a search of the passenger base).
import * as React from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { ArrowLeft, Check, ChevronRight, CircleCheck, Plus, Trash2 } from "lucide-react";
import { dateRange, money, nights as fmtNights } from "@/lib/format";
import { cn } from "@/lib/cn";
import { DeckMap, type DeckCabin } from "@/components/domain/deck-map";
import { Button } from "@/components/ui/button";
import { Field, Label } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiError } from "@/api/client";
import { getVoyage, type CatalogVoyageDetail } from "@/api/catalog";
import { getMyProfile, type MyProfile } from "@/api/portal";
import { getMyWallet } from "@/api/wallet";
import { PaymentGateway } from "@/components/booking/payment-gateway";
import { createBooking, lookupPassenger, checkPhoneAvailable, type BookingResult, type CompanionPayload } from "@/api/self-booking";
import type { CatalogPackage, CatalogEntertainment } from "@/api/catalog";
import { Checkbox } from "@/components/ui/choice";
import type { Gender } from "@/mock/types";
import { PublicHeader } from "./ExplorePages";

type Step = "cabin" | "party" | "extras" | "pay" | "done";

let companionSeq = 0;

interface Companion {
  id: string;
  email: string;
  status: "idle" | "looking" | "found" | "new";
  foundName?: string;
  foundDob?: string;
  first_name: string;
  last_name: string;
  date_of_birth: string;
  gender: Gender | "";
  phone: string;
  error?: string;
  phoneError?: string;
}
const blankCompanion = (): Companion => ({ id: `c${companionSeq++}`, email: "", status: "idle", first_name: "", last_name: "", date_of_birth: "", gender: "", phone: "" });

/** One member of the party for the extras grid: a stable id (so selections survive a guest
 *  being removed or reordered), a display name, and the birth date that drives age gating. */
interface PartyGuest { id: string; name: string; dob: string }

function ageAtStart(dobIso: string, startIso: string): number {
  const d = new Date(dobIso), s = new Date(startIso);
  let a = s.getFullYear() - d.getFullYear();
  if (s.getMonth() < d.getMonth() || (s.getMonth() === d.getMonth() && s.getDate() < d.getDate())) a -= 1;
  return a;
}

const STEPS: [Step, string][] = [["cabin", "Cabin"], ["party", "Your party"], ["extras", "Extras"], ["pay", "Payment"]];

export function BookingWizard() {
  const { tripId } = useParams();
  const [params] = useSearchParams();

  const [d, setD] = React.useState<CatalogVoyageDetail | null>(null);
  const [profile, setProfile] = React.useState<MyProfile | null>(null);
  const [walletBalance, setWalletBalance] = React.useState<number | null>(null);
  const [loadErr, setLoadErr] = React.useState<string | null>(null);

  const [step, setStep] = React.useState<Step>("cabin");
  const [cabinId, setCabinId] = React.useState<number | null>(params.get("cabin") ? Number(params.get("cabin")) : null);
  const [companions, setCompanions] = React.useState<Companion[]>([]);
  // Extras the guest picked, keyed "<itemId>#<partyGuestId>" so a selection is tied to a
  // specific guest and survives companions being added, removed or reordered.
  const [pkgPick, setPkgPick] = React.useState<Set<string>>(new Set());
  const [entPick, setEntPick] = React.useState<Set<string>>(new Set());
  // Activities default to all-selected. We remember which guests have already been defaulted,
  // so a guest added later (e.g. after switching to a bigger cabin) is defaulted too, without
  // disturbing the choices already made for the others.
  const entDefaultedGuests = React.useRef<Set<string>>(new Set());
  const [method, setMethod] = React.useState<"CARD" | "WALLET">("CARD");
  const [gateway, setGateway] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<BookingResult | null>(null);

  React.useEffect(() => { document.title = "Book your voyage, CARE Cruise"; }, []);
  React.useEffect(() => {
    let alive = true;
    Promise.all([getVoyage(Number(tripId)), getMyProfile(), getMyWallet().catch(() => null)])
      .then(([voyage, prof, wal]) => { if (alive) { setD(voyage); setProfile(prof); setWalletBalance(wal ? wal.balanceUsd : 0); } })
      .catch((e) => alive && setLoadErr(e instanceof ApiError ? e.detail : "Could not load this voyage."));
    return () => { alive = false; };
  }, [tripId]);

  if (loadErr) return <div className="min-h-dvh bg-harbor"><PublicHeader /><Centered>{loadErr}</Centered></div>;
  if (!d || !profile) return <div className="min-h-dvh bg-harbor"><PublicHeader /><Centered>Loading…</Centered></div>;

  const v = d.voyage;
  // Tolerate an older catalog response that predates the extras feature (no packages /
  // entertainment keys) so the step degrades to "nothing offered" instead of crashing.
  const packages = d.packages ?? [];
  const entertainment = d.entertainment ?? [];
  const cabin = cabinId != null ? d.cabins.find((c) => c.stateroomId === cabinId && !c.booked && c.pricePerNightUsd != null) : undefined;
  const beds = cabin?.beds ?? 1;
  const occupantCount = 1 + companions.length;

  // The party, in the order the backend seats it: lead (index 0), then companions. The
  // extras grid and the payload both read this; guest ids keep selections stable.
  const party: PartyGuest[] = [
    { id: "lead", name: `${profile.firstName} ${profile.lastName}`.trim(), dob: profile.dateOfBirth || "" },
    ...companions.map((c) => ({
      id: c.id,
      name: c.status === "found" ? (c.foundName ?? c.email) : `${c.first_name} ${c.last_name}`.trim() || c.email,
      dob: (c.status === "found" ? c.foundDob : c.date_of_birth) || "",
    })),
  ];
  // Keep only selections for a guest still in the party and still old enough for the item,
  // so a removed companion or an edited birth date can never be charged or sent.
  const guestById = new Map(party.map((g) => [g.id, g]));
  const oldEnough = (dob: string, minAge: number | null) => minAge == null || (!!dob && ageAtStart(dob, v.startDate) >= minAge);
  const validPkg = [...pkgPick].filter((k) => {
    const g = guestById.get(k.slice(k.indexOf("#") + 1));
    const pk = packages.find((p) => p.packageId === Number(k.slice(0, k.indexOf("#"))));
    return !!g && !!pk && oldEnough(g.dob, pk.minAge ?? 5);
  });
  const validEnt = [...entPick].filter((k) => {
    const g = guestById.get(k.slice(k.indexOf("#") + 1));
    const e = entertainment.find((x) => x.entertainmentId === Number(k.slice(0, k.indexOf("#"))));
    return !!g && !!e && oldEnough(g.dob, e.minAge);
  });

  // Pay-in-full estimate (the backend charges the same figure): cabin + per-pax surcharge,
  // plus any packages (per night or per trip, per guest). Activities are free to reserve.
  const adults = party.filter((g) => g.dob && ageAtStart(g.dob, v.startDate) >= 5).length;
  const cabinTotal = cabin?.pricePerNightUsd != null
    ? cabin.pricePerNightUsd * v.nights + (cabin.extraPricePerPaxNight ?? 0) * adults * v.nights
    : 0;
  const packagesTotal = validPkg.reduce((sum, k) => {
    const pk = packages.find((p) => p.packageId === Number(k.slice(0, k.indexOf("#"))));
    return pk ? sum + (pk.pricingUnit === "PER_NIGHT" ? pk.priceUsd * v.nights : pk.priceUsd) : sum;
  }, 0);
  const total = cabinTotal + packagesTotal;

  const stepIndex = STEPS.findIndex(([s]) => s === step);

  // Picking (or changing) the cabin drops any guests that no longer fit — switching a 2-bed
  // cabin down to a 1-bed one must not leave a stale companion row behind.
  const pickCabin = (id: number) => {
    setCabinId(id);
    const nb = d.cabins.find((c) => c.stateroomId === id)?.beds ?? 1;
    setCompanions((cs) => cs.slice(0, Math.max(0, nb - 1)));
  };

  // ---- party helpers ---- //
  const setComp = (i: number, patch: Partial<Companion>) => setCompanions((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const addCompanion = () => setCompanions((cs) => (cs.length < beds - 1 ? [...cs, blankCompanion()] : cs));
  const removeCompanion = (i: number) => setCompanions((cs) => cs.filter((_, j) => j !== i));

  async function lookup(i: number) {
    const email = companions[i].email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setComp(i, { error: "Enter a valid email." });
    if (email.toLowerCase() === profile!.email.toLowerCase()) return setComp(i, { error: "That's your own email — you're the lead." });
    setComp(i, { status: "looking", error: undefined });
    try {
      const r = await lookupPassenger(email);
      if (r.found && r.passenger) setComp(i, { status: "found", foundName: `${r.passenger.first_name} ${r.passenger.last_name}`, foundDob: r.passenger.date_of_birth });
      else setComp(i, { status: "new" });
    } catch (e) {
      setComp(i, { status: "idle", error: e instanceof ApiError ? e.detail : "Lookup failed." });
    }
  }

  // Check a new companion's phone against the passenger base as soon as they leave the field,
  // so a number already registered to someone else is caught here, not at payment.
  async function checkCompPhone(i: number) {
    const phone = companions[i].phone.trim();
    if (phone.length < 7) return;
    try {
      const available = await checkPhoneAvailable(phone);
      setComp(i, { phoneError: available ? undefined : "This phone is already registered to another guest." });
    } catch { /* a network hiccup here is non-blocking; the booking still backstops it */ }
  }

  const partyReady = companions.every((c) =>
    c.status === "found" || (c.status === "new" && c.first_name && c.last_name && c.date_of_birth && c.gender && c.phone.trim().length >= 7 && !c.phoneError));

  // The real write: build the payload and POST it. On success we land on the confirmation
  // step; on failure the reason is shown on the pay step. Returns whether it landed, so the
  // card gateway knows whether the fake authorization "cleared".
  async function doBooking(): Promise<boolean> {
    if (!cabin) return false;
    setErr(null);
    // Map each "<itemId>#<guestId>" selection to the guest's party index for the backend.
    const indexOf = new Map(party.map((g, i) => [g.id, i]));
    const group = (keys: string[]) => {
      const by = new Map<number, number[]>();
      for (const k of keys) {
        const itemId = Number(k.slice(0, k.indexOf("#")));
        const i = indexOf.get(k.slice(k.indexOf("#") + 1));
        if (i == null) continue;
        by.set(itemId, [...(by.get(itemId) ?? []), i]);
      }
      return by;
    };
    const payload = {
      trip_id: v.tripId,
      stateroom_id: cabin.stateroomId,
      payment_method: method,
      companions: companions.map<CompanionPayload>((c) => c.status === "found"
        ? { email: c.email.trim() }
        : { email: c.email.trim(), first_name: c.first_name, last_name: c.last_name, date_of_birth: c.date_of_birth, gender: c.gender as Gender, phone: c.phone.trim() }),
      packages: [...group(validPkg)].map(([package_id, guest_indexes]) => ({ package_id, guest_indexes })),
      reservations: [...group(validEnt)].map(([entertainment_id, guest_indexes]) => ({ entertainment_id, guest_indexes })),
    };
    try {
      const r = await createBooking(payload);
      setResult(r); setStep("done");
      return true;
    } catch (e) {
      setErr(e instanceof ApiError ? e.detail : "Booking failed. Please try again.");
      return false;
    }
  }

  // Card payments go through the fake card terminal first (D-026), which runs doBooking on a
  // cleared authorization — the same demo gateway the booking desk uses. Wallet is an account
  // balance debit, not a card, so it books directly (as the desk's wallet charges do).
  async function confirm() {
    if (!cabin) return;
    if (method === "CARD") { setGateway(true); return; }
    setBusy(true);
    const ok = await doBooking();
    if (!ok) setBusy(false);
  }

  const togglePkg = (key: string) => setPkgPick((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const toggleEnt = (key: string) => setEntPick((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });

  // "Select all" for activities: every guest old enough for each activity. Toggles off when
  // they are all already picked. Packages are left opt-in, since each one is a charge.
  const everyEntKey = entertainment.flatMap((e) => party.filter((g) => oldEnough(g.dob, e.minAge)).map((g) => `${e.entertainmentId}#${g.id}`));
  const allEntOn = everyEntKey.length > 0 && everyEntKey.every((k) => entPick.has(k));
  const toggleAllEnt = () => setEntPick((s) => {
    const n = new Set(s);
    for (const k of everyEntKey) { if (allEntOn) n.delete(k); else n.add(k); }
    return n;
  });
  // Pre-select every eligible activity for any guest not yet defaulted. Called each time the
  // step opens: the first visit covers the whole party; a return visit only picks up guests
  // added since, so earlier deselections are left alone.
  const applyEntDefaults = () => {
    const fresh = party.filter((g) => !entDefaultedGuests.current.has(g.id));
    if (!fresh.length) return;
    for (const g of fresh) entDefaultedGuests.current.add(g.id);
    setEntPick((s) => {
      const n = new Set(s);
      for (const g of fresh) for (const e of entertainment) if (oldEnough(g.dob, e.minAge)) n.add(`${e.entertainmentId}#${g.id}`);
      return n;
    });
  };

  // ---- confirmation ---- //
  if (step === "done" && result) {
    return (
      <div className="min-h-dvh bg-harbor text-ink">
        <PublicHeader />
        <div className="mx-auto max-w-2xl px-6 py-20 text-center sm:px-10">
          <CircleCheck className="mx-auto size-14 text-success" aria-hidden />
          <h1 className="mt-6 font-display text-h1 text-ink">You're booked!</h1>
          <p className="mt-3 text-lead text-ink-2">{v.tripName} on {v.shipName}, {dateRange(v.startDate, v.endDate)}.</p>
          <dl className="mx-auto mt-10 grid max-w-md grid-cols-2 gap-x-6 gap-y-4 rounded-lg border border-rule bg-surface p-6 text-left shadow-card">
            <div><dt className="text-sm text-muted">Cabin</dt><dd className="font-mono text-ink">{cabin?.cabinNumber}</dd></div>
            <div><dt className="text-sm text-muted">Guests</dt><dd className="text-ink tabular-nums">{result.guests}</dd></div>
            <div><dt className="text-sm text-muted">Paid</dt><dd className="text-ink tabular-nums">{money(result.amount_paid_usd)}</dd></div>
            <div><dt className="text-sm text-muted">Method</dt><dd className="text-ink">{result.payment_method === "WALLET" ? "CARE Wallet" : "Card"}</dd></div>
          </dl>
          <div className="mt-8 flex justify-center gap-3">
            <Button size="xl" variant="primary" asChild><Link to="/portal">Go to your portal</Link></Button>
            <Button size="xl" variant="secondary" asChild><Link to="/voyages">Browse more voyages</Link></Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-harbor text-ink">
      <PublicHeader />
      <div className="mx-auto max-w-4xl px-6 py-10 sm:px-10">
        <Link to={`/voyages/${v.tripId}`} className="inline-flex items-center gap-2 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" aria-hidden />Back to the voyage</Link>
        <h1 className="mt-4 font-display text-h1 text-ink">Book {v.tripName}</h1>
        <p className="mt-1 text-base text-ink-2 tabular-nums">{v.shipName} · {dateRange(v.startDate, v.endDate)} · {fmtNights(v.nights)}</p>

        {/* Stepper */}
        <ol className="mt-8 flex list-none gap-2 p-0">
          {STEPS.map(([s, label], i) => (
            <li key={s} className={cn("flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm", i === stepIndex ? "border-navy-700 bg-navy-700 text-white" : i < stepIndex ? "border-rule bg-paper-2 text-ink-2" : "border-rule text-muted")}>
              {i < stepIndex ? <Check className="size-4" aria-hidden /> : <span className="tabular-nums">{i + 1}</span>}{label}
            </li>
          ))}
        </ol>

        {err ? <p role="alert" className="mt-6 rounded-md bg-danger-soft px-4 py-3 text-base text-ink">{err}</p> : null}

        <div className="mt-8">
          {step === "cabin" && <CabinStep detail={d} cabinId={cabinId} onPick={pickCabin} onNext={() => cabin && setStep("party")} chosen={cabin} total={total} />}

          {step === "party" && cabin && (
            <section>
              <h2 className="font-display text-h2 text-ink">Who's sailing?</h2>
              <p className="mt-2 text-base text-ink-2">{beds === 1 ? "This cabin sleeps one — just you." : `Your cabin sleeps ${beds}. You're the lead; add up to ${beds - 1} more by email.`}</p>

              <div className="mt-6 rounded-lg border border-rule bg-paper-2 p-4">
                <p className="text-sm text-muted">Lead guest</p>
                <p className="text-base text-ink">{profile.firstName} {profile.lastName} <span className="text-muted">· {profile.email}</span></p>
              </div>

              <ul className="mt-4 list-none space-y-4 p-0">
                {companions.map((c, i) => (
                  <li key={i} className="rounded-lg border border-rule bg-surface p-4 shadow-card">
                    <Label htmlFor={`comp-email-${i}`}>Guest {i + 2} email</Label>
                    <div className="mt-1.5 flex items-center gap-2">
                      <Input id={`comp-email-${i}`} type="email" className="flex-1" value={c.email} aria-invalid={c.error ? true : undefined} onChange={(e) => setComp(i, { email: e.target.value, status: "idle", error: undefined, phoneError: undefined })} placeholder="their@email.com" />
                      <Button variant="secondary" loading={c.status === "looking"} onClick={() => lookup(i)}>Find</Button>
                      <Button variant="ghost" size="icon" onClick={() => removeCompanion(i)} aria-label="Remove guest"><Trash2 className="size-4" aria-hidden /></Button>
                    </div>
                    {c.error ? <p className="mt-1.5 text-xs text-danger">{c.error}</p> : null}
                    {c.status === "found" ? (
                      <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-success"><Check className="size-4" aria-hidden />Found: {c.foundName}. We'll add them to your cabin.</p>
                    ) : c.status === "new" ? (
                      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 border-t border-rule pt-3">
                        <p className="col-span-2 text-sm text-muted">New guest — a few details so we can set up their booking.</p>
                        <Field id={`c-fn-${i}`} label="First name"><Input value={c.first_name} onChange={(e) => setComp(i, { first_name: e.target.value })} /></Field>
                        <Field id={`c-ln-${i}`} label="Last name"><Input value={c.last_name} onChange={(e) => setComp(i, { last_name: e.target.value })} /></Field>
                        <Field id={`c-ph-${i}`} label="Phone" className="col-span-2" error={c.phoneError}><Input type="tel" value={c.phone} onChange={(e) => setComp(i, { phone: e.target.value, phoneError: undefined })} onBlur={() => checkCompPhone(i)} /></Field>
                        <Field id={`c-dob-${i}`} label="Date of birth"><Input type="date" value={c.date_of_birth} onChange={(e) => setComp(i, { date_of_birth: e.target.value })} /></Field>
                        <Field id={`c-gen-${i}`} label="Gender">
                          <Select value={c.gender} onValueChange={(val) => setComp(i, { gender: val as Gender })}>
                            <SelectTrigger id={`c-gen-${i}`}><SelectValue placeholder="Select" /></SelectTrigger>
                            <SelectContent><SelectItem value="FEMALE">Female</SelectItem><SelectItem value="MALE">Male</SelectItem><SelectItem value="OTHER">Other</SelectItem></SelectContent>
                          </Select>
                        </Field>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>

              {companions.length < beds - 1 ? (
                <Button variant="secondary" onClick={addCompanion} className="mt-4"><Plus className="size-4" aria-hidden />Add a guest</Button>
              ) : beds > 1 ? <p className="mt-4 text-sm text-muted">That's the most your cabin sleeps.</p> : null}

              <div className="mt-8 flex justify-between">
                <Button variant="ghost" onClick={() => setStep("cabin")}>Back</Button>
                <Button variant="primary" size="lg" disabled={!partyReady} onClick={() => setStep("extras")}>Continue to extras</Button>
              </div>
            </section>
          )}

          {step === "extras" && cabin && (
            <ExtrasStep packages={packages} entertainment={entertainment} party={party} startDate={v.startDate}
              pkgPick={pkgPick} entPick={entPick} onTogglePkg={togglePkg} onToggleEnt={toggleEnt}
              allEntOn={allEntOn} onToggleAllEnt={toggleAllEnt} onMountDefaults={applyEntDefaults} packagesTotal={packagesTotal}
              onBack={() => setStep("party")} onNext={() => setStep("pay")} />
          )}

          {step === "pay" && cabin && (
            <section className="grid grid-cols-1 gap-8 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <h2 className="font-display text-h2 text-ink">Payment</h2>
                <p className="mt-2 text-base text-ink-2">Pay in full to confirm your cabin. This is a demo terminal — no real card is charged.</p>
                <div className="mt-6 space-y-3">
                  <PayOption id="CARD" method={method} onPick={setMethod} title="Card" note="Pay now by card." />
                  <PayOption id="WALLET" method={method} onPick={setMethod} title="CARE Wallet"
                    note={walletBalance == null ? "Checking your balance…" : `Balance ${money(walletBalance)}${walletBalance < total ? " — not enough; top up in your portal or pay by card." : ""}`}
                    disabled={walletBalance != null && walletBalance < total} />
                </div>
                <div className="mt-8 flex justify-between">
                  <Button variant="ghost" onClick={() => setStep("extras")}>Back</Button>
                  <Button variant="primary" size="lg" loading={busy} onClick={confirm}>{busy ? "Booking" : `Pay ${money(total)} & book`}</Button>
                </div>
              </div>
              <aside className="lg:col-span-5">
                <Summary v={v} cabin={cabin} occupantCount={occupantCount} packagesTotal={packagesTotal} total={total} />
              </aside>
            </section>
          )}
        </div>
      </div>
      <PaymentGateway open={gateway} amount={total} method="CREDIT" kind="PAYMENT"
        onApproved={doBooking} onClose={() => setGateway(false)} />
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto flex min-h-[60vh] max-w-site items-center justify-center px-6 text-base text-muted">{children}</div>;
}

function Summary({ v, cabin, occupantCount, packagesTotal, total }: { v: CatalogVoyageDetail["voyage"]; cabin: NonNullable<ReturnType<CatalogVoyageDetail["cabins"]["find"]>>; occupantCount: number; packagesTotal: number; total: number }) {
  return (
    <div className="rounded-lg border border-rule bg-surface p-6 shadow-card">
      <p className="font-display text-h3 text-ink">Your booking</p>
      <dl className="mt-4 space-y-2.5 text-sm">
        <div className="flex justify-between"><dt className="text-muted">Voyage</dt><dd className="text-ink">{v.tripName}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">Cabin</dt><dd className="font-mono text-ink">{cabin.cabinNumber} · {cabin.typeName}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">Guests</dt><dd className="text-ink tabular-nums">{occupantCount}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">Nights</dt><dd className="text-ink tabular-nums">{v.nights}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">Per night</dt><dd className="text-ink tabular-nums">{cabin.pricePerNightUsd != null ? money(cabin.pricePerNightUsd) : "—"}</dd></div>
        {packagesTotal > 0 ? <div className="flex justify-between"><dt className="text-muted">Packages</dt><dd className="text-ink tabular-nums">{money(packagesTotal)}</dd></div> : null}
      </dl>
      <div className="mt-4 flex items-end justify-between border-t border-rule pt-4">
        <span className="text-base text-ink">Total</span>
        <span className="text-xl font-medium text-ink tabular-nums">{money(total)}</span>
      </div>
    </div>
  );
}

function PayOption({ id, method, onPick, title, note, disabled }: { id: "CARD" | "WALLET"; method: string; onPick: (m: "CARD" | "WALLET") => void; title: string; note: string; disabled?: boolean }) {
  const active = method === id;
  return (
    <button type="button" disabled={disabled} onClick={() => onPick(id)}
      className={cn("flex w-full items-start gap-3 rounded-lg border p-4 text-left transition-colors duration-(--dur-short)",
        active ? "border-navy-700 bg-paper-2" : "border-rule hover:bg-paper-2", disabled && "cursor-not-allowed opacity-55 hover:bg-transparent")}>
      <span className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border", active ? "border-navy-700 bg-navy-700 text-white" : "border-rule-strong")}>
        {active ? <Check className="size-3.5" aria-hidden /> : null}
      </span>
      <span>
        <span className="block text-base font-medium text-ink">{title}</span>
        <span className="block text-sm text-muted">{note}</span>
      </span>
    </button>
  );
}

/** Per-guest toggles for one extra (a package or an activity). A guest too young for the
 *  item is shown disabled with the reason, so the age gate is visible, not a silent miss. */
function GuestToggles({ party, startDate, minAge, isOn, onToggle }: {
  party: PartyGuest[]; startDate: string; minAge: number | null; isOn: (gid: string) => boolean; onToggle: (gid: string) => void;
}) {
  return (
    <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 border-t border-rule pt-3">
      {party.map((g) => {
        const age = g.dob ? ageAtStart(g.dob, startDate) : null;
        const why = age == null ? "date of birth needed" : minAge != null && age < minAge ? `${minAge} and over only` : null;
        return (
          <label key={g.id} className={cn("flex items-center gap-2 text-sm", why ? "cursor-not-allowed text-muted" : "cursor-pointer text-ink")}>
            <Checkbox checked={!why && isOn(g.id)} disabled={!!why} onCheckedChange={() => onToggle(g.id)} />
            {g.name}{why ? <span className="text-xs text-muted">· {why}</span> : null}
          </label>
        );
      })}
    </div>
  );
}

function ExtrasStep({ packages, entertainment, party, startDate, pkgPick, entPick, onTogglePkg, onToggleEnt, allEntOn, onToggleAllEnt, onMountDefaults, packagesTotal, onBack, onNext }: {
  packages: CatalogPackage[]; entertainment: CatalogEntertainment[]; party: PartyGuest[]; startDate: string;
  pkgPick: Set<string>; entPick: Set<string>; onTogglePkg: (k: string) => void; onToggleEnt: (k: string) => void;
  allEntOn: boolean; onToggleAllEnt: () => void; onMountDefaults: () => void; packagesTotal: number; onBack: () => void; onNext: () => void;
}) {
  // Activities start collapsed with everything selected; the header opens the list.
  const [showActivities, setShowActivities] = React.useState(false);
  React.useEffect(() => { onMountDefaults(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const activitiesChosen = entertainment.filter((e) => party.some((g) => entPick.has(`${e.entertainmentId}#${g.id}`))).length;
  return (
    <section>
      <h2 className="font-display text-h2 text-ink">Add extras</h2>
      <p className="mt-2 text-base text-ink-2">Packages and activities for your party. All optional; pick as many or as few as you like.</p>

      <h3 className="mt-8 text-md font-medium text-ink">Packages</h3>
      {packages.length === 0 ? (
        <p className="mt-2 text-sm text-muted">No packages are offered on this voyage.</p>
      ) : (
        <ul className="mt-3 list-none space-y-3 p-0">
          {packages.map((p) => (
            <li key={p.packageId} className="rounded-lg border border-rule bg-surface p-4 shadow-card">
              <div className="flex items-baseline justify-between gap-4">
                <p className="text-base font-medium text-ink">{p.packageName}</p>
                <p className="text-sm text-ink-2 tabular-nums">{money(p.priceUsd)} {p.pricingUnit === "PER_NIGHT" ? "a night" : "a trip"}<span className="text-muted">, per guest</span></p>
              </div>
              <GuestToggles party={party} startDate={startDate} minAge={p.minAge ?? 5}
                isOn={(gid) => pkgPick.has(`${p.packageId}#${gid}`)} onToggle={(gid) => onTogglePkg(`${p.packageId}#${gid}`)} />
            </li>
          ))}
        </ul>
      )}

      <div className="mt-8 flex items-center justify-between gap-4">
        <button type="button" onClick={() => setShowActivities((o) => !o)} aria-expanded={showActivities} aria-controls="extras-activities"
          className="flex items-center gap-2 rounded-sm text-md font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
          <ChevronRight className={cn("size-4 text-muted transition-transform duration-(--dur-short)", showActivities && "rotate-90")} aria-hidden />
          Activities
          {entertainment.length > 0 ? <span className="text-sm font-normal text-muted tabular-nums">{activitiesChosen} of {entertainment.length} included</span> : null}
        </button>
        {entertainment.length > 0 && showActivities ? (
          <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-2">
            <Checkbox checked={allEntOn} onCheckedChange={onToggleAllEnt} />
            Select all
          </label>
        ) : null}
      </div>
      {!showActivities ? null : entertainment.length === 0 ? (
        <p className="mt-2 text-sm text-muted">No activities are listed for this ship.</p>
      ) : (
        <ul id="extras-activities" className="mt-3 list-none space-y-3 p-0">
          {entertainment.map((e) => (
            <li key={e.entertainmentId} className="rounded-lg border border-rule bg-surface p-4 shadow-card">
              <div className="flex items-baseline justify-between gap-4">
                <p className="text-base font-medium text-ink">{e.entertainmentName}</p>
                <p className="text-sm text-ink-2 tabular-nums">{e.feeUsd > 0 ? `${money(e.feeUsd)} at check-in` : "Included"}</p>
              </div>
              <GuestToggles party={party} startDate={startDate} minAge={e.minAge}
                isOn={(gid) => entPick.has(`${e.entertainmentId}#${gid}`)} onToggle={(gid) => onToggleEnt(`${e.entertainmentId}#${gid}`)} />
            </li>
          ))}
        </ul>
      )}

      <p className="mt-6 text-sm text-muted">Packages are added to your total. Activities are included in your fare; any activity fee is charged on board at check-in.</p>

      <div className="mt-8 flex items-center justify-between">
        <Button variant="ghost" onClick={onBack}>Back</Button>
        <div className="flex items-center gap-4">
          {packagesTotal > 0 ? <p className="text-sm text-ink-2 tabular-nums">Packages {money(packagesTotal)}</p> : null}
          <Button variant="primary" size="lg" onClick={onNext}>Continue to payment</Button>
        </div>
      </div>
    </section>
  );
}

function CabinStep({ detail, cabinId, onPick, onNext, chosen, total }: {
  detail: CatalogVoyageDetail; cabinId: number | null; onPick: (id: number) => void; onNext: () => void;
  chosen?: CatalogVoyageDetail["cabins"][number]; total: number;
}) {
  const v = detail.voyage;
  const decks = v.decks.length ? v.decks : [...new Set(detail.cabins.map((c) => c.deckNumber))].sort((a, b) => a - b);
  const startDeck = chosen ? chosen.deckNumber : decks[0];
  const [deck, setDeck] = React.useState(startDeck);
  const cabins: DeckCabin[] = detail.cabins.filter((c) => c.deckNumber === deck).map((c) => ({
    room: { stateroomId: c.stateroomId, shipId: v.shipId, stateroomTypeId: c.stateroomTypeId, location: c.location, deckNumber: c.deckNumber, cabinNumber: c.cabinNumber },
    status: c.stateroomId === cabinId ? "selected" : c.booked ? "booked" : c.pricePerNightUsd != null ? "available" : "unpriced",
    price: c.pricePerNightUsd, extra: c.extraPricePerPaxNight, typeName: c.typeName, beds: c.beds, sqft: c.sqft, balconies: c.balconies,
  }));
  return (
    <section>
      <h2 className="font-display text-h2 text-ink">Choose your cabin</h2>
      <p className="mt-2 text-base text-ink-2">Pick an open cabin on the deck plan. You can add guests up to the number of beds next.</p>
      <div className="mt-6 rounded-lg border border-rule bg-surface p-6 shadow-card">
        <div role="tablist" aria-label="Deck" className="mb-5 inline-flex gap-1 rounded-sm bg-paper-2 p-1">
          {decks.map((dk) => (
            <button key={dk} type="button" role="tab" aria-selected={dk === deck} onClick={() => setDeck(dk)}
              className={cn("h-8 rounded-xs px-3 text-base whitespace-nowrap transition-colors duration-(--dur-short)", dk === deck ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink")}>Deck {dk}</button>
          ))}
        </div>
        <DeckMap cabins={cabins} surface="portal" onToggle={onPick} selectedLabel="Your cabin"
          title={<p className="text-md font-medium text-ink">Deck {deck}, {v.shipName}</p>} />
      </div>
      <div className="mt-8 flex items-center justify-between">
        <p className="text-sm text-muted">{chosen ? <>Cabin {chosen.cabinNumber} · {chosen.typeName} · <span className="tabular-nums">{money(total)}</span> for {fmtNights(v.nights)}</> : "No cabin selected yet"}</p>
        <Button variant="primary" size="lg" disabled={!chosen} onClick={onNext}>Continue</Button>
      </div>
    </section>
  );
}
