// Public voyage browsing for self-service booking (phase 1). A holiday-site-style list of
// voyages open for booking and a detail page per voyage — itinerary, staterooms, and a deck
// plan to pick a cabin. Reads the unauthenticated /catalog API, so a visitor can look before
// signing up. Reuses the DeckMap, RouteLine and landing photos the marketing page uses.
import * as React from "react";
import { Link, useParams } from "react-router";
import { ArrowLeft, ArrowRight, LoaderCircle, MapPin, Ship } from "lucide-react";
import { dateRange, money, nights as fmtNights } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useSession } from "@/app/session";
import { Logo } from "@/components/domain/logo";
import { AccountMenu } from "@/components/domain/account-menu";
import { NotificationsBell } from "@/components/domain/notifications-bell";
import { RouteLine } from "@/components/domain/route-line";
import { DeckMap, type DeckCabin } from "@/components/domain/deck-map";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { HERO_POSTER, VENUE_PHOTOS, photoForType } from "@/components/marketing/landing-media";
import { listVoyages, getVoyage, type CatalogVoyage, type CatalogVoyageDetail } from "@/api/catalog";

// A little visual variety for the cards and detail hero, from the landing's own photos.
const CARD_PHOTOS = [
  HERO_POSTER, VENUE_PHOTOS.pool, VENUE_PHOTOS.dining, VENUE_PHOTOS.bar, VENUE_PHOTOS.theatre, VENUE_PHOTOS.spa,
].filter(Boolean) as string[];
const photoFor = (seed: number) => CARD_PHOTOS[seed % CARD_PHOTOS.length];

