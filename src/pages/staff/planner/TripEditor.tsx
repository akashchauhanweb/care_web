// Trip editor (Phase 7). Ordered port calls with arrival and departure; the first call has no arrival and the
// last has no departure. Start port, end port and nights are computed live. Checks: at least two calls, time order,
// and no other trip on the same ship during these dates (handoff rule 3). Reorder by drag or with the arrow buttons.
import * as React from "react";
import { Link, useNavigate, useParams } from "react-router";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AlertTriangle, ArrowDown, ArrowUp, Check, GripVertical, Plus, Trash2 } from "lucide-react";
import * as db from "@/mock/data";
import type { TripSegment } from "@/mock/types";
import { useDb } from "@/mock/store";
import { api } from "@/api/client";
import { useWrite } from "@/app/use-write";
import { portName, segmentsOf, summarizeSegments } from "@/lib/derive";
import { isShipLocked, noShipOverlap, segmentTimeErrors } from "@/lib/rules";
import { dateRange, dateTime } from "@/lib/format";
import { PageHeader } from "@/components/domain/page-header";
import { RouteLine } from "@/components/domain/route-line";
import { ErrorSummary } from "@/components/domain/states";
import { NotFoundPage } from "@/pages/system/StatusPages";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tag } from "@/components/ui/misc";
import { cn } from "@/lib/cn";
import { STATUS_TONE, statusLabel, tripStats } from "./Trips";

interface Row { key: string; portId: string; arrival: string; departure: string }
let keySeq = 0;
const newKey = () => `r${++keySeq}`;

/** Keyed by trip so moving between trips (or to New trip) starts with fresh form state. */
export function TripEditorPage() {
  const { tripId } = useParams();
  return <TripEditor key={tripId ?? "new"} />;
}

