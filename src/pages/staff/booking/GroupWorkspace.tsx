// Group workspace (Phase 8): everything a booking agent does for one group on one trip.
// Tabs: overview, members, cabins and occupancy, packages, entertainment, payments, statement.
import * as React from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { Crown, Plus, Trash2 } from "lucide-react";
import * as db from "@/mock/data";
import type { GuestGroup, PaymentMethod } from "@/mock/types";
import { useDb } from "@/mock/store";
import { api, ApiError } from "@/api/client";
import { useWrite } from "@/app/use-write";
import { useData } from "@/app/data";
import { createWalletCharge, walletRefund } from "@/api/wallet";
import { groupStatement, stateroom, stateroomType, tripSummary, ship as shipOf } from "@/lib/derive";
import { date, dateRange, dateTime, money, titleCase } from "@/lib/format";
import { TODAY_ISO } from "@/lib/format";
import { PageHeader } from "@/components/domain/page-header";
import { Stat, StatRow } from "@/components/domain/stat";
import { EmptyState } from "@/components/domain/states";
import { TableFrame } from "@/components/domain/table-tools";
import { RouteLine, routeFromTrip } from "@/components/domain/route-line";
import { Money } from "@/components/domain/money";
import { NotFoundPage } from "@/pages/system/StatusPages";
import { PassengerPicker, paxLine } from "@/components/booking/passenger";
import { PaymentGateway } from "@/components/booking/payment-gateway";
import { WalletChargeDialog } from "@/components/booking/wallet-charge-dialog";
import { CabinPicker, OccupancyBoard, PackageMatrix, PrintButton, ReservationForm, StatementView, pkKey, type Assignment } from "@/components/booking/parts";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, InputAddon } from "@/components/ui/input";
import { Radio, RadioGroup } from "@/components/ui/choice";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/toaster";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetBody, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { Tag } from "@/components/ui/misc";

export function GroupWorkspacePage() {
  useDb();
  const { groupId } = useParams();
  const [params, setParams] = useSearchParams();
  const g = db.guestGroups.find((x) => x.groupId === Number(groupId));
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  if (!g) return <NotFoundPage />;
  const trip = db.trips.find((t) => t.tripId === g.tripId)!;
  const s = tripSummary(trip.tripId);
  const st = groupStatement(g.groupId);
  const members = db.groupMembers.filter((m) => m.groupId === g.groupId);
  const cabins = db.stateroomBookings.filter((b) => b.groupId === g.groupId && b.status === "ACTIVE");
  const tab = params.get("tab") ?? "overview";
  const count = (n: number) => <span className="text-sm text-muted tabular-nums">{n}</span>;

  return (
    <div>
      <PageHeader
        title={g.groupName}
        context={<span className="inline-flex flex-wrap items-center gap-2">{st.balance > 0 ? <Tag tone="warning">Balance due</Tag> : st.balance < 0 ? <Tag tone="info">Credit due</Tag> : <Tag tone="success">Paid in full</Tag>}<Link to={`/staff/trips/${trip.tripId}`} className="text-sea hover:underline">{trip.tripName}</Link><span>{shipOf(trip.shipId).shipName}, {dateRange(s.startDate, s.endDate)}</span></span>}
        actions={<Button variant="danger" onClick={() => setDeleteOpen(true)}><Trash2 aria-hidden />Delete group</Button>}
      />

      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="members">Members {count(members.length)}</TabsTrigger>
          <TabsTrigger value="cabins">Cabins and occupancy {count(cabins.length)}</TabsTrigger>
          <TabsTrigger value="packages">Packages</TabsTrigger>
          <TabsTrigger value="entertainment">Entertainment {count(db.entReservations.filter((r) => r.groupId === g.groupId).length)}</TabsTrigger>
          <TabsTrigger value="payments">Payments {count(db.payments.filter((p) => p.groupId === g.groupId).length)}</TabsTrigger>
          <TabsTrigger value="statement">Statement</TabsTrigger>
        </TabsList>
        <TabsContent value="overview"><Overview groupId={g.groupId} onTab={(t) => setParams({ tab: t }, { replace: true })} /></TabsContent>
        <TabsContent value="members"><Members groupId={g.groupId} /></TabsContent>
        <TabsContent value="cabins"><Cabins groupId={g.groupId} /></TabsContent>
        <TabsContent value="packages"><Packages groupId={g.groupId} /></TabsContent>
        <TabsContent value="entertainment"><Entertainment groupId={g.groupId} /></TabsContent>
        <TabsContent value="payments"><Payments groupId={g.groupId} /></TabsContent>
        <TabsContent value="statement"><div className="mb-4 flex justify-end"><PrintButton /></div><StatementView groupId={g.groupId} printable /></TabsContent>
      </Tabs>
      <DeleteGroupDialog group={deleteOpen ? g : null} onClose={() => setDeleteOpen(false)} />
    </div>
  );
}

