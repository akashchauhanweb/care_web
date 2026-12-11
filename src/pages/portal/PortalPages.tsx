// Passenger portal. Read-mostly: passengers see their voyage, cabin, packages, reservations and statement, and
// can edit their own contact details and password. Bookings change through an agent. Every page reads the
// self-scoped /me/* API through usePortalVoyage() (never the global staff store), so a guest can only ever see
// their own voyage. Profile reads/writes /me/profile directly.
import * as React from "react";
import { Link } from "react-router";
import { ArrowRight, BedDouble, Check, Clock, Crown, KeyRound, MapPin, Plus, Wifi } from "lucide-react";
import type { PackageCategory, PricingUnit, RestaurantCategory } from "@/mock/types";
import { ApiError } from "@/api/client";
import { usePortalVoyage } from "@/app/portal-trip";
import { getMyProfile, updateMyProfile, type Account, type MyProfile, type VoyageDetail } from "@/api/portal";
import { approveRequest, declineRequest, getMyPaymentRequests, getMyWallet, topUpMyWallet, type PaymentRequest, type WalletView } from "@/api/wallet";
import { PaymentGateway } from "@/components/booking/payment-gateway";
import { date, dateRange, dateTime, money, nights as fmtNights, titleCase, TODAY_ISO } from "@/lib/format";
import { RouteLine, type RouteStop } from "@/components/domain/route-line";
import { ItineraryTimeline } from "@/components/domain/itinerary";
import { DeckMap, type DeckCabin } from "@/components/domain/deck-map";
import { Logo } from "@/components/domain/logo";
import { Count, Money } from "@/components/domain/money";
import { EmptyState, ErrorState } from "@/components/domain/states";
import { KeyValues } from "@/components/domain/table-tools";
import { ChangePasswordDialog } from "@/components/domain/change-password-dialog";
import { PrintButton } from "@/components/booking/parts";
import { PHONE_RE } from "@/components/booking/passenger";
import { Button } from "@/components/ui/button";
import { Field, focusFirstInvalid } from "@/components/ui/field";
import { Input, InputAddon } from "@/components/ui/input";
import { Tag } from "@/components/ui/misc";
import { toast } from "@/components/ui/toaster";
import { cn } from "@/lib/cn";

const clock = (iso: string) => iso.slice(11, 16);
const daysUntil = (iso?: string | null) => (iso ? Math.round((Date.parse(iso.slice(0, 10)) - Date.parse(TODAY_ISO)) / 86_400_000) : 0);
const card = "rounded-lg border border-rule bg-surface p-6";

const PortalLoading = ({ label = "Loading your voyage…" }: { label?: string }) => (
  <div className="flex min-h-80 items-center justify-center text-base text-muted" role="status">{label}</div>
);

/** Itinerary → the ordered calls the RouteLine and the ItineraryTimeline draw. */
const stopsOf = (v: VoyageDetail): RouteStop[] => v.itinerary.map((s) => ({ name: s.portName, at: s.arrivalDatetime ?? s.departureDatetime ?? undefined }));
const segmentsOf = (v: VoyageDetail) => v.itinerary.map((s) => ({
  tripId: v.trip.tripId, segmentSequence: s.segmentSequence, portId: s.portId,
  arrivalDatetime: s.arrivalDatetime ?? undefined, departureDatetime: s.departureDatetime ?? undefined,
  city: s.city, portName: s.portName,
}));

/** The portal page frame: a display-serif title, one line of context. */
function PortalHeader({ title, context, actions }: { title: string; context?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="mb-10 flex items-end justify-between gap-6">
      <div><h1 className="font-display text-h2 text-ink">{title}</h1>{context ? <p className="mt-2 text-lead text-ink-2">{context}</p> : null}</div>
      {actions}
    </header>
  );
}

/** Every portal page needs a voyage. While it loads we show a spinner; a guest with no booking sees the empty state. */
function WithVoyage({ children }: { children: (v: VoyageDetail) => React.ReactNode }) {
  const { summary, detail, loading, error, reload, mode } = usePortalVoyage();
  if (!detail && loading) return <PortalLoading />;
  if (!detail && error) return <ErrorState title="Couldn’t load your voyage" body={error} onRetry={reload} />;
  if (!summary || !detail) {
    const browse = <Button asChild size="sm" variant="primary"><Link to="/voyages">Browse voyages</Link></Button>;
    return mode === "past"
      ? <EmptyState title="No past voyages" body="Voyages you have sailed with us will appear here once they have ended." action={browse} />
      : <EmptyState title="No upcoming voyages" body="Browse our voyages, pick your cabin and book it yourself. It only takes a minute." action={browse} />;
  }
  return <>{children(detail)}</>;
}

