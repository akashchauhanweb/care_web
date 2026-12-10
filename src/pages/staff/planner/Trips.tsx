// Trips list (Phase 7, Trips and bookings or Admin). Start and end port, dates and nights are derived from the
// itinerary, never stored. Status is also derived (a trip with an itinerary and at least one priced cabin is on
// sale, otherwise a draft) — the Part 1 schema has no status column, so there is no manual on-sale/draft toggle.
// Deleting a trip removes its itinerary and pricing; the server refuses a trip that already has bookings.
import * as React from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { MoreHorizontal, Plus } from "lucide-react";
import * as db from "@/mock/data";
import type { Trip, TripStatus } from "@/mock/types";
import { useDb } from "@/mock/store";
import { api } from "@/api/client";
import { useWrite } from "@/app/use-write";
import { tripSummary, portName, ship as shipOf } from "@/lib/derive";
import { dateRange, titleCase } from "@/lib/format";
import { PageHeader } from "@/components/domain/page-header";
import { SearchBox, TableFrame, Toolbar, useSort, RowAction } from "@/components/domain/table-tools";
import { EmptyState } from "@/components/domain/states";
import { RouteLine, routeFromTrip } from "@/components/domain/route-line";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/overlay";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SortTh, Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { Tag, type Tone } from "@/components/ui/misc";

export const STATUS_TONE: Record<TripStatus, Tone> = { DRAFT: "neutral", ON_SALE: "info", DEPARTED: "navy", COMPLETED: "success", CANCELLED: "danger" };
export const statusLabel = (s: TripStatus) => (s === "ON_SALE" ? "On sale" : titleCase(s));

export function tripStats(t: Trip) {
  const cabins = db.staterooms.filter((s) => s.shipId === t.shipId).length;
  const priced = db.tripStaterooms.filter((p) => p.tripId === t.tripId).length;
  const booked = db.stateroomBookings.filter((b) => b.tripId === t.tripId).length;
  const groups = db.guestGroups.filter((g) => g.tripId === t.tripId);
  return { cabins, priced, booked, groups };
}