function TripEditor() {
  useDb();
  const { tripId } = useParams();
  const nav = useNavigate();
  const run = useWrite();
  const isNew = !tripId;
  const trip = !isNew ? db.trips.find((t) => t.tripId === Number(tripId)) : undefined;
  const st = trip ? tripStats(trip) : undefined;
  const readOnly = false; // trips are never cancelled — the schema has no status/cancel column

  const [name, setName] = React.useState(trip?.tripName ?? "");
  const [shipId, setShipId] = React.useState(trip ? String(trip.shipId) : "");
  const [rows, setRows] = React.useState<Row[]>(() => trip
    ? segmentsOf(trip.tripId).map((s) => ({ key: newKey(), portId: String(s.portId), arrival: s.arrivalDatetime ?? "", departure: s.departureDatetime ?? "" }))
    : [{ key: newKey(), portId: "", arrival: "", departure: "" }, { key: newKey(), portId: "", arrival: "", departure: "" }]);
  const [tried, setTried] = React.useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  if (!isNew && !trip) return <NotFoundPage />;

  const segs: TripSegment[] = rows.map((r, i) => ({
    tripId: trip?.tripId ?? -1, segmentSequence: i + 1, portId: Number(r.portId) || 0,
    arrivalDatetime: i === 0 ? undefined : r.arrival || undefined,
    departureDatetime: i === rows.length - 1 ? undefined : r.departure || undefined,
  }));
  const summary = summarizeSegments(segs);
  const timeErrs = segmentTimeErrors(segs);
  const overlap = shipId && summary.startDate && summary.endDate ? noShipOverlap(Number(shipId), segs, trip?.tripId) : null;
  const rowErr = (i: number) => {
    const r = rows[i]; const out: string[] = [];
    if (!r.portId) out.push("Choose a port.");
    if (i > 0 && !r.arrival) out.push("Enter the arrival.");
    if (i < rows.length - 1 && !r.departure) out.push("Enter the departure.");
    if (timeErrs[i + 1]) out.push(timeErrs[i + 1]);
    return out.join(" ");
  };
  const errors = [
    ...(!name.trim() ? [{ fieldId: "trip-name", message: "Enter a trip name." }] : []),
    ...(!shipId ? [{ fieldId: "trip-ship", message: "Choose a ship." }] : []),
    ...(rows.length < 2 ? [{ fieldId: "add-call", message: "A trip needs at least two port calls." }] : []),
    ...rows.map((_, i) => ({ fieldId: `port-${i}`, message: `Call ${i + 1}: ${rowErr(i)}` })).filter((e) => !e.message.endsWith(": ")),
    ...(overlap ? [{ fieldId: "trip-ship", message: overlap }] : []),
  ];

  function update(i: number, patch: Partial<Row>) { setRows((rs) => rs.map((r, n) => (n === i ? { ...r, ...patch } : r))); }
  function move(i: number, d: -1 | 1) { setRows((rs) => arrayMove(rs, i, i + d)); }
  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    setRows((rs) => arrayMove(rs, rs.findIndex((r) => r.key === e.active.id), rs.findIndex((r) => r.key === e.over!.id)));
  }
  function addCall() {
    setRows((rs) => {
      const last = rs[rs.length - 1];
      // Moving the old final call into the middle: it now needs a departure. Suggest one 9 hours after arrival.
      const suggest = last?.arrival ? new Date(Date.parse(last.arrival) + 9 * 3600_000).toISOString().slice(0, 16) : "";
      return [...rs.slice(0, -1), { ...last, departure: last.departure || suggest }, { key: newKey(), portId: "", arrival: "", departure: "" }];
    });
  }

  async function save() {
    setTried(true);
    if (errors.length) return;
    const itinerary = {
      segments: segs.map((s) => ({
        port_id: s.portId,
        arrival_datetime: s.arrivalDatetime ?? null,
        departure_datetime: s.departureDatetime ?? null,
      })),
    };
    let id = trip?.tripId ?? 0;
    const ok = await run(async () => {
      if (isNew) {
        const res = await api.post<{ trip_id: number }>("/trips", { ship_id: Number(shipId), trip_name: name.trim() });
        id = res.trip_id;
      } else if (name.trim() !== trip!.tripName) {
        await api.put(`/trips/${id}`, { trip_name: name.trim() });
      }
      await api.put(`/trips/${id}/segments`, itinerary);
    }, isNew ? `${name.trim()} created. Next, price its cabins.` : "Itinerary saved");
    if (ok) nav(isNew ? `/staff/pricing?trip=${id}` : "/staff/trips");
  }

  // Only a ship whose layout is locked can host a trip (U8).
  const lockedShips = db.ships.filter((s) => isShipLocked(s.shipId));

  return (
    <div>
      <PageHeader
        title={isNew ? "New trip" : trip!.tripName}
        context={trip ? <span className="inline-flex items-center gap-2"><Tag tone={STATUS_TONE[trip.status]}>{statusLabel(trip.status)}</Tag>{st!.booked} cabins booked, {st!.priced} priced</span> : "Name it, pick a ship, then add the port calls in order."}
        actions={<>
          <Button asChild variant="ghost"><Link to="/staff/trips">Cancel</Link></Button>
          {!readOnly ? <Button variant="primary" loading={run.pending} onClick={() => save()}>{isNew ? "Create draft" : "Save itinerary"}</Button> : null}
        </>}
      />
      {tried ? <div className="mb-6"><ErrorSummary errors={errors} /></div> : null}

      <div className="grid grid-cols-12 gap-8">
        <div className="col-span-9">
          <section className="rounded-md border border-rule bg-surface px-6 pt-6 pb-2">
            <div className="grid grid-cols-2 gap-x-4">
              <Field id="trip-name" label="Trip name" error={tried && !name.trim() ? "Enter a trip name." : undefined}><Input value={name} onChange={(e) => setName(e.target.value)} disabled={readOnly} placeholder="Caribbean Loop" /></Field>
              <Field id="trip-ship" label="Ship" helper={!isNew ? "The ship is fixed once the trip exists" : "Only ships with a locked layout can host a trip"} error={tried && !shipId ? "Choose a ship." : overlap ?? undefined}>
                <Select value={shipId} onValueChange={setShipId} disabled={!isNew || readOnly}>
                  <SelectTrigger id="trip-ship"><SelectValue placeholder="Choose a ship" /></SelectTrigger>
                  <SelectContent>{lockedShips.length ? lockedShips.map((s) => <SelectItem key={s.shipId} value={String(s.shipId)}>{s.shipName}</SelectItem>) : <div className="px-2 py-1.5 text-sm text-muted">No locked ships yet. Lock a ship’s layout in Ships first.</div>}</SelectContent>
                </Select>
              </Field>
            </div>
          </section>

          <section className="mt-6" aria-labelledby="calls-h">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 id="calls-h" className="text-md font-medium text-ink">Port calls</h2>
              <p className="text-sm text-muted">Drag the handle or use the arrows to reorder</p>
            </div>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext items={rows.map((r) => r.key)} strategy={verticalListSortingStrategy}>
                <ol className="flex list-none flex-col gap-2 p-0">
                  {rows.map((r, i) => (
                    <CallRow key={r.key} row={r} index={i} count={rows.length} readOnly={readOnly} error={tried ? rowErr(i) : timeErrs[i + 1]}
                      onChange={(p) => update(i, p)} onMove={(d) => move(i, d)} onRemove={() => setRows((rs) => rs.filter((_, n) => n !== i))} />
                  ))}
                </ol>
              </SortableContext>
            </DndContext>
            {!readOnly ? <Button id="add-call" variant="secondary" className="mt-3" onClick={addCall}><Plus aria-hidden />Add port call</Button> : null}
          </section>
        </div>

        <aside className="col-span-3">
          <div className="sticky top-20 flex flex-col gap-4">
            <section className="rounded-md border border-rule bg-surface p-5" aria-labelledby="sum-h">
              <h2 id="sum-h" className="text-md font-medium text-ink">Derived from the calls</h2>
              <dl className="mt-3 grid grid-cols-3 gap-x-4 gap-y-2.5 text-base [&>dd]:col-span-2">
                <dt className="text-ink-2">Starts</dt><dd className="text-ink">{summary.startPortId ? portName(summary.startPortId) : "Not set"}</dd>
                <dt className="text-ink-2">Ends</dt><dd className="text-ink">{summary.endPortId ? portName(summary.endPortId) : "Not set"}</dd>
                <dt className="text-ink-2">Dates</dt><dd className="whitespace-nowrap text-ink tabular-nums">{summary.startDate && summary.endDate ? dateRange(summary.startDate, summary.endDate) : "Not set"}</dd>
                <dt className="text-ink-2">Nights</dt><dd className="text-xl font-medium text-ink tabular-nums">{summary.nights}</dd>
                <dt className="text-ink-2">Port calls</dt><dd className="text-ink tabular-nums">{rows.length}</dd>
              </dl>
              {segs.every((s) => s.portId) && rows.length >= 2 ? (
                <div className="mt-5 border-t border-rule pt-4">
                  <RouteLine variant="card" draw={false} stops={segs.map((s) => ({ name: portName(s.portId), at: s.arrivalDatetime ?? s.departureDatetime }))} />
                </div>
              ) : null}
            </section>
            <section className="rounded-md border border-rule bg-surface p-5" aria-labelledby="chk-h">
              <h2 id="chk-h" className="text-md font-medium text-ink">Checks</h2>
              <ul className="mt-3 list-none space-y-2 p-0 text-sm">
                <Check2 ok={rows.length >= 2} label="At least two port calls" />
                <Check2 ok={Object.keys(timeErrs).length === 0} label="Times run in order" />
                <Check2 ok={!overlap} label={overlap ? "Overlaps another trip on this ship" : "No other trip on this ship at these dates"} />
              </ul>
            </section>
            {trip ? (
              <div className="flex flex-col gap-2">
                <Button asChild variant="secondary"><Link to={`/staff/pricing?trip=${trip.tripId}`}>Price this trip’s cabins</Link></Button>
              </div>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}

function Check2({ ok, label }: { ok: boolean; label: string }) {
  return <li className={cn("flex items-start gap-2", ok ? "text-ink-2" : "font-medium text-danger")}>{ok ? <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />}{label}</li>;
}

function CallRow({ row, index, count, readOnly, error, onChange, onMove, onRemove }: {
  row: Row; index: number; count: number; readOnly: boolean; error?: string;
  onChange: (p: Partial<Row>) => void; onMove: (d: -1 | 1) => void; onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: row.key, disabled: readOnly });
  const first = index === 0, last = index === count - 1;
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("rounded-md border bg-surface", isDragging ? "z-(--z-raised) border-navy-700 shadow-overlay" : error ? "border-danger/40" : "border-rule")}>
      <div className="flex items-start gap-3 p-3">
        <button type="button" {...attributes} {...listeners} disabled={readOnly} aria-label={`Reorder call ${index + 1}`}
          className="mt-7 inline-flex size-8 shrink-0 cursor-grab items-center justify-center rounded-xs text-muted hover:bg-paper-2 hover:text-ink active:cursor-grabbing disabled:cursor-default">
          <GripVertical className="size-4" aria-hidden />
        </button>
        <span className="mt-8 w-6 shrink-0 font-mono text-sm text-muted tabular-nums">{index + 1}</span>
        <div className="grid min-w-0 flex-1 grid-cols-12 gap-3">
          {/* Port on its own row below 1536px so the date-time fields show their full value */}
          <div className="col-span-12 flex min-w-0 flex-col gap-1.5 2xl:col-span-4">
            <label htmlFor={`port-${index}`} className="text-sm font-medium text-ink">{first ? "Embarks at" : last ? "Ends at" : "Calls at"}</label>
            <Select value={row.portId} onValueChange={(v) => onChange({ portId: v })} disabled={readOnly}>
              <SelectTrigger id={`port-${index}`} aria-invalid={!!error && !row.portId}><SelectValue placeholder="Choose a port" /></SelectTrigger>
              <SelectContent>{db.ports.map((p) => <SelectItem key={p.portId} value={String(p.portId)}>{p.city}, {p.portName}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="col-span-6 flex flex-col gap-1.5 2xl:col-span-4">
            <label htmlFor={`arr-${index}`} className="text-sm font-medium text-ink">Arrives</label>
            {first ? <p className="flex h-9 items-center text-base text-muted">Boarding</p> : <Input id={`arr-${index}`} type="datetime-local" value={row.arrival} onChange={(e) => onChange({ arrival: e.target.value })} disabled={readOnly} className="tabular-nums" />}
          </div>
          <div className="col-span-6 flex flex-col gap-1.5 2xl:col-span-4">
            <label htmlFor={`dep-${index}`} className="text-sm font-medium text-ink">Departs</label>
            {last ? <p className="flex h-9 items-center text-base text-muted">Final port</p> : <Input id={`dep-${index}`} type="datetime-local" value={row.departure} onChange={(e) => onChange({ departure: e.target.value })} disabled={readOnly} className="tabular-nums" />}
          </div>
          {error ? <p className="col-span-12 text-sm text-danger" role="alert">{error}</p> : (row.arrival || row.departure) ? <p className="col-span-12 text-xs text-muted">{[row.arrival && !first ? `In ${dateTime(row.arrival)}` : "", row.departure && !last ? `out ${dateTime(row.departure)}` : ""].filter(Boolean).join(", ")}</p> : null}
        </div>
        {!readOnly ? (
          <div className="mt-6 flex shrink-0 gap-0.5">
            <Button size="icon-sm" variant="ghost" aria-label={`Move call ${index + 1} up`} disabled={first} onClick={() => onMove(-1)}><ArrowUp aria-hidden /></Button>
            <Button size="icon-sm" variant="ghost" aria-label={`Move call ${index + 1} down`} disabled={last} onClick={() => onMove(1)}><ArrowDown aria-hidden /></Button>
            <Button size="icon-sm" variant="ghost" aria-label={`Remove call ${index + 1}`} disabled={count <= 2} onClick={onRemove}><Trash2 aria-hidden /></Button>
          </div>
        ) : null}
      </div>
    </li>
  );
}