// ---------- Overview ----------
function Overview({ groupId, onTab }: { groupId: number; onTab: (t: string) => void }) {
  const g = db.guestGroups.find((x) => x.groupId === groupId)!;
  const st = groupStatement(groupId);
  const members = db.groupMembers.filter((m) => m.groupId === groupId);
  const cabins = db.stateroomBookings.filter((b) => b.groupId === groupId && b.status === "ACTIVE");
  const placed = members.filter((m) => db.cabinOccupancy.some((o) => o.passengerId === m.passengerId && cabins.some((c) => c.stateroomId === o.stateroomId && c.tripId === o.tripId))).length;
  const todo = g.status === "CANCELLED" ? [st.balance < 0 && ["payments", `Refund ${money(-st.balance)}`]].filter(Boolean) as [string, string][] : [
    members.length === 0 && ["members", "Add the group’s members"],
    cabins.length === 0 && ["cabins", "Book at least one cabin"],
    cabins.length > 0 && placed < members.length && ["cabins", `Put ${members.length - placed} guest${members.length - placed === 1 ? "" : "s"} in a cabin`],
    st.balance > 0 && ["payments", `Collect ${money(st.balance)}`],
    st.balance < 0 && ["payments", `Refund ${money(-st.balance)}`],
  ].filter(Boolean) as [string, string][];
  return (
    <div className="flex flex-col gap-6">
      <StatRow>
        <Stat label="Guests" value={members.length} compare={`${placed} in a cabin`} />
        <Stat label="Cabins" value={cabins.length} compare={cabins.map((c) => stateroom(c.stateroomId).cabinNumber).join(", ") || "None yet"} />
        <Stat label="Charges" value={<Money value={st.charges} />} compare={`${st.nights} night${st.nights === 1 ? "" : "s"}`} />
        <Stat label={st.balance < 0 ? "Credit due" : "Balance due"} value={<Money value={Math.abs(st.balance)} />} compare={`${money(st.paid - st.refunded)} paid`} />
      </StatRow>
      <div className="grid grid-cols-3 gap-6">
        <section className="col-span-2 rounded-md border border-rule bg-surface p-6">
          <h2 className="mb-4 text-md font-medium text-ink">Voyage</h2>
          <RouteLine stops={routeFromTrip(g.tripId)} variant="card" />
        </section>
        <section className="rounded-md border border-rule bg-surface p-6">
          <h2 className="text-md font-medium text-ink">Still to do</h2>
          {todo.length ? (
            <ul className="mt-3 list-none space-y-2 p-0">{todo.map(([t, label]) => <li key={label}><button type="button" onClick={() => onTab(t)} className="text-left text-base text-sea hover:underline">{label}</button></li>)}</ul>
          ) : <p className="mt-2 text-base text-ink-2">{g.status === "CANCELLED" ? "Nothing. The group is cancelled and settled." : "Nothing. Everyone has a cabin and the balance is paid."}</p>}
        </section>
      </div>
    </div>
  );
}