// ================= My voyage =================
export function MyVoyagePage() {
  return <WithVoyage>{(v) => {
    const sorted = [...v.itinerary].sort((a, b) => a.segmentSequence - b.segmentSequence);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const startDate = first?.departureDatetime ?? null;
    const endDate = last?.arrivalDatetime ?? last?.departureDatetime ?? startDate;
    const days = daysUntil(startDate);
    const ended = daysUntil(endDate) < 0;
    const occ = v.cabin;
    const bal = v.account?.balanceDue ?? 0;
    const nextRes = v.reservations
      .filter((r) => r.reservationDatetime && r.guests.some((g) => g.isMe))
      .sort((a, b) => a.reservationDatetime!.localeCompare(b.reservationDatetime!))[0];
    const guests = v.group.guestCount;
    return (
      <div>
        <section className="grid grid-cols-12 items-end gap-10">
          <div className="col-span-8">
            <p className="text-base text-ink-2">{v.trip.shipName}, {fmtNights(v.nights)}</p>
            <h1 className="mt-2 font-display text-display text-ink">{v.trip.tripName}</h1>
            <p className="mt-3 text-lead text-ink-2">Boarding {first ? `${first.portName}, ` : ""}{date(startDate ?? undefined)}{first?.departureDatetime ? `. The ship sails at ${clock(first.departureDatetime)}.` : "."}</p>
          </div>
          <div className="col-span-4 border-l border-rule pl-10">
            {ended ? (
              <>
                <p className="font-display text-h1 leading-none text-ink">Sailed</p>
                <p className="mt-2 text-base text-ink-2">This voyage has ended</p>
              </>
            ) : (
              <>
                <p className="font-display text-display leading-none text-ink tabular-nums"><Count value={Math.max(0, days)} /></p>
                <p className="mt-2 text-base text-ink-2">{days > 0 ? (days === 1 ? "day to go" : "days to go") : "You are at sea"}</p>
              </>
            )}
          </div>
        </section>

        <section className={cn(card, "mt-10 px-10 py-8")} aria-label="Route">
          <RouteLine stops={stopsOf(v)} variant="hero" />
        </section>

        <div className="mt-10 grid grid-cols-12 gap-10">
          <section className="col-span-7" aria-labelledby="it-h">
            <h2 id="it-h" className="mb-4 font-display text-h3 text-ink">Itinerary</h2>
            <div className={card}><ItineraryTimeline segments={segmentsOf(v)} /></div>
          </section>
          <aside className="col-span-5 flex flex-col gap-4" aria-label="At a glance">
            <h2 className="mb-0 font-display text-h3 text-ink">At a glance</h2>
            <GlanceLink to="/portal/cabin" label="Your cabin" value={occ ? <span className="font-mono">{occ.cabinNumber}</span> : "Not assigned yet"} detail={occ ? `${occ.typeName}, deck ${occ.deckNumber}` : "Your agent assigns cabins"} />
            <GlanceLink to="/portal/statement" label="Balance" value={bal > 0 ? <Money value={bal} /> : bal < 0 ? <>Credit <Money value={-bal} /></> : "Paid in full"} detail={`${v.group.groupName}, ${guests} guest${guests === 1 ? "" : "s"}`} />
            <GlanceLink to="/portal/entertainment" label="Next on your list" value={nextRes ? nextRes.entertainmentName : "Nothing reserved"} detail={nextRes ? dateTime(nextRes.reservationDatetime!) : "Your agent can reserve shows and activities"} />
          </aside>
        </div>
      </div>
    );
  }}</WithVoyage>;
}