export function TripsPage() {
  useDb();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "", status = params.get("status") ?? "ALL", shipF = params.get("ship") ?? "ALL";
  const set = (k: string, v: string, def: string) => { const n = new URLSearchParams(params); if (v && v !== def) n.set(k, v); else n.delete(k); setParams(n, { replace: true }); };
  const [deleteId, setDeleteId] = React.useState<number | null>(null);
  const sort = useSort<"start" | "name" | "nights">("start");

  const rows = sort.sort(db.trips.filter((t) =>
    (status === "ALL" || t.status === status) &&
    (shipF === "ALL" || t.shipId === Number(shipF)) &&
    (!q || `${t.tripName} ${segmentsText(t.tripId)}`.toLowerCase().includes(q.toLowerCase()))),
  (t, k) => (k === "name" ? t.tripName : k === "nights" ? tripSummary(t.tripId).nights : tripSummary(t.tripId).startDate ?? "9999"));

  return (
    <div>
      <PageHeader title="Trips" context="Cruises and their itineraries. Ports, dates, nights and on-sale status all come from the port calls and cabin pricing." actions={<Button asChild variant="primary"><Link to="/staff/trips/new"><Plus aria-hidden />New trip</Link></Button>} />
      <Toolbar>
        <SearchBox value={q} onChange={(v) => set("q", v, "")} placeholder="Search trip or port" />
        <Select value={status} onValueChange={(v) => set("status", v, "ALL")}>
          <SelectTrigger className="w-48" aria-label="Status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All statuses</SelectItem>
            {(["DRAFT", "ON_SALE"] as TripStatus[]).map((s) => <SelectItem key={s} value={s}>{statusLabel(s)}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={shipF} onValueChange={(v) => set("ship", v, "ALL")}>
          <SelectTrigger className="w-48" aria-label="Ship"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="ALL">All ships</SelectItem>{db.ships.map((s) => <SelectItem key={s.shipId} value={String(s.shipId)}>{s.shipName}</SelectItem>)}</SelectContent>
        </Select>
      </Toolbar>

      {rows.length === 0 ? (
        <EmptyState title="No trips match these filters" body="Change the filters, or plan a new trip." action={<Button asChild size="sm" variant="primary"><Link to="/staff/trips/new">New trip</Link></Button>} />
      ) : (
        <TableFrame footer={`${rows.length} trips`}>
          <Table>
            <THead><tr>
              <SortTh dir={sort.dirFor("name")} onSort={() => sort.toggle("name")}>Trip</SortTh>
              <Th className="w-56">Route</Th>
              <SortTh dir={sort.dirFor("start")} onSort={() => sort.toggle("start")}>Dates</SortTh>
              <SortTh align="right" className="w-24" dir={sort.dirFor("nights")} onSort={() => sort.toggle("nights")}>Nights</SortTh>
              <Th align="right" className="w-28">Priced</Th><Th align="right" className="w-24">Booked</Th><Th>Status</Th><Th className="w-12"><span className="sr-only">Actions</span></Th>
            </tr></THead>
            <TBody>
              {rows.map((t) => {
                const s = tripSummary(t.tripId); const st = tripStats(t);
                return (
                  <Tr key={t.tripId} className="cursor-pointer" onClick={() => nav(`/staff/trips/${t.tripId}`)}>
                    <Td><RowAction to={`/staff/trips/${t.tripId}`} className="block">{t.tripName}</RowAction><span className="block text-sm whitespace-nowrap text-muted">{shipOf(t.shipId).shipName}, {s.startPortId === s.endPortId ? `round trip from ${portName(s.startPortId)}` : `${portName(s.startPortId)} to ${portName(s.endPortId)}`}</span></Td>
                    <Td><RouteLine stops={routeFromTrip(t.tripId)} variant="inline" draw={false} /></Td>
                    <Td className="whitespace-nowrap">{dateRange(s.startDate, s.endDate)}</Td>
                    <Td align="right">{s.nights}</Td>
                    <Td align="right" className="whitespace-nowrap">{st.priced === 0 ? <span className="text-muted">None</span> : `${st.priced} of ${st.cabins}`}</Td>
                    <Td align="right">{st.booked}</Td>
                    <Td className="keep"><Tag tone={STATUS_TONE[t.status]}>{statusLabel(t.status)}</Tag></Td>
                    <Td align="right" className="keep" onClick={(e) => e.stopPropagation()}>
                      <Menu>
                        <MenuTrigger asChild><Button size="icon-sm" variant="ghost" aria-label={`Actions for ${t.tripName}`}><MoreHorizontal aria-hidden /></Button></MenuTrigger>
                        <MenuContent>
                          <MenuItem onSelect={() => nav(`/staff/trips/${t.tripId}`)}>Edit itinerary</MenuItem>
                          <MenuItem onSelect={() => nav(`/staff/pricing?trip=${t.tripId}`)}>Price cabins</MenuItem>
                          <MenuSeparator />
                          <MenuItem tone="danger" disabled={st.booked > 0} onSelect={() => setDeleteId(t.tripId)}>Delete trip{st.booked > 0 ? " (has bookings)" : ""}</MenuItem>
                        </MenuContent>
                      </Menu>
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        </TableFrame>
      )}
      <DeleteTripDialog tripId={deleteId} onClose={() => setDeleteId(null)} />
    </div>
  );
}

const segmentsText = (tripId: number) => db.tripSegments.filter((s) => s.tripId === tripId).map((s) => portName(s.portId)).join(" ");

function DeleteTripDialog({ tripId, onClose }: { tripId: number | null; onClose: () => void }) {
  const trip = db.trips.find((t) => t.tripId === tripId);
  const run = useWrite();
  if (!trip) return null;
  const st = tripStats(trip);
  async function remove() {
    const ok = await run(() => api.del(`/trips/${trip!.tripId}`), `${trip!.tripName} deleted`);
    if (ok) onClose();
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogTitle>Delete {trip.tripName}?</DialogTitle>
        <DialogDescription>
          This removes the trip, its itinerary and its cabin pricing. {st.priced > 0 ? `Its ${st.priced} priced ${st.priced === 1 ? "cabin is" : "cabins are"} released. ` : ""}This cannot be undone.
        </DialogDescription>
        <DialogFooter><DialogClose asChild><Button variant="ghost">Keep trip</Button></DialogClose><Button variant="danger-solid" onClick={remove} loading={run.pending}>Delete trip</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