// --------------------------------------------------------------------------- //
// Shared public header
// --------------------------------------------------------------------------- //
export function PublicHeader() {
  const { session } = useSession();
  return (
    <header className="sticky top-0 z-(--z-sticky-nav) border-b border-rule bg-harbor/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-site items-center gap-8 px-6 sm:px-10">
        <Link to="/" aria-label="CARE Cruise, home"><Logo size="sm" variant="navy" /></Link>
        <div className="ml-auto flex items-center gap-3">
          {session ? (
            <>
              {session.role === "PASSENGER" ? <NotificationsBell /> : null}
              <AccountMenu />
            </>
          ) : (
            <>
              <Link to="/login" className="text-base text-ink-2 hover:text-ink">Sign in</Link>
              <Button size="md" variant="primary" asChild><Link to="/signup">Sign up</Link></Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto flex min-h-[60vh] max-w-site items-center justify-center px-6 text-base text-muted">{children}</div>;
}

// --------------------------------------------------------------------------- //
// Voyage list
// --------------------------------------------------------------------------- //
export function VoyagesPage() {
  const [voyages, setVoyages] = React.useState<CatalogVoyage[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [port, setPort] = React.useState("any");

  React.useEffect(() => { document.title = "Voyages, CARE Cruise"; }, []);
  React.useEffect(() => {
    let alive = true;
    listVoyages().then((v) => alive && setVoyages(v)).catch((e) => alive && setError(e.message ?? "Could not load voyages."));
    return () => { alive = false; };
  }, []);

  // Every port any voyage calls at, for the "Calling at" filter.
  const ports = React.useMemo(() => {
    const set = new Set<string>();
    (voyages ?? []).forEach((v) => v.route.forEach((s) => s.name && set.add(s.name)));
    return [...set].sort();
  }, [voyages]);

  const filtered = React.useMemo(() => (voyages ?? []).filter((v) => {
    const day = v.startDate.slice(0, 10);
    if (from && day < from) return false;
    if (to && day > to) return false;
    if (port !== "any" && !v.route.some((s) => s.name === port)) return false;
    return true;
  }), [voyages, from, to, port]);

  const active = Boolean(from || to || port !== "any");
  const clear = () => { setFrom(""); setTo(""); setPort("any"); };

  return (
    <div className="min-h-dvh bg-harbor text-ink">
      <PublicHeader />
      <div className="mx-auto max-w-site px-6 py-14 sm:px-10">
        {/* Quiet hero: no navy band, harbor-white ground. */}
        <h1 className="max-w-3xl font-display text-h2 text-ink">Indulge in every moment. We've got the rest covered.</h1>
        <p className="mt-4 max-w-xl text-lead text-ink-2">Caribbean and Alaska voyages across the fleet. Pick a route, choose your cabin on the deck plan, and book it.</p>

        {/* Filters */}
        <div className="mt-10 flex flex-wrap items-end gap-x-5 gap-y-4 border-y border-rule py-5">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="f-from">Departing on or after</Label>
            <Input id="f-from" type="date" className="w-48" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="f-to">On or before</Label>
            <Input id="f-to" type="date" className="w-48" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="f-port">Calling at</Label>
            <Select value={port} onValueChange={setPort}>
              <SelectTrigger id="f-port" className="w-56"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="any">Any port</SelectItem>
                {ports.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {active ? <Button variant="ghost" onClick={clear}>Clear</Button> : null}
          {voyages ? <span className="ml-auto self-center text-sm text-muted tabular-nums">{filtered.length} of {voyages.length} voyages</span> : null}
        </div>

        {/* Results */}
        <div className="mt-10">
          {error ? <Centered>{error}</Centered>
            : voyages === null ? (
              <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-muted" role="status">
                <LoaderCircle className="size-7 animate-spin" aria-hidden />
                <p className="text-base">Loading voyages…</p>
              </div>
            )
            : filtered.length === 0 ? (
              <Centered>{active ? "No voyages match these filters. Try widening your dates or clearing the port." : "No voyages are open for booking just now. Please check back soon."}</Centered>
            )
            : (
              <ul className="grid list-none grid-cols-1 gap-6 p-0 md:grid-cols-2 lg:grid-cols-3">
                {filtered.map((v, i) => <VoyageCard key={v.tripId} v={v} photo={photoFor(i)} />)}
              </ul>
            )}
        </div>
      </div>
    </div>
  );
}

function VoyageCard({ v, photo }: { v: CatalogVoyage; photo: string }) {
  const soldOut = v.availableCabins <= 0;
  return (
    <li className="flex flex-col overflow-hidden rounded-lg border border-rule bg-surface shadow-card transition-shadow duration-(--dur-short) hover:shadow-overlay">
      <div className="relative aspect-[16/10] overflow-hidden bg-paper-3">
        <img src={photo} alt="" className="size-full object-cover" loading="lazy" />
        <span className="absolute top-3 left-3 rounded-full bg-navy-900/85 px-3 py-1 text-xs font-medium text-harbor backdrop-blur">
          {v.shipName}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-6">
        <h2 className="font-display text-h3 text-ink">{v.tripName}</h2>
        <p className="mt-1 text-base text-ink-2 tabular-nums">{dateRange(v.startDate, v.endDate)} · {fmtNights(v.nights)}</p>
        <div className="my-5"><RouteLine stops={v.route} variant="card" /></div>
        <div className="mt-auto flex items-end justify-between gap-3 border-t border-rule pt-4">
          <div>
            {v.fromUsd != null ? <p className="text-sm text-muted">from <span className="text-lg font-medium text-ink tabular-nums">{money(v.fromUsd)}</span><span className="text-sm text-muted"> / night</span></p> : <p className="text-sm text-muted">Price on request</p>}
            <span className={cn("mt-1.5 inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums", soldOut ? "bg-danger-soft text-danger" : "bg-success-soft text-success")}>{soldOut ? "Fully booked" : `${v.availableCabins} cabin${v.availableCabins === 1 ? "" : "s"} left`}</span>
          </div>
          <Button variant="primary" asChild><Link to={`/voyages/${v.tripId}`}>View voyage<ArrowRight aria-hidden /></Link></Button>
        </div>
      </div>
    </li>
  );
}

// --------------------------------------------------------------------------- //
// Voyage detail
// --------------------------------------------------------------------------- //
export function VoyageDetailPage() {
  const { tripId } = useParams();
  const { session } = useSession();
  const [d, setD] = React.useState<CatalogVoyageDetail | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let alive = true;
    setD(null); setError(null);
    getVoyage(Number(tripId))
      .then((x) => { if (alive) { setD(x); document.title = `${x.voyage.tripName}, CARE Cruise`; } })
      .catch((e) => alive && setError(e.status === 404 ? "This voyage isn't open for booking." : (e.message ?? "Could not load this voyage.")));
    return () => { alive = false; };
  }, [tripId]);

  if (error) return <div className="min-h-dvh bg-harbor text-ink"><PublicHeader /><Centered>{error}</Centered></div>;
  if (!d) return <div className="min-h-dvh bg-harbor text-ink"><PublicHeader /><Centered>Loading voyage…</Centered></div>;

  const v = d.voyage;
  // Count open cabins from the cabin list itself — the detail endpoint doesn't carry an
  // availableCabins tally, so reading v.availableCabins always read undefined → "Fully booked".
  const availableCabins = d.cabins.filter((c) => !c.booked && c.pricePerNightUsd != null).length;
  const soldOut = availableCabins <= 0;

  return (
    <div className="min-h-dvh bg-harbor text-ink">
      <PublicHeader />

      {/* Hero */}
      <section className="relative isolate overflow-hidden bg-navy-900 text-harbor">
        <img src={photoFor(v.tripId)} alt="" className="absolute inset-0 -z-10 size-full object-cover opacity-45" />
        <div className="absolute inset-0 -z-10 bg-linear-to-t from-navy-900 via-navy-900/60 to-navy-900/30" aria-hidden />
        <div className="mx-auto max-w-site px-6 pt-10 pb-14 sm:px-10">
          <Link to="/voyages" className="inline-flex items-center gap-2 text-sm text-mist hover:text-harbor"><ArrowLeft className="size-4" aria-hidden />All voyages</Link>
          <div className="mt-8 flex items-center gap-2 text-sm text-mist"><Ship className="size-4" aria-hidden />{v.shipName}</div>
          <h1 className="mt-2 font-display text-display text-harbor">{v.tripName}</h1>
          <p className="mt-3 text-lead text-mist tabular-nums">{dateRange(v.startDate, v.endDate)} · {fmtNights(v.nights)} · {v.portCalls} ports</p>
          <dl className="mt-8 flex flex-wrap gap-x-12 gap-y-4 border-t border-harbor-line pt-6">
            <div><dt className="text-sm text-mist">From</dt><dd className="text-xl text-brass tabular-nums">{v.fromUsd != null ? `${money(v.fromUsd)} / night` : "On request"}</dd></div>
            <div><dt className="text-sm text-mist">Embark</dt><dd className="text-xl text-harbor">{v.embarkCity}</dd></div>
            <div><dt className="text-sm text-mist">Return</dt><dd className="text-xl text-harbor">{v.returnCity}</dd></div>
            <div><dt className="text-sm text-mist">Availability</dt><dd className="mt-1"><span className={cn("inline-flex items-center rounded-full px-3 py-1 text-sm font-medium tabular-nums", soldOut ? "bg-danger-soft text-danger" : "bg-success-soft text-success")}>{soldOut ? "Fully booked" : `${availableCabins} cabin${availableCabins === 1 ? "" : "s"} left`}</span></dd></div>
          </dl>
        </div>
      </section>

      {/* Itinerary */}
      <section className="border-b border-rule bg-harbor py-16">
        <div className="mx-auto max-w-site px-6 sm:px-10">
          <h2 className="font-display text-h2 text-ink">The itinerary</h2>
          <div className="mt-8 rounded-lg bg-navy-900 px-8 py-8">
            <RouteLine stops={d.route} variant="hero" tone="navy" />
          </div>
          <ol className="mt-8 list-none border-t border-rule p-0">
            {d.segments.map((s, i) => (
              <li key={s.seq} className="grid grid-cols-12 items-baseline gap-3 border-b border-rule py-3">
                <span className="col-span-1 text-sm text-muted tabular-nums">Day {i + 1}</span>
                <span className="col-span-5 text-base text-ink"><MapPin className="mr-1 inline size-4 text-muted" aria-hidden />{s.city}, {s.country}</span>
                <span className="col-span-3 text-sm text-ink-2">{s.portName}</span>
                <span className="col-span-3 text-right text-sm text-muted tabular-nums">
                  {s.arrival ? `in ${s.arrival.slice(11, 16)}` : "Boarding"}{s.departure ? ` · out ${s.departure.slice(11, 16)}` : ""}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Staterooms on this ship */}
      <section className="border-b border-rule bg-paper-2 py-16">
        <div className="mx-auto max-w-site px-6 sm:px-10">
          <h2 className="font-display text-h2 text-ink">Staterooms on {v.shipName}</h2>
          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {d.roomTypes.map((rt) => {
              const photo = photoForType(rt.typeName);
              return (
                <article key={rt.id} className="overflow-hidden rounded-lg border border-rule bg-surface shadow-card">
                  {photo ? <img src={photo} alt="" className="aspect-[16/9] w-full object-cover" loading="lazy" /> : null}
                  <div className="p-5">
                    <h3 className="font-display text-h3 text-ink">{rt.typeName}</h3>
                    <p className="mt-1 text-sm text-ink-2 tabular-nums">{rt.sizeSqft} sq ft · {rt.numBeds} bed{rt.numBeds === 1 ? "" : "s"} · {rt.numBalconies ? `${rt.numBalconies} balcony` : "no balcony"}</p>
                    <p className="mt-3 text-sm text-muted">{rt.fromUsd != null ? <>from <span className="font-medium text-brass tabular-nums">{money(rt.fromUsd)}</span> / night</> : "Price on request"}</p>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* Pick a cabin */}
      <DeckPicker detail={d} signedIn={!!session} />
    </div>
  );
}

function BookCta({ detail, signedIn, pickedCabin }: { detail: CatalogVoyageDetail; signedIn: boolean; pickedCabin?: number }) {
  // Browse → book. A signed-in guest goes straight to the checkout wizard (with their
  // picked cabin, if any); a visitor signs up first and lands back in the wizard.
  const tripId = detail.voyage.tripId;
  const q = pickedCabin ? `?cabin=${pickedCabin}` : "";
  const to = `/book/${tripId}${q}`;
  return (
    <Button variant="primary" size="xl" className="mt-5 w-full" asChild>
      <Link to={signedIn ? to : `/signup?next=${encodeURIComponent(to)}`}>
        {signedIn ? "Book this voyage" : "Sign up to book"}
      </Link>
    </Button>
  );
}

function DeckPicker({ detail, signedIn }: { detail: CatalogVoyageDetail; signedIn: boolean }) {
  const v = detail.voyage;
  const decks = v.decks.length ? v.decks : [...new Set(detail.cabins.map((c) => c.deckNumber))].sort((a, b) => a - b);
  const [deck, setDeck] = React.useState(decks[0]);
  const [picked, setPicked] = React.useState<number | null>(null);

  const cabins: DeckCabin[] = detail.cabins.filter((c) => c.deckNumber === deck).map((c) => ({
    room: { stateroomId: c.stateroomId, shipId: v.shipId, stateroomTypeId: c.stateroomTypeId, location: c.location, deckNumber: c.deckNumber, cabinNumber: c.cabinNumber },
    status: c.stateroomId === picked ? "selected" : c.booked ? "booked" : c.pricePerNightUsd != null ? "available" : "unpriced",
    price: c.pricePerNightUsd, extra: c.extraPricePerPaxNight, typeName: c.typeName,
    beds: c.beds, sqft: c.sqft, balconies: c.balconies,
  }));
  const chosen = picked != null ? detail.cabins.find((c) => c.stateroomId === picked) : undefined;
  const total = chosen?.pricePerNightUsd != null ? chosen.pricePerNightUsd * v.nights : undefined;

  return (
    <section id="cabin" className="bg-harbor py-16">
      <div className="mx-auto max-w-site px-6 sm:px-10">
        <h2 className="font-display text-h2 text-ink">Pick your cabin</h2>
        <p className="mt-3 max-w-xl text-body text-ink-2">Forward cabins cost the least and the right side the most. Choose an open cabin to see its full price for the voyage.</p>
        <div className="mt-8 grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="rounded-lg border border-rule bg-surface p-6 shadow-card lg:col-span-8">
            <div role="tablist" aria-label="Deck" className="mb-5 inline-flex gap-1 rounded-sm bg-paper-2 p-1">
              {decks.map((dk) => (
                <button key={dk} type="button" role="tab" aria-selected={dk === deck} onClick={() => setDeck(dk)}
                  className={cn("h-8 rounded-xs px-3 text-base whitespace-nowrap transition-colors duration-(--dur-short)", dk === deck ? "bg-surface text-ink shadow-card" : "text-ink-2 hover:text-ink")}>Deck {dk}</button>
              ))}
            </div>
            <DeckMap cabins={cabins} surface="portal" onToggle={(id) => setPicked((p) => (p === id ? null : id))} selectedLabel="Your pick"
              title={<p className="text-md font-medium text-ink">Deck {deck}, {v.shipName}</p>} />
          </div>

          <aside className="rounded-lg border border-rule bg-surface p-6 shadow-card lg:col-span-4">
            {chosen ? (
              <div className="flex flex-col">
                <p className="text-sm text-muted">Cabin</p>
                <p className="font-mono text-2xl text-ink">{chosen.cabinNumber}</p>
                <p className="mt-1 font-display text-h3 text-ink">{chosen.typeName}</p>
                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-rule pt-4 text-sm">
                  <div><dt className="text-muted">Deck &amp; side</dt><dd className="text-ink">{chosen.deckNumber}, {chosen.location.toLowerCase()}</dd></div>
                  <div><dt className="text-muted">Beds</dt><dd className="text-ink tabular-nums">{chosen.beds}</dd></div>
                  <div><dt className="text-muted">Per night</dt><dd className="text-ink tabular-nums">{chosen.pricePerNightUsd != null ? money(chosen.pricePerNightUsd) : "—"}</dd></div>
                  <div><dt className="text-muted">Nights</dt><dd className="text-ink tabular-nums">{v.nights}</dd></div>
                </dl>
                <div className="mt-4 flex items-end justify-between border-t border-rule pt-4">
                  <span className="text-sm text-muted">{fmtNights(v.nights)}, cabin total</span>
                  <span className="text-xl font-medium text-ink tabular-nums">{total != null ? money(total) : "On request"}</span>
                </div>
                <BookCta detail={detail} signedIn={signedIn} pickedCabin={picked ?? undefined} />
                {chosen.extraPricePerPaxNight ? <p className="mt-2 text-xs text-muted">Extra guests in this cabin are {money(chosen.extraPricePerPaxNight)} per guest, per night.</p> : null}
              </div>
            ) : (
              <div className="flex flex-col">
                <p className="text-base text-ink-2">Choose an open cabin on the deck plan to see its price for the whole voyage.</p>
                <BookCta detail={detail} signedIn={signedIn} />
              </div>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
}