function GlanceLink({ to, label, value, detail }: { to: string; label: string; value: React.ReactNode; detail: string }) {
  return (
    <Link to={to} className="group flex items-center justify-between gap-4 rounded-lg border border-rule bg-surface px-6 py-5 transition-colors duration-(--dur-short) hover:border-rule-strong">
      <span>
        <span className="block text-sm text-muted">{label}</span>
        <span className="mt-1 block text-xl font-medium text-ink tabular-nums">{value}</span>
        <span className="mt-1 block text-sm text-ink-2">{detail}</span>
      </span>
      <ArrowRight className="size-4 text-muted transition-transform duration-(--dur-short) group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}

// ================= Cabin =================
export function CabinPage() {
  return <WithVoyage>{(v) => {
    const occ = v.cabin;
    if (!occ) return (<><PortalHeader title="Your cabin" /><EmptyState title="No cabin assigned yet" body="Your agent places each guest in a cabin. Check back, or contact your agent." /></>);
    const deckCabins: DeckCabin[] = v.deckCabins.map((x) => ({
      room: { stateroomId: x.stateroomId, shipId: x.shipId, stateroomTypeId: x.stateroomTypeId, location: x.location, deckNumber: x.deckNumber, cabinNumber: x.cabinNumber },
      status: x.stateroomId === occ.stateroomId ? "selected" : "locked",
      typeName: x.typeName,
    }));
    return (
      <div>
        <PortalHeader title="Your cabin" context={`${v.trip.shipName}, deck ${occ.deckNumber}`} />
        <div className="grid grid-cols-12 gap-10">
          <section className={cn(card, "col-span-4")} aria-labelledby="cab-h">
            <p className="text-sm text-muted">Cabin</p>
            <h2 id="cab-h" className="font-mono text-display leading-none text-ink">{occ.cabinNumber}</h2>
            <p className="mt-3 font-display text-h3 text-ink">{occ.typeName}</p>
            <KeyValues className="mt-6" items={[
              ["Deck", occ.deckNumber],
              ["Location", titleCase(occ.location)],
              ["Beds", occ.numBeds],
              ["Size", `${occ.sizeSqft} sq ft`],
              ["Balconies", occ.numBalconies || "None"],
              ["Bathrooms", occ.numBathrooms],
            ]} />
          </section>
          <section className="col-span-8" aria-labelledby="mates-h">
            <h2 id="mates-h" className="font-display text-h3 text-ink">Sharing with you</h2>
            {occ.cabinmates.length === 0 ? <p className="mt-3 text-base text-ink-2">You have this cabin to yourself.</p> : (
              <ul className="mt-4 grid list-none grid-cols-2 gap-3 p-0">
                {occ.cabinmates.map((m) => (
                  <li key={m.passengerId} className="rounded-md border border-rule bg-surface px-5 py-4">
                    <p className="text-base font-medium text-ink">{m.firstName} {m.lastName}</p>
                    <p className="text-sm text-muted">Age {m.age} at sailing{m.age < 5 ? ", shares a bed" : ""}</p>
                  </li>
                ))}
              </ul>
            )}
            {v.groupCabins.length ? (
              <>
                <h3 className="mt-8 text-md font-medium text-ink">The rest of {v.group.groupName}</h3>
                <ul className="mt-3 list-none space-y-2 p-0">
                  {v.groupCabins.map((b) => (
                    <li key={b.stateroomId} className="text-base text-ink-2"><span className="font-mono text-ink">{b.cabinNumber}</span>, deck {b.deckNumber}: {b.occupants.length ? b.occupants.join(", ") : "not assigned yet"}</li>
                  ))}
                </ul>
              </>
            ) : null}
          </section>
        </div>
        <section className={cn(card, "mt-10")} aria-labelledby="deck-h">
          <DeckMap cabins={deckCabins} surface="portal" preview interactive={[]}
            title={<div className="flex items-baseline justify-between"><h2 id="deck-h" className="font-display text-h3 text-ink">Where you are on deck {occ.deckNumber}</h2><span className="flex items-center gap-2 text-sm text-ink-2"><i className="inline-block size-3 rounded-xs bg-navy-700 ring-2 ring-brass ring-offset-1" aria-hidden />Your cabin</span></div>} />
        </section>
      </div>
    );
  }}</WithVoyage>;
}

// ================= Packages and dining =================
/** Which venues each package opens. The schema has no package-to-venue table, so the UI maps by category
 *  (mockup assumption, listed for the developer). Internet has no venue. */
function accessFor(p: { packageCategory: PackageCategory; pricingUnit: PricingUnit; minAge: number | null }): { categories: RestaurantCategory[]; line: string } {
  if (p.packageCategory === "BEVERAGE") return p.minAge ? { categories: ["BAR"], line: "Drinks at every bar, including cocktails and wine" } : { categories: ["BAR"], line: "Soft drinks and juice at every bar" };
  if (p.packageCategory === "DINING") return { categories: ["SPECIALTY"], line: p.pricingUnit === "PER_TRIP" ? "Three dinners at any specialty restaurant" : "Dinner at a specialty restaurant every night" };
  return { categories: [], line: "Wi-Fi across the ship" };
}
const CAT_LABEL: Record<RestaurantCategory, string> = { BUFFET: "Buffet", SPECIALTY: "Specialty", CAFE: "Café", BAR: "Bar" };
const hours = (o: string, c: string) => (o.startsWith("00:00") && c.startsWith("23:59") ? "Open 24 hours" : `${o.slice(0, 5)} to ${c.slice(0, 5)}`);

export function PackagesPage() {
  return <WithVoyage>{(v) => {
    const mine = v.packages;
    const unlocked = new Set(mine.flatMap((p) => accessFor(p).categories));
    return (
      <div>
        <PortalHeader title="Packages and dining" context={`What you have on ${v.trip.tripName}, and where to eat and drink on ${v.trip.shipName}.`} />
        <section aria-labelledby="pk-h">
          <h2 id="pk-h" className="mb-4 font-display text-h3 text-ink">Your packages</h2>
          {mine.length === 0 ? <EmptyState title="No packages on this voyage" body="Drinks, dining and internet packages can be added by your agent before you sail." /> : (
            <ul className="grid list-none grid-cols-3 gap-4 p-0">
              {mine.map((p, i) => { const a = accessFor(p); return (
                <li key={i} className={card}>
                  <div className="flex items-start justify-between gap-3"><p className="text-md font-medium text-ink">{p.packageName}</p>{p.packageCategory === "INTERNET" ? <Wifi className="size-4 text-brass-ink" aria-hidden /> : null}</div>
                  <p className="mt-1 text-sm text-muted">{titleCase(p.packageCategory)}, whole voyage{p.minAge ? `, ${p.minAge} and over` : ""}</p>
                  <p className="mt-4 text-base text-ink-2">{a.line}</p>
                </li>
              ); })}
            </ul>
          )}
        </section>
        <section className="mt-12" aria-labelledby="rs-h">
          <div className="mb-4 flex items-baseline justify-between"><h2 id="rs-h" className="font-display text-h3 text-ink">Restaurants and bars</h2><span className="text-sm text-muted">By deck, lowest first</span></div>
          <ul className="list-none divide-y divide-rule rounded-lg border border-rule bg-surface p-0">
            {v.restaurants.map((r) => (
              <li key={r.restaurantId} className="grid grid-cols-12 items-center gap-4 px-6 py-4">
                <span className="col-span-4"><span className="block text-base font-medium text-ink">{r.restaurantName}</span><span className="block text-sm text-muted">{r.servesDesc}</span></span>
                <span className="col-span-2 text-base text-ink-2">{CAT_LABEL[r.category]}{r.cuisine ? `, ${r.cuisine}` : ""}</span>
                <span className="col-span-2 flex items-center gap-1.5 text-base text-ink-2"><MapPin className="size-4 text-muted" aria-hidden />Deck {r.floorNumber}</span>
                <span className="col-span-2 flex items-center gap-1.5 text-base text-ink-2 tabular-nums"><Clock className="size-4 text-muted" aria-hidden />{hours(r.openTime, r.closeTime)}</span>
                <span className="col-span-2 text-right">{unlocked.has(r.category) ? <Tag tone="navy">In your package</Tag> : null}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    );
  }}</WithVoyage>;
}

// ================= Entertainment =================
export function EntertainmentPage() {
  return <WithVoyage>{(v) => {
    const res = [...v.reservations].sort((a, b) => (a.reservationDatetime ?? "9").localeCompare(b.reservationDatetime ?? "9"));
    return (
      <div>
        <PortalHeader title="Entertainment" context={`Reservations for ${v.group.groupName}. Shows and activities are included unless a fee is shown; fees are charged when you check in.`} />
        {res.length === 0 ? <EmptyState title="Nothing reserved yet" body="Your agent can reserve shows, the spa and activities for your group before you sail." /> : (
          <ul className="flex list-none flex-col gap-4 p-0">
            {res.map((r) => {
              const meIn = r.guests.find((g) => g.isMe);
              return (
                <li key={r.reservationId} className={cn(card, "grid grid-cols-12 gap-6")}>
                  <div className="col-span-3">
                    <p className="font-display text-h3 text-ink">{r.reservationDatetime ? date(r.reservationDatetime) : "Any time"}</p>
                    <p className="text-base text-ink-2 tabular-nums">{r.reservationDatetime ? clock(r.reservationDatetime) : "Not scheduled"}</p>
                  </div>
                  <div className="col-span-6">
                    <p className="text-md font-medium text-ink">{r.entertainmentName}</p>
                    <p className="text-sm text-muted">{r.decks.length ? `Deck ${r.decks.join(" or ")}` : "Onboard"}{r.minAge ? `, ${r.minAge} and over` : ""}</p>
                    <p className="mt-3 text-base text-ink-2">{r.guests.map((g) => (g.isMe ? "You" : g.firstName)).join(", ")}</p>
                  </div>
                  <div className="col-span-3 flex flex-col items-end gap-2 text-right">
                    {r.feeUsd ? <span className="text-base text-ink tabular-nums">{money(r.feeUsd)} a guest</span> : <span className="text-base text-ink-2">Included</span>}
                    {meIn?.checkedInAt ? <Tag tone="success">You checked in</Tag> : !meIn ? <Tag>Not including you</Tag> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }}</WithVoyage>;
}

// ================= Statement =================
export function StatementPage() {
  return <WithVoyage>{(v) => {
    const a = v.account;
    if (!a) return (<><PortalHeader title="Statement" /><EmptyState title="No account yet" body="Your statement appears once your agent has set up your booking." /></>);
    const charges = a.charges.total, net = a.netCollected, refunded = a.refundsTotal, balance = a.balanceDue;
    return (
      <div>
        <PortalHeader title="Statement" context={<>For {v.group.groupName}{v.group.leadName ? <>, lead guest <span className="inline-flex items-center gap-1"><Crown className="size-4 text-brass-ink" aria-hidden />{v.group.leadName}</span></> : null}. To pay, contact your agent.</>} actions={<PrintButton />} />
        <div className="mb-8 grid grid-cols-3 gap-4">
          <div className={card}><p className="text-sm text-muted">Charges</p><p className="mt-1 text-xl font-medium text-ink tabular-nums"><Money value={charges} /></p></div>
          <div className={card}><p className="text-sm text-muted">Paid</p><p className="mt-1 text-xl font-medium text-ink tabular-nums"><Money value={net} /></p>{refunded ? <p className="text-sm text-muted">{money(refunded)} refunded</p> : null}</div>
          <div className={cn(card, balance > 0 && "border-warning")}><p className="text-sm text-muted">{balance < 0 ? "Credit due to you" : "Balance"}</p><p className="mt-1 text-xl font-medium text-ink tabular-nums">{balance > 0 ? <Money value={balance} /> : balance < 0 ? <>Credit <Money value={-balance} /></> : "Paid in full"}</p></div>
        </div>
        <PortalStatement v={v} account={a} />
      </div>
    );
  }}</WithVoyage>;
}

interface Line { label: string; detail?: string; amount: number }
const SECTION_LABEL: Record<string, string> = { cabin: "Cabins", surcharge: "Guest surcharges", package: "Packages", entertainment: "Entertainment fees", payment: "Payments", refund: "Refunds" };

/** The printable group statement, built from the backend-computed account (§8) — no global store. */
function PortalStatement({ v, account }: { v: VoyageDetail; account: Account }) {
  const sections: Record<string, Line[]> = { cabin: [], surcharge: [], package: [], entertainment: [], payment: [], refund: [] };
  for (const c of account.charges.cabins) {
    sections.cabin.push({ label: `Cabin ${c.cabinNumber}`, detail: `${fmtNights(c.nights)} × ${money(c.pricePerNightUsd)}`, amount: c.base });
    if (c.surcharge) sections.surcharge.push({ label: `Guest surcharge, cabin ${c.cabinNumber}`, detail: `${c.guests5plus} guest${c.guests5plus === 1 ? "" : "s"} × ${fmtNights(c.nights)} × ${money(c.extraPerPaxNight)}`, amount: c.surcharge });
  }
  for (const p of account.charges.packages) sections.package.push({ label: `${p.packageName}, ${p.passenger}`, detail: p.pricingUnit === "PER_NIGHT" ? `${fmtNights(account.nights)} × ${money(p.priceUsd)}` : "Per trip", amount: p.charge });
  for (const e of account.charges.entertainment) if (e.charge) sections.entertainment.push({ label: e.entertainmentName, detail: `${e.checkedInCount} checked in`, amount: e.charge });
  for (const p of account.payments) {
    const refund = p.paymentType === "REFUND";
    sections[refund ? "refund" : "payment"].push({ label: `${refund ? "Refund" : "Payment"}, ${p.paymentMethod.toLowerCase()}`, detail: p.paymentDate, amount: refund ? p.amountUsd : -p.amountUsd });
  }
  const kinds = Object.keys(SECTION_LABEL).filter((k) => sections[k].length);
  const startDate = v.itinerary[0]?.departureDatetime ?? undefined;
  const endDate = v.itinerary[v.itinerary.length - 1]?.arrivalDatetime ?? undefined;
  return (
    <article className="statement rounded-md border border-rule bg-surface p-10 print:border-0 print:p-0" aria-label={`Statement for ${v.group.groupName}`}>
      <header className="flex items-start justify-between gap-8 border-b border-rule pb-6">
        <div>
          <Logo size="md" />
          <p className="mt-6 text-sm text-muted">Statement for</p>
          <h2 className="text-lg font-medium text-ink">{v.group.groupName}</h2>
          {v.group.leadName ? <p className="text-base text-ink-2">Lead: {v.group.leadName}</p> : null}
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-right text-sm">
          <dt className="text-muted">Voyage</dt><dd className="text-ink">{v.trip.tripName}</dd>
          <dt className="text-muted">Ship</dt><dd className="text-ink">{v.trip.shipName}</dd>
          <dt className="text-muted">Dates</dt><dd className="text-ink tabular-nums">{dateRange(startDate, endDate)}</dd>
          <dt className="text-muted">Nights</dt><dd className="text-ink tabular-nums">{v.nights}</dd>
          <dt className="text-muted">Group ref.</dt><dd className="font-mono text-ink">GR-{String(v.group.groupId).padStart(5, "0")}</dd>
          <dt className="text-muted">Issued</dt><dd className="text-ink tabular-nums">{date(TODAY_ISO)}</dd>
        </dl>
      </header>
      <div className="mt-6 print:hidden"><RouteLine stops={stopsOf(v)} variant="card" draw={false} /></div>
      {kinds.map((k) => (
        <section key={k} className="mt-8 break-inside-avoid">
          <h3 className="mb-2 text-base font-medium text-ink">{SECTION_LABEL[k]}</h3>
          <table className="w-full table-fixed border-collapse text-base tabular-nums">
            <colgroup><col className="w-1/2" /><col className="w-1/3" /><col /></colgroup>
            <tbody>
              {sections[k].map((l, i) => (
                <tr key={i} className="border-b border-rule">
                  <td className="py-2 text-ink">{l.label}</td>
                  <td className="py-2 text-sm text-muted">{k === "payment" || k === "refund" ? date(l.detail) : l.detail}</td>
                  <td className="py-2 text-right text-ink">{l.amount < 0 ? `−${money(-l.amount)}` : money(l.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <div className="break-inside-avoid">
        <footer className="mt-10 ml-auto max-w-sm">
          <dl className="grid grid-cols-2 gap-y-2 text-base tabular-nums">
            <dt className="text-ink-2">Charges</dt><dd className="text-right text-ink">{money(account.charges.total)}</dd>
            <dt className="text-ink-2">Paid</dt><dd className="text-right text-ink">−{money(account.paymentsTotal)}</dd>
            {account.refundsTotal ? (<><dt className="text-ink-2">Refunded</dt><dd className="text-right text-ink">{money(account.refundsTotal)}</dd></>) : null}
            <dt className="border-t border-ink pt-2 font-medium text-ink">{account.balanceDue < 0 ? "Credit due to guest" : "Balance due"}</dt>
            <dd className="border-t border-ink pt-2 text-right text-2xl font-semibold text-ink">{money(Math.abs(account.balanceDue))}</dd>
          </dl>
        </footer>
        <p className="mt-10 text-xs text-muted">Charges follow the CARE statement rule: cabin nightly price times nights, per-guest surcharges for guests aged 5 or over, packages per night or per trip, entertainment fees charged at check-in, less payments. Generated {dateTime(`${TODAY_ISO}T${new Date().toTimeString().slice(0, 5)}`)}.</p>
      </div>
    </article>
  );
}

// ================= Profile =================
export function ProfilePage() {
  const [p, setP] = React.useState<MyProfile>();
  const [loadErr, setLoadErr] = React.useState<string>();
  const load = React.useCallback(async () => {
    setLoadErr(undefined);
    try { setP(await getMyProfile()); } catch (e) { setLoadErr(e instanceof ApiError ? e.detail : "Could not load your profile."); }
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  if (loadErr && !p) return <ErrorState title="Couldn’t load your profile" body={loadErr} onRetry={load} />;
  if (!p) return <PortalLoading label="Loading…" />;
  return <ProfileForm key={p.passengerId} profile={p} onSaved={setP} />;
}

function ProfileForm({ profile: p, onSaved }: { profile: MyProfile; onSaved: (p: MyProfile) => void }) {
  const [f, setF] = React.useState(() => ({ phone: p.phone, streetAddress: p.streetAddress, city: p.city, state: p.state ?? "", country: p.country, postalCode: p.postalCode ?? "" }));
  const [tried, setTried] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [pw, setPw] = React.useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  // Client-side format checks only (pre-flight). Uniqueness can't be checked from the portal — the server
  // owns it and returns 409 if the phone is already in use.
  const errs: Partial<Record<keyof typeof f, string>> = {
    phone: !PHONE_RE.test(f.phone.trim()) ? "Enter a phone number with 7 or more digits." : undefined,
    streetAddress: !f.streetAddress.trim() ? "Enter your street address." : undefined,
    city: !f.city.trim() ? "Enter your city." : undefined,
    country: !f.country.trim() ? "Enter your country." : undefined,
  };
  const current = { phone: p.phone, streetAddress: p.streetAddress, city: p.city, state: p.state ?? "", country: p.country, postalCode: p.postalCode ?? "" };
  const dirty = (Object.keys(f) as (keyof typeof f)[]).some((k) => f[k] !== current[k]);
  const err = (k: keyof typeof f) => (tried ? errs[k] : undefined);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (Object.values(errs).some(Boolean)) { focusFirstInvalid(); return; }
    setSaving(true);
    try {
      await updateMyProfile({
        phone: f.phone.trim(), street_address: f.streetAddress.trim(), city: f.city.trim(),
        state: f.state.trim() || null, country: f.country.trim(), postal_code: f.postalCode.trim() || null,
      });
      onSaved({ ...p, phone: f.phone.trim(), streetAddress: f.streetAddress.trim(), city: f.city.trim(), state: f.state.trim() || null, country: f.country.trim(), postalCode: f.postalCode.trim() || null });
      setTried(false);
      toast.success("Contact details saved");
    } catch (e2) {
      toast.error(e2 instanceof ApiError ? e2.detail : "Could not save your details.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PortalHeader title="Profile" context="Your contact details. Your name, date of birth and email are on your travel documents; to change them, contact your agent." />
      <div className="grid grid-cols-12 gap-10">
        <form className={cn(card, "col-span-8")} onSubmit={save} noValidate>
          <h2 className="font-display text-h3 text-ink">Contact details</h2>
          <div className="mt-6 grid grid-cols-2 gap-x-6">
            <Field id="pf-email" label="Email" className="col-span-2" helper={`You sign in as ${p.username ?? p.email}. To change your email, contact your agent.`}><Input type="email" value={p.email} readOnly disabled autoComplete="email" /></Field>
            <Field id="pf-phone" label="Phone" error={err("phone")}><Input type="tel" value={f.phone} onChange={set("phone")} autoComplete="tel" /></Field>
            <Field id="pf-street" label="Street address" error={err("streetAddress")}><Input value={f.streetAddress} onChange={set("streetAddress")} autoComplete="street-address" /></Field>
            <Field id="pf-city" label="City" error={err("city")}><Input value={f.city} onChange={set("city")} autoComplete="address-level2" /></Field>
            <Field id="pf-state" label="State or region" optional><Input value={f.state} onChange={set("state")} autoComplete="address-level1" /></Field>
            <Field id="pf-country" label="Country" error={err("country")}><Input value={f.country} onChange={set("country")} autoComplete="country-name" /></Field>
            <Field id="pf-post" label="Postal code" optional><Input value={f.postalCode} onChange={set("postalCode")} autoComplete="postal-code" /></Field>
          </div>
          <div className="mt-4 flex items-center justify-end gap-3">
            {dirty ? <Button type="button" variant="ghost" onClick={() => { setF(current); setTried(false); }}>Discard changes</Button> : null}
            <Button type="submit" variant="primary" disabled={!dirty || saving} loading={saving}>Save details</Button>
          </div>
        </form>
        <aside className="col-span-4 flex flex-col gap-4">
          <section className={card}>
            <h2 className="font-display text-h3 text-ink">{p.firstName} {p.lastName}</h2>
            <KeyValues className="mt-4" items={[["Date of birth", date(p.dateOfBirth)], ["Nationality", p.nationality], ["Gender", titleCase(p.gender)]]} />
          </section>
          <section className={card}>
            <h2 className="font-display text-h3 text-ink">Sign-in</h2>
            <p className="mt-4 text-sm text-muted">Username</p>
            <p className="text-base text-ink">{p.username ?? p.email}</p>
            <Button className="mt-4" variant="secondary" onClick={() => setPw(true)}><KeyRound aria-hidden />Change password</Button>
          </section>
          <p className="flex items-start gap-2 text-sm text-ink-2"><BedDouble className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />Bookings, cabins and payments are handled by your CARE agent.</p>
        </aside>
      </div>
      <ChangePasswordDialog open={pw} onOpenChange={setPw} username={p.username ?? p.email} />
    </div>
  );
}

// --------------------------------------------------------------------------- //
// Wallet (D-032): balance, ledger, add funds (via the card terminal), and the
// pending wallet charges a guest approves or declines.
// --------------------------------------------------------------------------- //
export function WalletPage() {
  const [wallet, setWallet] = React.useState<WalletView | null>(null);
  const [requests, setRequests] = React.useState<PaymentRequest[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [topUp, setTopUp] = React.useState("");
  const [gateway, setGateway] = React.useState(false);
  const [tried, setTried] = React.useState(false);
  const [busy, setBusy] = React.useState<number | null>(null);

  const load = React.useCallback(async () => {
    try {
      setError(null);
      const [w, rs] = await Promise.all([getMyWallet(), getMyPaymentRequests()]);
      setWallet(w); setRequests(rs);
    } catch (e) {
      setError(e instanceof ApiError ? e.detail : "Could not load your wallet.");
    } finally { setLoading(false); }
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  const balance = wallet?.balanceUsd ?? 0;
  const pending = requests.filter((r) => r.status === "PENDING");
  const topUpAmt = Math.round(Number(topUp) * 100) / 100;
  const topUpErr = !/^\d+(\.\d{1,2})?$/.test(topUp.trim()) || topUpAmt <= 0 ? "Enter an amount above 0." : undefined;

  function addFunds() {
    setTried(true);
    if (topUpErr) return;
    setGateway(true);
  }
  async function approve(r: PaymentRequest) {
    setBusy(r.requestId);
    try { await approveRequest(r.requestId); toast.success(`Paid ${money(r.amountUsd)} from your wallet`); await load(); }
    catch (e) { toast.error(e instanceof ApiError ? e.detail : "Could not approve the payment."); }
    finally { setBusy(null); }
  }
  async function decline(r: PaymentRequest) {
    setBusy(r.requestId);
    try { await declineRequest(r.requestId); toast.success("Payment declined"); await load(); }
    catch (e) { toast.error(e instanceof ApiError ? e.detail : "Could not decline the payment."); }
    finally { setBusy(null); }
  }

  if (loading) return <PortalLoading label="Loading your wallet…" />;
  if (error) return <ErrorState title="Can’t load your wallet" body={error} onRetry={() => { setLoading(true); void load(); }} />;

  return (
    <div className="flex flex-col gap-8">
      <header>
        <h1 className="text-h2 font-semibold text-ink">CARE Wallet</h1>
        <p className="mt-1 text-base text-ink-2">Keep a balance to approve payments for your voyage. Nothing is charged without your approval.</p>
      </header>

      <div className="grid gap-6 md:grid-cols-3">
        <section className={cn(card, "md:col-span-1 flex flex-col justify-between")}>
          <div>
            <p className="text-sm font-medium text-muted">Balance</p>
            <p className="mt-1 text-display font-semibold text-ink tabular-nums"><Money value={balance} /></p>
          </div>
          <form noValidate onSubmit={(e) => { e.preventDefault(); addFunds(); }} className="mt-5 flex flex-col gap-2">
            <Field id="wallet-topup" label="Add funds" error={tried ? topUpErr : undefined}>
              <InputAddon before="$" inputMode="decimal" value={topUp} onChange={(e) => setTopUp(e.target.value)} placeholder="0.00" />
            </Field>
            <Button type="submit" variant="primary"><Plus aria-hidden />Add funds</Button>
          </form>
        </section>

        <section className={cn(card, "md:col-span-2")}>
          <h2 className="mb-3 text-md font-medium text-ink">Awaiting your approval</h2>
          {pending.length === 0 ? (
            <p className="text-base text-ink-2">Nothing to approve right now.</p>
          ) : (
            <ul className="flex list-none flex-col gap-3 p-0">
              {pending.map((r) => {
                const short = balance < r.amountUsd;
                return (
                  <li key={r.requestId} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-rule bg-paper-2 px-4 py-3">
                    <div>
                      <p className="text-base font-medium text-ink">{money(r.amountUsd)} for {r.groupName}</p>
                      <p className="text-sm text-muted">{short ? <span className="text-danger">Top up {money(r.amountUsd - balance)} more to approve</span> : "Ready to approve from your balance"}</p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="ghost" disabled={busy === r.requestId} onClick={() => decline(r)}>Decline</Button>
                      <Button size="sm" variant="primary" loading={busy === r.requestId} disabled={short || busy === r.requestId} onClick={() => approve(r)}><Check aria-hidden />Approve</Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section>
        <h2 className="mb-3 text-md font-medium text-ink">Wallet activity</h2>
        {!wallet || wallet.transactions.length === 0 ? (
          <EmptyState title="No activity yet" body="Top-ups, payments and refunds will show here." />
        ) : (
          <div className="overflow-hidden rounded-lg border border-rule bg-surface">
            <table className="w-full text-base">
              <thead><tr className="border-b border-rule text-left text-sm text-muted">
                <th className="px-4 py-2.5 font-medium">Date</th><th className="px-4 py-2.5 font-medium">Type</th>
                <th className="px-4 py-2.5 text-right font-medium">Amount</th><th className="px-4 py-2.5 text-right font-medium">Balance</th>
              </tr></thead>
              <tbody>
                {wallet.transactions.map((t) => {
                  const credit = t.txnType !== "CHARGE";
                  const label = t.txnType === "TOPUP" ? "Top-up" : t.txnType === "REFUND" ? "Refund" : "Payment";
                  return (
                    <tr key={t.txnId} className="border-b border-rule last:border-0">
                      <td className="px-4 py-2.5 text-ink-2">{date(t.createdAt.slice(0, 10))}</td>
                      <td className="px-4 py-2.5"><Tag tone={credit ? "success" : "info"}>{label}</Tag></td>
                      <td className={cn("px-4 py-2.5 text-right font-medium tabular-nums", credit ? "text-ink" : "text-ink")}>{credit ? "+" : "−"}{money(t.amountUsd)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-ink-2">{money(t.balanceAfterUsd)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <PaymentGateway open={gateway} amount={topUpAmt} method="CREDIT" kind="PAYMENT"
        onApproved={async () => {
          try { await topUpMyWallet(topUpAmt); await load(); setTopUp(""); setTried(false); return true; }
          catch (e) { toast.error(e instanceof ApiError ? e.detail : "Top-up failed."); return false; }
        }}
        onClose={() => setGateway(false)} />
    </div>
  );
}