// ---------- Members ----------
function Members({ groupId }: { groupId: number }) {
  const run = useWrite();
  const g = db.guestGroups.find((x) => x.groupId === groupId)!;
  const members = db.groupMembers.filter((m) => m.groupId === groupId);
  const [removing, setRemoving] = React.useState<number | null>(null);
  const add = (pid: number) => run(() => api.post(`/groups/${groupId}/members`, { passenger_id: pid }), "Member added");
  const makeLead = (pid: number) => run(() => api.put(`/groups/${groupId}/lead`, { passenger_id: pid }), "Group lead updated");
  async function remove(pid: number) {
    // The server refuses to strand a lead or a seated occupant; its message surfaces as the error toast.
    const ok = await run(() => api.del(`/groups/${groupId}/members/${pid}`), "Member removed");
    if (ok) setRemoving(null);
  }
  const rm = removing ? paxLine(removing) : undefined;
  return (
    <div className="grid grid-cols-3 gap-6">
      <div className="col-span-2">
        {members.length === 0 ? <EmptyState title="No members yet" body="Search the passenger directory to add the first member. The first one becomes the group lead." /> : (
          <TableFrame footer="The lead receives the statement and the portal login invitation.">
            <Table>
              <THead><tr><Th>Guest</Th><Th align="right">Age at sailing</Th><Th>Contact</Th><Th>Lead</Th><Th className="w-28"><span className="sr-only">Remove</span></Th></tr></THead>
              <TBody>
                {members.map((m) => {
                  const p = db.passengers.find((x) => x.passengerId === m.passengerId)!; const l = paxLine(m.passengerId, g.tripId);
                  return (
                    <Tr key={m.passengerId}>
                      <Td className="font-medium">{l.name}</Td>
                      <Td align="right">{l.age}{l.under5 ? <span className="ml-1 text-sm text-sea">no bed</span> : null}</Td>
                      <Td className="text-sm text-ink-2">{p.email}<br />{p.phone}</Td>
                      <Td>{m.isLead ? <span className="inline-flex h-8 items-center gap-1.5 px-3 text-sm font-medium text-ink"><Crown className="size-4 text-brass-ink" aria-hidden />Lead</span> : <Button size="sm" variant="ghost" onClick={() => makeLead(m.passengerId)}>Make lead</Button>}</Td>
                      <Td align="right"><Button size="sm" variant="ghost" onClick={() => setRemoving(m.passengerId)}>Remove</Button></Td>
                    </Tr>
                  );
                })}
              </TBody>
            </Table>
          </TableFrame>
        )}
      </div>
      <aside className="self-start rounded-md border border-rule bg-surface p-5">
        <h2 className="mb-3 text-md font-medium text-ink">Add a member</h2>
        <PassengerPicker tripId={g.tripId} exclude={members.map((m) => m.passengerId)} onPick={add} label="Search the directory" />
      </aside>
      <Dialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent>
          <DialogTitle>Remove {rm?.name} from {g.groupName}?</DialogTitle>
          <DialogDescription>Their passenger record stays. If they are the lead or still in a cabin, reassign the lead or take them out of the cabin first.</DialogDescription>
          <DialogFooter><DialogClose asChild><Button variant="ghost">Keep</Button></DialogClose><Button variant="danger-solid" loading={run.pending} onClick={() => removing && remove(removing)}>Remove member</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------- Cabins and occupancy ----------
function Cabins({ groupId }: { groupId: number }) {
  const run = useWrite();
  const g = db.guestGroups.find((x) => x.groupId === groupId)!;
  const tripId = g.tripId;
  const bookings = db.stateroomBookings.filter((b) => b.groupId === groupId && b.status === "ACTIVE");
  const cabinIds = bookings.map((b) => b.stateroomId);
  const members = db.groupMembers.filter((m) => m.groupId === groupId).map((m) => m.passengerId);
  const [picking, setPicking] = React.useState(false);
  const [picked, setPicked] = React.useState<number[]>([]);
  const [releasing, setReleasing] = React.useState<number | null>(null);
  const assignment: Assignment = Object.fromEntries(members.map((pid) => [pid, db.cabinOccupancy.find((o) => o.tripId === tripId && o.passengerId === pid && cabinIds.includes(o.stateroomId))?.stateroomId]));
  const nights = tripSummary(tripId).nights;
  // The board reports the whole new map; translate the per-guest difference into occupant
  // add/remove calls (vacate the old cabin before taking the new one).
  async function setAssignment(a: Assignment) {
    const steps: (() => Promise<unknown>)[] = [];
    for (const pid of members) {
      const before = assignment[pid]; const after = a[pid];
      if (before === after) continue;
      if (before != null) steps.push(() => api.del(`/trips/${tripId}/bookings/${before}/occupants/${pid}`));
      if (after != null) steps.push(() => api.post(`/trips/${tripId}/bookings/${after}/occupants/${pid}`, { passenger_id: pid }));
    }
    if (steps.length) await run(async () => { for (const s of steps) await s(); }, "Cabin assignments updated");
  }
  async function book() {
    const ok = await run(async () => { for (const sid of picked) await api.post(`/trips/${tripId}/bookings`, { stateroom_id: sid, group_id: groupId }); },
      `${picked.length} cabin${picked.length === 1 ? "" : "s"} booked`);
    if (ok) { setPicked([]); setPicking(false); }
  }
  async function release(sid: number) {
    const ok = await run(() => api.del(`/trips/${tripId}/bookings/${sid}`), `Cabin ${stateroom(sid).cabinNumber} released`);
    if (ok) setReleasing(null);
  }
  const rel = releasing != null ? stateroom(releasing) : undefined;
  return (
    <div className="flex flex-col gap-6">
      <section>
        <div className="mb-3 flex items-center justify-between"><h2 className="text-md font-medium text-ink">Booked cabins</h2><Button variant="secondary" onClick={() => setPicking(true)}><Plus aria-hidden />Book cabins</Button></div>
        {bookings.length === 0 ? <EmptyState title="No cabins booked" body="Book cabins from this trip’s priced cabins, then put each guest in one." action={<Button size="sm" variant="primary" onClick={() => setPicking(true)}>Book cabins</Button>} /> : (
          <TableFrame>
            <Table>
              <THead><tr><Th>Cabin</Th><Th>Type</Th><Th>Location</Th><Th align="right">Beds</Th><Th align="right">Per night</Th><Th align="right">Surcharge</Th><Th>Booked</Th><Th className="w-28"><span className="sr-only">Release</span></Th></tr></THead>
              <TBody>
                {bookings.map((b) => {
                  const r = stateroom(b.stateroomId); const t = stateroomType(r.stateroomTypeId); const p = db.tripStaterooms.find((x) => x.tripId === tripId && x.stateroomId === b.stateroomId);
                  return (
                    <Tr key={b.stateroomId}>
                      <Td className="font-mono font-medium">{r.cabinNumber}</Td><Td>{t.typeName}</Td><Td>{titleCase(r.location)}, deck {r.deckNumber}</Td>
                      <Td align="right">{t.numBeds}</Td><Td align="right">{p ? money(p.pricePerNightUsd) : ""}</Td><Td align="right">{p?.extraPricePerPaxNight ? money(p.extraPricePerPaxNight) : <span className="text-muted">None</span>}</Td>
                      <Td>{date(b.bookingDate)}</Td>
                      <Td align="right"><Button size="sm" variant="ghost" onClick={() => setReleasing(b.stateroomId)}>Release</Button></Td>
                    </Tr>
                  );
                })}
              </TBody>
            </Table>
          </TableFrame>
        )}
      </section>
      {bookings.length > 0 && members.length > 0 ? (
        <section>
          <h2 className="mb-3 text-md font-medium text-ink">Who sleeps where</h2>
          <OccupancyBoard tripId={tripId} cabins={cabinIds} members={members} assignment={assignment} onChange={setAssignment} />
        </section>
      ) : null}
      <Sheet open={picking} onOpenChange={(o) => { setPicking(o); if (!o) setPicked([]); }}>
        <SheetContent size="detail" className="max-w-6xl">
          <SheetHeader><SheetTitle>Book cabins for {g.groupName}</SheetTitle><SheetDescription>Only cabins priced for this trip can be booked. {nights} nights.</SheetDescription></SheetHeader>
          <SheetBody><CabinPicker tripId={tripId} value={picked} onChange={setPicked} groupId={groupId} /></SheetBody>
          <SheetFooter><SheetClose asChild><Button variant="ghost">Cancel</Button></SheetClose><Button variant="primary" disabled={!picked.length} loading={run.pending} onClick={book}>Book {picked.length || ""} cabin{picked.length === 1 ? "" : "s"}</Button></SheetFooter>
        </SheetContent>
      </Sheet>
      <Dialog open={releasing !== null} onOpenChange={(o) => !o && setReleasing(null)}>
        <DialogContent>
          <DialogTitle>Release cabin {rel?.cabinNumber}?</DialogTitle>
          <DialogDescription>It goes back on sale for this trip and any guests assigned to it lose their cabin. This cannot be undone.</DialogDescription>
          <DialogFooter><DialogClose asChild><Button variant="ghost">Keep</Button></DialogClose><Button variant="danger-solid" loading={run.pending} onClick={() => releasing != null && release(releasing)}>Release cabin</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------- Packages ----------
function Packages({ groupId }: { groupId: number }) {
  const run = useWrite();
  const g = db.guestGroups.find((x) => x.groupId === groupId)!;
  const members = db.groupMembers.filter((m) => m.groupId === groupId).map((m) => m.passengerId);
  const value = new Set(db.passengerPackages.filter((p) => p.tripId === g.tripId && members.includes(p.passengerId)).map((p) => pkKey(p.passengerId, p.packageId)));
  function onChange(next: Set<string>) {
    const toAdd = [...next].filter((k) => !value.has(k));
    const toRemove = [...value].filter((k) => !next.has(k));
    if (!toAdd.length && !toRemove.length) return;
    // Sales to the same package go in one call (the endpoint takes many passengers).
    const addByPkg = new Map<number, number[]>();
    for (const k of toAdd) { const [pid, pkg] = k.split(":").map(Number); addByPkg.set(pkg, [...(addByPkg.get(pkg) ?? []), pid]); }
    run(async () => {
      for (const [pkg, pids] of addByPkg) await api.post(`/trips/${g.tripId}/packages`, { package_id: pkg, passenger_ids: pids });
      for (const k of toRemove) { const [pid, pkg] = k.split(":").map(Number); await api.del(`/trips/${g.tripId}/packages/${pid}/${pkg}`); }
    }, "Packages updated");
  }
  if (!members.length) return <EmptyState title="No members yet" body="Add members first, then sell them packages." />;
  return <PackageMatrix tripId={g.tripId} members={members} value={value} onChange={onChange} />;
}

// ---------- Entertainment ----------
function Entertainment({ groupId }: { groupId: number }) {
  const run = useWrite();
  const g = db.guestGroups.find((x) => x.groupId === groupId)!;
  const members = db.groupMembers.filter((m) => m.groupId === groupId).map((m) => m.passengerId);
  const res = db.entReservations.filter((r) => r.groupId === groupId);
  const [removing, setRemoving] = React.useState<number | null>(null);
  async function removeRes(resId: number) {
    const ok = await run(() => api.del(`/reservations/${resId}`), "Reservation removed");
    if (ok) setRemoving(null);
  }
  const rmEnt = removing != null ? db.entertainment.find((x) => x.entertainmentId === db.entReservations.find((r) => r.reservationId === removing)?.entertainmentId) : undefined;
  return (
    <div className="grid grid-cols-3 gap-6">
      <div className="col-span-2">
        {res.length === 0 ? <EmptyState title="No reservations yet" body="Reserve an activity for the group. Leave out anyone who is not going." /> : (
          <TableFrame footer="Entertainment is included unless the activity has a fee, which is charged at check-in.">
            <Table>
              <THead><tr><Th>Activity</Th><Th>When</Th><Th>Going</Th><Th align="right">Fee each</Th><Th>Checked in</Th><Th className="w-24"><span className="sr-only">Remove</span></Th></tr></THead>
              <TBody>
                {res.map((r) => {
                  const e = db.entertainment.find((x) => x.entertainmentId === r.entertainmentId)!;
                  const guests = db.entReservationGuests.filter((x) => x.reservationId === r.reservationId);
                  return (
                    <Tr key={r.reservationId}>
                      <Td className="font-medium">{e.entertainmentName}</Td>
                      <Td>{r.reservationDatetime ? dateTime(r.reservationDatetime) : <span className="text-muted">Not scheduled</span>}</Td>
                      <Td className="text-sm">{guests.map((x) => paxLine(x.passengerId).name).join(", ")}</Td>
                      <Td align="right">{e.feeUsd ? money(e.feeUsd) : <span className="text-muted">Included</span>}</Td>
                      <Td>{guests.filter((x) => x.checkedInAt).length} of {guests.length}</Td>
                      <Td align="right"><Button size="sm" variant="ghost" aria-label={`Remove ${e.entertainmentName} reservation`} onClick={() => setRemoving(r.reservationId)}><Trash2 aria-hidden /></Button></Td>
                    </Tr>
                  );
                })}
              </TBody>
            </Table>
          </TableFrame>
        )}
      </div>
      {members.length ? (
        <aside className="self-start rounded-md border border-rule bg-surface p-5">
          <h2 className="mb-3 text-md font-medium text-ink">Reserve an activity</h2>
          <ReservationForm tripId={g.tripId} members={members} reservedIds={res.map((r) => r.entertainmentId)} onSubmit={(drafts) => run(() => Promise.all(drafts.map((d) => api.post(`/groups/${groupId}/reservations`, { entertainment_id: d.entertainmentId, reservation_datetime: d.datetime ?? null, passenger_ids: d.passengerIds }))), drafts.length > 1 ? "Activities reserved" : "Activity reserved")} />
        </aside>
      ) : null}
      <Dialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent>
          <DialogTitle>Remove the {rmEnt?.entertainmentName} reservation?</DialogTitle>
          <DialogDescription>Everyone on it is taken off, along with any check-ins. This cannot be undone.</DialogDescription>
          <DialogFooter><DialogClose asChild><Button variant="ghost">Keep</Button></DialogClose><Button variant="danger-solid" loading={run.pending} onClick={() => removing != null && removeRes(removing)}>Remove reservation</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------- Payments ----------
const METHODS: PaymentMethod[] = ["CREDIT", "DEBIT", "CASH", "WALLET"];
function Payments({ groupId }: { groupId: number }) {
  const run = useWrite();
  const { reload } = useData();
  const st = groupStatement(groupId);
  const pays = db.payments.filter((p) => p.groupId === groupId).sort((a, b) => a.paymentDate.localeCompare(b.paymentDate));
  const members = db.groupMembers.filter((m) => m.groupId === groupId);
  const leadPid = members.find((m) => m.isLead)?.passengerId ?? members[0]?.passengerId;
  const [amount, setAmount] = React.useState(""); const [method, setMethod] = React.useState<PaymentMethod>("CREDIT");
  const [when, setWhen] = React.useState(TODAY_ISO); const [kind, setKind] = React.useState<"PAYMENT" | "REFUND">(st.balance < 0 ? "REFUND" : "PAYMENT"); const [tried, setTried] = React.useState(false);
  const [voiding, setVoiding] = React.useState<number | null>(null);
  const [gateway, setGateway] = React.useState(false);
  const [walletReq, setWalletReq] = React.useState<{ requestId: number; passengerId: number; amount: number } | null>(null);
  const [walletPid, setWalletPid] = React.useState<number | undefined>(leadPid);
  const payPid = walletPid ?? leadPid; // whose wallet a wallet payment uses
  React.useEffect(() => { if (!amount && st.balance !== 0) setAmount(Math.abs(st.balance).toFixed(2)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const amtErr = !/^\d+(\.\d{1,2})?$/.test(amount.trim()) || Number(amount) <= 0 ? "Enter an amount above 0."
    : kind === "REFUND" && Number(amount) > st.paid - st.refunded ? `Refunds cannot exceed ${money(st.paid - st.refunded)} paid.`
    : kind === "PAYMENT" && Number(amount) > Math.max(0, st.balance) ? (st.balance > 0 ? `Payments cannot exceed the ${money(st.balance)} balance.` : "Nothing is owed. Record a refund instead.") : undefined;
  const cents = () => Math.round(Number(amount) * 100) / 100;
  // Card goes through the fake gateway (D-026); cash is taken at the desk. A wallet PAYMENT is not
  // taken here at all — it raises a request the passenger approves in their portal (D-032); a wallet
  // REFUND credits their wallet straight away. The real AK_PAYMENT write is the same shape either way.
  function record() {
    setTried(true); if (amtErr) return;
    if (method === "WALLET") {
      if (payPid == null) { toast.error("This group has no members to charge."); return; }
      if (kind === "REFUND") { void doWalletRefund(payPid); return; }
      void startWalletCharge(payPid); return;
    }
    if (method === "CASH") { void doRecord(); return; }
    setGateway(true);
  }
  // Raise the PENDING request here (a click, so exactly once — no StrictMode double-fire), then hand
  // the request id to the dialog to watch it.
  async function startWalletCharge(pid: number) {
    try {
      const r = await createWalletCharge(groupId, pid, cents());
      setWalletReq({ requestId: r.request_id, passengerId: pid, amount: cents() });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Could not start the wallet request.");
    }
  }
  async function doRecord(): Promise<boolean> {
    const ok = await run(() => api.post(`/groups/${groupId}/payments`, { amount_usd: cents(), payment_method: method, payment_type: kind, payment_date: when }),
      kind === "REFUND" ? "Refund recorded" : "Payment recorded");
    if (ok) { setAmount(""); setTried(false); }
    return ok;
  }
  async function doWalletRefund(pid: number) {
    const ok = await run(() => walletRefund(groupId, pid, cents()), "Refund sent to wallet");
    if (ok) { setAmount(""); setTried(false); }
  }
  async function voidPayment(id: number) {
    const ok = await run(() => api.del(`/payments/${id}`), "Payment voided");
    if (ok) setVoiding(null);
  }
  const vp = voiding != null ? pays.find((p) => p.paymentId === voiding) : undefined;
  return (
    <div className="grid grid-cols-3 gap-6">
      <div className="col-span-2 flex flex-col gap-4">
        <StatRow>
          <Stat label="Charges" value={<Money value={st.charges} tween />} />
          <Stat label="Paid" value={<Money value={st.paid - st.refunded} tween />} compare={st.refunded ? `${money(st.refunded)} refunded` : undefined} />
          <Stat label={st.balance < 0 ? "Credit due" : "Balance due"} value={<Money value={Math.abs(st.balance)} tween />} />
        </StatRow>
        {pays.length === 0 ? <EmptyState title="No payments yet" body="Record the deposit or full payment. A group can pay in several parts." /> : (
          <TableFrame>
            <Table>
              <THead><tr><Th>Date</Th><Th>Type</Th><Th>Method</Th><Th align="right">Amount</Th><Th>Reference</Th><Th className="w-20"><span className="sr-only">Void</span></Th></tr></THead>
              <TBody>{pays.map((p) => (
                <Tr key={p.paymentId}>
                  <Td>{date(p.paymentDate)}</Td>
                  <Td>{p.paymentType === "REFUND" ? <Tag tone="info">Refund</Tag> : <Tag tone="success">Payment</Tag>}</Td>
                  <Td>{titleCase(p.paymentMethod)}</Td>
                  <Td align="right" className="font-medium">{p.paymentType === "REFUND" ? `−${money(p.amountUsd)}` : money(p.amountUsd)}</Td>
                  <Td className="font-mono text-sm text-muted">PAY-{String(p.paymentId).padStart(5, "0")}</Td>
                  <Td align="right"><Button size="sm" variant="ghost" onClick={() => setVoiding(p.paymentId)}>Void</Button></Td>
                </Tr>
              ))}</TBody>
            </Table>
          </TableFrame>
        )}
      </div>
      <aside className="self-start rounded-md border border-rule bg-surface p-5">
        <h2 className="mb-3 text-md font-medium text-ink">Record a {kind === "REFUND" ? "refund" : "payment"}</h2>
        <form noValidate onSubmit={(e) => { e.preventDefault(); record(); }} className="flex flex-col gap-2">
          <RadioGroup value={kind} onValueChange={(v) => setKind(v as "PAYMENT" | "REFUND")} className="mb-2 grid-cols-2" aria-label="Type">
            <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-base"><Radio value="PAYMENT" />Payment</label>
            <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-base"><Radio value="REFUND" />Refund</label>
          </RadioGroup>
          <Field id="pay-amt" label="Amount" error={tried ? amtErr : undefined}><InputAddon before="$" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          <div className="-mt-1 flex flex-wrap gap-2">{st.balance > 0 && kind === "PAYMENT" ? <><Button size="sm" variant="secondary" onClick={() => setAmount(st.balance.toFixed(2))}>Full balance</Button><Button size="sm" variant="secondary" onClick={() => setAmount((Math.round(st.balance * 50) / 100).toFixed(2))}>Half</Button></> : null}</div>
          <fieldset className="mt-1">
            <legend className="mb-1.5 text-sm font-medium text-ink">Method</legend>
            <RadioGroup value={method} onValueChange={(v) => setMethod(v as PaymentMethod)} className="grid-cols-2" aria-label="Method">
              {METHODS.map((m) => <label key={m} className="flex min-h-10 cursor-pointer items-center gap-2.5 text-base"><Radio value={m} />{titleCase(m)}</label>)}
            </RadioGroup>
          </fieldset>
          {method === "WALLET" ? (
            <Field id="pay-wallet-pax" label="Whose wallet" helper={kind === "PAYMENT" ? "They approve the charge in their portal." : "The refund is credited to their wallet."}>
              <Select value={payPid != null ? String(payPid) : ""} onValueChange={(v) => setWalletPid(Number(v))}>
                <SelectTrigger id="pay-wallet-pax"><SelectValue placeholder="Choose a member" /></SelectTrigger>
                <SelectContent>{members.map((m) => <SelectItem key={m.passengerId} value={String(m.passengerId)}>{paxLine(m.passengerId).name}{m.isLead ? " (lead)" : ""}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          ) : null}
          <Field id="pay-date" label="Date"><Input type="date" value={when} max={TODAY_ISO} onChange={(e) => setWhen(e.target.value)} className="tabular-nums" /></Field>
          <Button type="submit" variant="primary" loading={run.pending}>{method === "WALLET" && kind === "PAYMENT" ? "Request from wallet" : `Record ${kind === "REFUND" ? "refund" : "payment"}`}</Button>
        </form>
      </aside>
      <Dialog open={voiding !== null} onOpenChange={(o) => !o && setVoiding(null)}>
        <DialogContent>
          <DialogTitle>Void this {vp?.paymentType === "REFUND" ? "refund" : "payment"}?</DialogTitle>
          <DialogDescription>{vp ? `${vp.paymentType === "REFUND" ? "Refund" : "Payment"} of ${money(vp.amountUsd)} by ${titleCase(vp.paymentMethod).toLowerCase()} on ${date(vp.paymentDate)} is removed from the statement. This cannot be undone.` : ""}</DialogDescription>
          <DialogFooter><DialogClose asChild><Button variant="ghost">Keep</Button></DialogClose><Button variant="danger-solid" loading={run.pending} onClick={() => voiding != null && voidPayment(voiding)}>Void</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <PaymentGateway open={gateway} amount={cents()} method={method} kind={kind} onApproved={doRecord} onClose={() => setGateway(false)} />
      {walletReq ? (
        <WalletChargeDialog open requestId={walletReq.requestId} passengerName={paxLine(walletReq.passengerId).name} amount={walletReq.amount}
          onApproved={() => reload()} onClose={() => { setWalletReq(null); setAmount(""); setTried(false); }} />
      ) : null}
    </div>
  );
}

// ---------- Delete group ----------
// Part 1 has no group-status/cancel column (D-028): a group is either active or gone.
// Deleting is only possible once it has no cabins, packages, reservations or payments;
// the server returns 409 otherwise and that message surfaces to the agent.
function DeleteGroupDialog({ group, onClose }: { group: GuestGroup | null; onClose: () => void }) {
  const run = useWrite();
  const nav = useNavigate();
  if (!group) return null;
  const members = db.groupMembers.filter((m) => m.groupId === group.groupId).length;
  async function del() {
    const ok = await run(() => api.del(`/groups/${group!.groupId}`), "Group deleted");
    if (ok) nav("/staff/groups"); else onClose();
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogTitle>Delete {group.groupName}?</DialogTitle>
        <DialogDescription>
          This removes the group and its {members} member{members === 1 ? "" : "s"}. The passenger records stay. A group with cabins booked, packages, reservations or payments cannot be deleted — release or remove those first. This cannot be undone.
        </DialogDescription>
        <DialogFooter>
          <DialogClose asChild><Button variant="ghost">Keep group</Button></DialogClose>
          <Button variant="danger-solid" loading={run.pending} onClick={del}>Delete group</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
