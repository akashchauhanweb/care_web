// Ships list and ship builder (Phase 6, admin). A ship’s structure (cabins, entertainment units, restaurants)
// is editable until any trip references it; then it locks (handoff rule 5). A new ship can start from the
// standard layout (the backend clones a sister ship in one transaction).
// Wired to the API (D-027): reads come from the /snapshot-filled store; every write goes through useWrite,
// which calls the server then reloads the snapshot. Destructive actions confirm first (server deletes aren’t
// locally reversible). The server is authoritative; the client-side checks are instant pre-flight only.
import * as React from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { ArrowRight, Lock, Plus, Trash2, Unlock } from "lucide-react";
import * as db from "@/mock/data";
import type { EntertainmentUnit, Location, Restaurant, RestaurantCategory, Stateroom } from "@/mock/types";
import { useDb } from "@/mock/store";
import { api } from "@/api/client";
import { useWrite } from "@/app/use-write";
import { isShipLocked, shipLockedBy } from "@/lib/rules";
import { stateroomType } from "@/lib/derive";
import { money, time, titleCase } from "@/lib/format";
import { PageHeader } from "@/components/domain/page-header";
import { KeyValues, TableFrame, RowAction } from "@/components/domain/table-tools";
import { EmptyState, LockedBanner } from "@/components/domain/states";
import { DeckMap, type DeckCabin } from "@/components/domain/deck-map";
import { NotFoundPage } from "@/pages/system/StatusPages";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/choice";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetBody, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { Tag } from "@/components/ui/misc";
import { cn } from "@/lib/cn";

// ================= Ships list =================
export function ShipsPage() {
  useDb();
  const nav = useNavigate();
  const run = useWrite();
  const [creating, setCreating] = React.useState(false);
  const [name, setName] = React.useState("");
  const [source, setSource] = React.useState<string>("empty");
  const [tried, setTried] = React.useState(false);
  const taken = db.ships.some((s) => s.shipName.toLowerCase() === name.trim().toLowerCase());
  const err = !name.trim() ? "Enter a ship name." : taken ? "Another ship already has this name." : undefined;
  // Layout sources: locked ships only — a configuration proven on real trips.
  const lockedShips = db.ships.filter((s) => isShipLocked(s.shipId));
  React.useEffect(() => {
    if (creating) setSource(lockedShips[0] ? String(lockedShips[0].shipId) : "empty");
  }, [creating]); // eslint-disable-line react-hooks/exhaustive-deps

  async function create() {
    setTried(true);
    if (err) return;
    let newId = 0;
    const ok = await run(async () => {
      const res = await api.post<{ ship_id: number }>("/admin/ships", { ship_name: name.trim() });
      newId = res.ship_id;
      if (source !== "empty") await api.post(`/admin/ships/${newId}/default-layout`, { source_ship_id: Number(source) });
    }, "Ship created");
    if (ok) { setCreating(false); setName(""); setTried(false); nav(`/staff/ships/${newId}`); }
  }

  return (
    <div>
      <PageHeader title="Ships" context="Each ship’s cabins, entertainment and restaurants. Lock a ship’s layout when it’s final. Only locked ships can be scheduled in the trip planner, and a locked structure is read only." actions={<Button variant="primary" onClick={() => setCreating(true)}><Plus aria-hidden />New ship</Button>} />
      {db.ships.length === 0 ? <EmptyState title="No ships yet" body="Create a ship from the standard layout, then adjust its cabins, entertainment and restaurants." action={<Button size="sm" variant="primary" onClick={() => setCreating(true)}>New ship</Button>} /> : (
      <TableFrame>
        <Table>
          <THead><tr><Th>Ship</Th><Th align="right">Cabins</Th><Th align="right">Decks</Th><Th align="right">Entertainment units</Th><Th align="right">Restaurants</Th><Th>Structure</Th><Th><span className="sr-only">Actions</span></Th></tr></THead>
          <TBody>
            {db.ships.map((s) => {
              const rooms = db.staterooms.filter((r) => r.shipId === s.shipId);
              const by = shipLockedBy(s.shipId);
              const locked = isShipLocked(s.shipId);
              return (
                <Tr key={s.shipId} className="cursor-pointer" onClick={() => nav(`/staff/ships/${s.shipId}`)}>
                  <Td><RowAction to={`/staff/ships/${s.shipId}`}>{s.shipName}</RowAction></Td>
                  <Td align="right">{rooms.length}</Td>
                  <Td align="right">{new Set(rooms.map((r) => r.deckNumber)).size}</Td>
                  <Td align="right">{db.entertainmentUnits.filter((u) => u.shipId === s.shipId).length}</Td>
                  <Td align="right">{db.restaurants.filter((r) => r.shipId === s.shipId).length}</Td>
                  <Td>{locked ? <span className="inline-flex items-center gap-1.5 text-sm whitespace-nowrap text-ink-2" title={by.map((t) => t.tripName).join(", ")}><Lock className="size-3.5" aria-hidden />Locked{by.length ? `, ${by.length} trip${by.length === 1 ? "" : "s"}` : ""}</span> : <span className="inline-flex items-center gap-1.5 text-sm text-success"><Unlock className="size-3.5" aria-hidden />Editable</span>}</Td>
                  <Td align="right"><Button asChild size="sm" variant="ghost"><Link to={`/staff/ships/${s.shipId}`} onClick={(e) => e.stopPropagation()}>{locked ? "View" : "Edit"}<ArrowRight aria-hidden /></Link></Button></Td>
                </Tr>
              );
            })}
          </TBody>
        </Table>
      </TableFrame>
      )}

      <Dialog open={creating} onOpenChange={(o) => { setCreating(o); if (!o) setTried(false); }}>
        <DialogContent>
          <DialogTitle>New ship</DialogTitle>
          <DialogDescription>You can change its layout until you lock it.</DialogDescription>
          <form className="mt-5" noValidate onSubmit={(e) => { e.preventDefault(); create(); }}>
            <Field id="ship-name" label="Ship name" error={tried || (name && taken) ? err : undefined}><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="CARE Solstice" autoFocus /></Field>
            <div className="mt-4">
              <Field id="ship-layout" label="Copy a layout" helper="Start from a locked ship — a layout already proven on real trips — or build it yourself.">
                <Select value={source} onValueChange={setSource}>
                  <SelectTrigger id="ship-layout"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {lockedShips.map((s) => <SelectItem key={s.shipId} value={String(s.shipId)}>{s.shipName} — {db.staterooms.filter((r) => r.shipId === s.shipId).length} cabins</SelectItem>)}
                    <SelectItem value="empty">Empty — I’ll build it</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <DialogFooter><DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose><Button type="submit" variant="primary" loading={run.pending}>Create ship</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ================= Ship builder =================
export function ShipBuilderPage() {
  useDb();
  const { shipId } = useParams();
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const run = useWrite();
  const [confirmDeleteShip, setConfirmDeleteShip] = React.useState(false);
  const ship = db.ships.find((s) => s.shipId === Number(shipId));
  if (!ship) return <NotFoundPage />;
  const locked = isShipLocked(ship.shipId);
  const by = shipLockedBy(ship.shipId);
  const tab = params.get("tab") ?? "cabins";
  const rooms = db.staterooms.filter((r) => r.shipId === ship.shipId);

  async function removeShip() {
    const ok = await run(() => api.del(`/admin/ships/${ship!.shipId}`), `${ship!.shipName} deleted`);
    if (ok) { setConfirmDeleteShip(false); nav("/staff/ships"); }
  }
  function lockShip() { run(() => api.post(`/admin/ships/${ship!.shipId}/lock`), `${ship!.shipName} locked`); }
  function unlockShip() { run(() => api.post(`/admin/ships/${ship!.shipId}/unlock`), `${ship!.shipName} unlocked`); }

  return (
    <div>
      <PageHeader
        title={ship.shipName}
        context={<span className="inline-flex items-center gap-2">{locked ? <Tag tone="navy">Locked</Tag> : <Tag tone="success">Editable</Tag>}<span>{rooms.length} cabins on {new Set(rooms.map((r) => r.deckNumber)).size} decks</span></span>}
        actions={<div className="flex gap-2">
          {!locked ? <>
            {rooms.length > 0 ? <Button variant="primary" onClick={lockShip} loading={run.pending}><Lock aria-hidden />Lock layout</Button> : null}
            <Button variant="danger" onClick={() => setConfirmDeleteShip(true)}><Trash2 aria-hidden />Delete ship</Button>
          </> : (by.length === 0 ? <Button variant="secondary" onClick={unlockShip} loading={run.pending}><Unlock aria-hidden />Unlock</Button> : null)}
          <Button asChild variant="ghost"><Link to="/staff/ships">All ships</Link></Button>
        </div>}
      />
      {locked ? <div className="mb-6">
        {by.length > 0
          ? <LockedBanner shipName={ship.shipName} tripName={by[0].tripName} more={by.length - 1}
              openLabel={by.length > 1 ? "View trips" : "Open trip"}
              onOpenTrip={() => nav(by.length > 1 ? `/staff/trips?ship=${ship.shipId}` : `/staff/trips/${by[0].tripId}`)} />
          : <div className="flex items-center gap-3 rounded-md border border-rule bg-paper-2 px-4 py-3"><Lock className="size-4 shrink-0 text-ink-2" aria-hidden /><p className="flex-1 text-base text-ink">{ship.shipName}'s layout is locked, so cabins, entertainment units and restaurants are read only. It has no trips yet, so unlock it to edit the layout, or schedule a trip from the trip planner.</p></div>}
      </div> : null}
      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="cabins">Cabins <span className="text-sm text-muted tabular-nums">{rooms.length}</span></TabsTrigger>
          <TabsTrigger value="entertainment">Entertainment units <span className="text-sm text-muted tabular-nums">{db.entertainmentUnits.filter((u) => u.shipId === ship.shipId).length}</span></TabsTrigger>
          <TabsTrigger value="restaurants">Restaurants <span className="text-sm text-muted tabular-nums">{db.restaurants.filter((r) => r.shipId === ship.shipId).length}</span></TabsTrigger>
        </TabsList>
        <TabsContent value="cabins"><CabinsTab shipId={ship.shipId} locked={locked} /></TabsContent>
        <TabsContent value="entertainment"><UnitsTab shipId={ship.shipId} locked={locked} /></TabsContent>
        <TabsContent value="restaurants"><RestaurantsTab shipId={ship.shipId} locked={locked} /></TabsContent>
      </Tabs>

      <Dialog open={confirmDeleteShip} onOpenChange={setConfirmDeleteShip}>
        <DialogContent>
          <DialogTitle>Delete {ship.shipName}?</DialogTitle>
          <DialogDescription>This removes the ship and all of its cabins, entertainment units and restaurants. It has no trips, so nothing is booked against it. This cannot be undone.</DialogDescription>
          <DialogFooter><DialogClose asChild><Button variant="ghost">Keep it</Button></DialogClose>
            <Button variant="danger-solid" onClick={removeShip} loading={run.pending}>Delete ship</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------- Cabins ----------
const LOCS: Location[] = ["FORWARD", "AFTER", "LEFT", "RIGHT"];
function CabinsTab({ shipId, locked }: { shipId: number; locked: boolean }) {
  const rooms = db.staterooms.filter((r) => r.shipId === shipId);
  const decks = [...new Set(rooms.map((r) => r.deckNumber))].sort((a, b) => a - b);
  const [deck, setDeck] = React.useState<number | undefined>(decks[0]);
  const [editing, setEditing] = React.useState<Stateroom | "new" | null>(null);
  const current = deck != null && decks.includes(deck) ? deck : decks[0];
  const onDeck = rooms.filter((r) => r.deckNumber === current);
  const cabins: DeckCabin[] = onDeck.map((room) => ({ room, status: "available", note: locked ? "Read only while the ship is locked" : "Select to edit this cabin" }));

  // The CabinDrawer stays mounted below in every case: the empty state's "Add cabin" sets editing="new",
  // so the drawer must exist to open (fixes the dead empty-state button on a ship built without a layout).
  return (
    <div>
      {rooms.length === 0 ? (
        <EmptyState title="This ship has no cabins yet" body="Add cabins one at a time, or delete the ship and create it again from the standard layout." action={!locked ? <Button size="sm" variant="primary" onClick={() => setEditing("new")}><Plus aria-hidden />Add cabin</Button> : undefined} />
      ) : (
      <>
      <div className="mb-4 flex items-center justify-between gap-4">
        <div role="tablist" aria-label="Deck" className="flex gap-1 rounded-sm bg-paper-2 p-1">
          {decks.map((d) => (
            <button key={d} type="button" role="tab" aria-selected={d === current} onClick={() => setDeck(d)}
              className={cn("h-8 rounded-xs px-3 text-base transition-colors duration-(--dur-short)", d === current ? "bg-surface font-medium text-ink shadow-card" : "text-ink-2 hover:text-ink")}>
              Deck {d} <span className="text-sm text-muted tabular-nums">{rooms.filter((r) => r.deckNumber === d).length}</span>
            </button>
          ))}
        </div>
        {!locked ? <Button variant="secondary" onClick={() => setEditing("new")}><Plus aria-hidden />Add cabin</Button> : null}
      </div>
      <div className="rounded-md border border-rule bg-surface p-6">
        <DeckMap cabins={cabins} selectable={false} pricing={false} onToggle={locked ? undefined : (id) => setEditing(db.staterooms.find((s) => s.stateroomId === id) ?? null)}
          title={<p className="text-md font-medium text-ink">Deck {current}{!locked ? <span className="ml-2 text-sm font-normal text-muted">Select a cabin to edit it</span> : null}</p>} />
      </div>
      <h2 className="mt-8 mb-3 text-md font-medium text-ink">Deck {current} by type and location</h2>
      <TableFrame>
        <Table>
          <THead><tr><Th>Stateroom type</Th>{LOCS.map((l) => <Th key={l} align="right">{titleCase(l)}</Th>)}<Th align="right">Total</Th></tr></THead>
          <TBody>
            {db.stateroomTypes.filter((t) => onDeck.some((r) => r.stateroomTypeId === t.stateroomTypeId)).map((t) => (
              <Tr key={t.stateroomTypeId}>
                <Td className="font-medium">{t.typeName}</Td>
                {LOCS.map((l) => <Td key={l} align="right">{onDeck.filter((r) => r.stateroomTypeId === t.stateroomTypeId && r.location === l).length || <span className="text-muted">0</span>}</Td>)}
                <Td align="right" className="font-medium">{onDeck.filter((r) => r.stateroomTypeId === t.stateroomTypeId).length}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      </TableFrame>
      </>
      )}
      <CabinDrawer shipId={shipId} target={editing} defaultDeck={current ?? 7} onClose={() => setEditing(null)} onDeck={setDeck} />
    </div>
  );
}

function CabinDrawer({ shipId, target, defaultDeck, onClose, onDeck }: { shipId: number; target: Stateroom | "new" | null; defaultDeck: number; onClose: () => void; onDeck: (d: number) => void }) {
  const isNew = target === "new";
  const room = target && target !== "new" ? target : undefined;
  const run = useWrite();
  const [f, setF] = React.useState({ cabinNumber: "", deckNumber: "", location: "", typeId: "" });
  const [tried, setTried] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  React.useEffect(() => {
    setTried(false); setConfirmDelete(false);
    setF(room ? { cabinNumber: room.cabinNumber, deckNumber: String(room.deckNumber), location: room.location, typeId: String(room.stateroomTypeId) } : { cabinNumber: "", deckNumber: String(defaultDeck), location: "LEFT", typeId: "" });
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps
  const dup = db.staterooms.some((s) => s.shipId === shipId && s.cabinNumber === f.cabinNumber.trim() && s.stateroomId !== room?.stateroomId);
  const errs = {
    cabinNumber: !f.cabinNumber.trim() ? "Enter a cabin number." : dup ? "This ship already has a cabin with that number." : f.cabinNumber.trim().length > 10 ? "Use 10 characters or fewer." : undefined,
    deckNumber: !/^\d+$/.test(f.deckNumber) || Number(f.deckNumber) <= 0 ? "Enter a deck number above 0." : undefined,
    typeId: !f.typeId ? "Choose a stateroom type." : undefined,
  };
  const valid = !Object.values(errs).some(Boolean);
  async function save() {
    setTried(true); if (!valid) return;
    const body = { stateroom_type_id: Number(f.typeId), location: f.location, deck_number: Number(f.deckNumber), cabin_number: f.cabinNumber.trim() };
    const ok = await run(
      () => (room ? api.put(`/admin/cabins/${room.stateroomId}`, body) : api.post(`/admin/ships/${shipId}/cabins`, body)),
      room ? "Cabin saved" : "Cabin added",
    );
    if (ok) { onDeck(Number(f.deckNumber)); onClose(); }
  }
  async function remove() {
    if (!room) return;
    const ok = await run(() => api.del(`/admin/cabins/${room.stateroomId}`), `Cabin ${room.cabinNumber} removed`);
    if (ok) { setConfirmDelete(false); onClose(); }
  }
  const t = f.typeId ? stateroomType(Number(f.typeId)) : undefined;
  return (
    <Sheet open={target !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        <SheetHeader><SheetTitle>{isNew ? "Add cabin" : `Cabin ${room?.cabinNumber}`}</SheetTitle><SheetDescription>Cabin numbers are unique within the ship.</SheetDescription></SheetHeader>
        <SheetBody>
          <form id="cabin-form" noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="grid grid-cols-2 gap-x-4 gap-y-2">
            <Field id="cb-no" label="Cabin number" error={tried || dup ? errs.cabinNumber : undefined}><Input value={f.cabinNumber} onChange={(e) => setF({ ...f, cabinNumber: e.target.value })} className="font-mono" /></Field>
            <Field id="cb-deck" label="Deck" error={tried ? errs.deckNumber : undefined}><Input inputMode="numeric" value={f.deckNumber} onChange={(e) => setF({ ...f, deckNumber: e.target.value })} className="tabular-nums" /></Field>
            <Field id="cb-type" label="Stateroom type" error={tried ? errs.typeId : undefined} className="col-span-2">
              <Select value={f.typeId} onValueChange={(v) => setF({ ...f, typeId: v })}>
                <SelectTrigger id="cb-type"><SelectValue placeholder="Choose a type" /></SelectTrigger>
                <SelectContent>{db.stateroomTypes.map((x) => <SelectItem key={x.stateroomTypeId} value={String(x.stateroomTypeId)}>{x.typeName}, {x.numBeds} beds</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <fieldset className="col-span-2">
              <legend className="mb-1.5 text-sm font-medium text-ink">Location</legend>
              <div className="grid grid-cols-4 gap-2">
                {LOCS.map((l) => (
                  <label key={l} className={cn("flex h-10 cursor-pointer items-center justify-center gap-2 rounded-sm border text-base transition-colors duration-(--dur-short)", f.location === l ? "border-navy-700 bg-paper-2 font-medium" : "border-rule-strong hover:bg-paper-2")}>
                    <input type="radio" name="loc" className="sr-only" checked={f.location === l} onChange={() => setF({ ...f, location: l })} />
                    <span className={cn("size-3 rounded-xs", { FORWARD: "bg-loc-forward", AFTER: "bg-loc-after", LEFT: "bg-loc-left", RIGHT: "bg-loc-right" }[l])} aria-hidden />{titleCase(l)}
                  </label>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-muted">Price usually rises forward, after, left, right.</p>
            </fieldset>
          </form>
          {t ? <KeyValues className="mt-6 rounded-md bg-paper-2 p-4" items={[["Size", `${t.sizeSqft} sq ft`], ["Beds, guests 5+", t.numBeds], ["Bathrooms", t.numBathrooms], ["Balconies", t.numBalconies]]} /> : null}
        </SheetBody>
        <SheetFooter className="justify-between">
          {room ? <Button variant="danger" onClick={() => setConfirmDelete(true)}><Trash2 aria-hidden />Remove cabin</Button> : <span />}
          <div className="flex gap-2"><SheetClose asChild><Button variant="ghost">Cancel</Button></SheetClose><Button type="submit" form="cabin-form" variant="primary" loading={run.pending}>{isNew ? "Add cabin" : "Save cabin"}</Button></div>
        </SheetFooter>
      </SheetContent>
      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogTitle>Remove cabin {room?.cabinNumber}?</DialogTitle>
          <DialogDescription>This cabin is removed from the ship. This cannot be undone.</DialogDescription>
          <DialogFooter><DialogClose asChild><Button variant="ghost">Keep it</Button></DialogClose>
            <Button variant="danger-solid" onClick={remove} loading={run.pending}>Remove cabin</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Sheet>
  );
}

// ---------- Entertainment units ----------
function UnitsTab({ shipId, locked }: { shipId: number; locked: boolean }) {
  const units = db.entertainmentUnits.filter((u) => u.shipId === shipId);
  const run = useWrite();
  const [entId, setEntId] = React.useState("");
  const [floor, setFloor] = React.useState("");
  const [tried, setTried] = React.useState(false);
  const [confirmRemove, setConfirmRemove] = React.useState<EntertainmentUnit | null>(null);
  const floorErr = !/^\d+$/.test(floor) || Number(floor) <= 0 ? "Enter a floor above 0." : undefined;
  async function add() {
    setTried(true);
    if (!entId || floorErr) return;
    const seq = Math.max(0, ...db.entertainmentUnits.filter((u) => u.shipId === shipId && u.entertainmentId === Number(entId)).map((u) => u.unitSeq)) + 1;
    const body = { entertainment_id: Number(entId), unit_seq: seq, floor_number: Number(floor) };
    const ok = await run(() => api.post(`/admin/ships/${shipId}/entertainment-units`, body), "Unit added");
    if (ok) { setFloor(""); setTried(false); }
  }
  function editFloor(u: EntertainmentUnit, ev: React.FocusEvent<HTMLInputElement>) {
    const v = Number(ev.target.value);
    if (v > 0 && v !== u.floorNumber) {
      run(() => api.put(`/admin/ships/${shipId}/entertainment-units/${u.entertainmentId}/${u.unitSeq}`, { floor_number: v }), "Floor updated");
    } else if (!(v > 0)) {
      ev.target.value = String(u.floorNumber);
    }
  }
  async function removeUnit() {
    if (!confirmRemove) return;
    const u = confirmRemove;
    const ok = await run(() => api.del(`/admin/ships/${shipId}/entertainment-units/${u.entertainmentId}/${u.unitSeq}`), "Unit removed");
    if (ok) setConfirmRemove(null);
  }
  const confirmEnt = confirmRemove ? db.entertainment.find((x) => x.entertainmentId === confirmRemove.entertainmentId) : undefined;
  return (
    <div className="grid grid-cols-3 gap-6">
      <div className="col-span-2">
        {units.length === 0 ? <EmptyState title="No entertainment units yet" body="Place activities from the entertainment catalog on this ship’s floors." /> : (
          <TableFrame>
            <Table>
              <THead><tr><Th>Activity</Th><Th align="right">Unit</Th><Th align="right">Floor</Th><Th>Fee and age</Th>{!locked ? <Th className="w-24"><span className="sr-only">Remove</span></Th> : null}</tr></THead>
              <TBody>
                {[...units].sort((a, b) => a.entertainmentId - b.entertainmentId || a.unitSeq - b.unitSeq).map((u) => {
                  const e = db.entertainment.find((x) => x.entertainmentId === u.entertainmentId)!;
                  return (
                    <Tr key={`${u.entertainmentId}-${u.unitSeq}`}>
                      <Td className="font-medium">{e.entertainmentName}</Td>
                      <Td align="right" className="font-mono text-sm">{u.unitSeq}</Td>
                      <Td align="right">
                        {locked ? u.floorNumber : (
                          <input aria-label={`Floor for ${e.entertainmentName} unit ${u.unitSeq}`} inputMode="numeric" defaultValue={u.floorNumber} key={`${u.entertainmentId}-${u.unitSeq}-${u.floorNumber}`}
                            onBlur={(ev) => editFloor(u, ev)}
                            className="h-8 w-16 rounded-xs border border-rule-strong bg-surface px-2 text-right tabular-nums focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-focus" />
                        )}
                      </Td>
                      <Td className="text-sm text-ink-2">{e.feeUsd ? money(e.feeUsd) : "Free"}{e.minAge ? `, ${e.minAge}+` : ""}</Td>
                      {!locked ? <Td align="right"><Button size="sm" variant="ghost" onClick={() => setConfirmRemove(u)}>Remove</Button></Td> : null}
                    </Tr>
                  );
                })}
              </TBody>
            </Table>
          </TableFrame>
        )}
      </div>
      <aside className="self-start rounded-md border border-rule bg-surface p-5">
        <h2 className="text-md font-medium text-ink">Place a unit</h2>
        {locked ? <p className="mt-2 text-base text-ink-2">Read only while the ship is locked.</p> : (
          <form noValidate onSubmit={(e) => { e.preventDefault(); add(); }} className="mt-4 flex flex-col gap-2">
            <Field id="u-ent" label="Activity" error={tried && !entId ? "Choose an activity." : undefined}>
              <Select value={entId} onValueChange={setEntId}>
                <SelectTrigger id="u-ent"><SelectValue placeholder="Choose" /></SelectTrigger>
                <SelectContent>{db.entertainment.map((e) => <SelectItem key={e.entertainmentId} value={String(e.entertainmentId)}>{e.entertainmentName}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field id="u-floor" label="Floor" error={tried ? floorErr : undefined}><Input inputMode="numeric" value={floor} onChange={(e) => setFloor(e.target.value)} className="tabular-nums" /></Field>
            <Button type="submit" variant="secondary" loading={run.pending}><Plus aria-hidden />Add unit</Button>
            <p className="text-sm text-muted">The unit number counts up for each activity, so a second theater becomes unit 2.</p>
          </form>
        )}
      </aside>
      <Dialog open={!!confirmRemove} onOpenChange={(o) => !o && setConfirmRemove(null)}>
        <DialogContent>
          <DialogTitle>Remove {confirmEnt?.entertainmentName} unit {confirmRemove?.unitSeq}?</DialogTitle>
          <DialogDescription>This unit is removed from the ship’s floors. This cannot be undone.</DialogDescription>
          <DialogFooter><DialogClose asChild><Button variant="ghost">Keep it</Button></DialogClose>
            <Button variant="danger-solid" onClick={removeUnit} loading={run.pending}>Remove unit</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------- Restaurants ----------
const CATS: RestaurantCategory[] = ["BUFFET", "SPECIALTY", "CAFE", "BAR"];
function RestaurantsTab({ shipId, locked }: { shipId: number; locked: boolean }) {
  const venues = db.restaurants.filter((r) => r.shipId === shipId);
  const [editing, setEditing] = React.useState<Restaurant | "new" | null>(null);
  const hours = (r: Restaurant) => (r.openTime === "00:00:00" && r.closeTime === "23:59:59" ? "Open 24 hours" : `${time(r.openTime)} to ${time(r.closeTime)}`);
  return (
    <div>
      {!locked ? <div className="mb-4 flex justify-end"><Button variant="secondary" onClick={() => setEditing("new")}><Plus aria-hidden />Add restaurant</Button></div> : null}
      {venues.length === 0 ? <EmptyState title="No restaurants yet" body="Add the venues guests can eat and drink at on this ship." /> : (
        <TableFrame>
          <Table>
            <THead><tr><Th>Venue</Th><Th>Category</Th><Th>Cuisine</Th><Th align="right">Floor</Th><Th>Hours</Th><Th>Shown to guests as</Th></tr></THead>
            <TBody>
              {venues.map((r) => (
                <Tr key={r.restaurantId} className={cn(!locked && "cursor-pointer")} onClick={() => !locked && setEditing(r)}>
                  <Td>{locked ? <span className="font-medium">{r.restaurantName}</span> : <RowAction onClick={() => setEditing(r)}>{r.restaurantName}</RowAction>}</Td>
                  <Td>{titleCase(r.category)}</Td>
                  <Td>{r.cuisine ?? <span className="text-muted">None</span>}</Td>
                  <Td align="right">{r.floorNumber}</Td>
                  <Td className="tabular-nums">{hours(r)}</Td>
                  <Td className="text-ink-2">{r.servesDesc}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </TableFrame>
      )}
      <RestaurantDrawer shipId={shipId} target={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function RestaurantDrawer({ shipId, target, onClose }: { shipId: number; target: Restaurant | "new" | null; onClose: () => void }) {
  const r = target && target !== "new" ? target : undefined;
  const run = useWrite();
  const [f, setF] = React.useState({ name: "", category: "", cuisine: "", floor: "", open: "", close: "", allDay: false, serves: "" });
  const [tried, setTried] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  React.useEffect(() => {
    setTried(false); setConfirmDelete(false);
    setF(r ? { name: r.restaurantName, category: r.category, cuisine: r.cuisine ?? "", floor: String(r.floorNumber), open: r.openTime.slice(0, 5), close: r.closeTime.slice(0, 5), allDay: r.openTime === "00:00:00" && r.closeTime === "23:59:59", serves: r.servesDesc ?? "" }
      : { name: "", category: "", cuisine: "", floor: "", open: "17:00", close: "22:00", allDay: false, serves: "" });
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps
  const errs = {
    name: !f.name.trim() ? "Enter the venue name." : undefined,
    category: !f.category ? "Choose a category." : undefined,
    cuisine: f.category === "SPECIALTY" && !f.cuisine.trim() ? "Specialty venues need a cuisine." : undefined,
    floor: !/^\d+$/.test(f.floor) || Number(f.floor) <= 0 ? "Enter a floor above 0." : undefined,
    serves: f.serves.length > 80 ? "Keep it to 80 characters." : undefined,
  };
  const valid = !Object.values(errs).some(Boolean);
  async function save() {
    setTried(true); if (!valid) return;
    const body = {
      restaurant_name: f.name.trim(), category: f.category, cuisine: f.category === "SPECIALTY" ? f.cuisine.trim() : null, floor_number: Number(f.floor),
      open_time: f.allDay ? "00:00:00" : `${f.open}:00`, close_time: f.allDay ? "23:59:59" : `${f.close}:00`, serves_desc: f.serves.trim() || null,
    };
    const ok = await run(() => (r ? api.put(`/admin/restaurants/${r.restaurantId}`, body) : api.post(`/admin/ships/${shipId}/restaurants`, body)), r ? "Venue saved" : "Venue added");
    if (ok) onClose();
  }
  async function remove() {
    if (!r) return;
    const ok = await run(() => api.del(`/admin/restaurants/${r.restaurantId}`), `${r.restaurantName} removed`);
    if (ok) { setConfirmDelete(false); onClose(); }
  }
  return (
    <Sheet open={target !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        <SheetHeader><SheetTitle>{r ? r.restaurantName : "Add restaurant"}</SheetTitle><SheetDescription>Restaurants are not reserved. Specialty dining and bars are opened by packages.</SheetDescription></SheetHeader>
        <SheetBody>
          <form id="rest-form" noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="grid grid-cols-2 gap-x-4 gap-y-2">
            <Field id="r-name" label="Venue name" className="col-span-2" error={tried ? errs.name : undefined}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field id="r-cat" label="Category" error={tried ? errs.category : undefined}>
              <Select value={f.category} onValueChange={(v) => setF({ ...f, category: v })}>
                <SelectTrigger id="r-cat"><SelectValue placeholder="Choose" /></SelectTrigger>
                <SelectContent>{CATS.map((c) => <SelectItem key={c} value={c}>{titleCase(c)}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field id="r-floor" label="Floor" error={tried ? errs.floor : undefined}><Input inputMode="numeric" value={f.floor} onChange={(e) => setF({ ...f, floor: e.target.value })} className="tabular-nums" /></Field>
            <Field id="r-cuisine" label="Cuisine" className="col-span-2" helper={f.category === "SPECIALTY" ? "Italian, Mexican, La-carte, Japanese, Chinese" : "Only specialty venues have a cuisine"} error={tried ? errs.cuisine : undefined}>
              <Input value={f.cuisine} disabled={f.category !== "SPECIALTY"} onChange={(e) => setF({ ...f, cuisine: e.target.value })} />
            </Field>
            <label className="col-span-2 flex min-h-11 items-center justify-between text-base"><span>Open 24 hours</span><Switch checked={f.allDay} onCheckedChange={(v) => setF({ ...f, allDay: v })} /></label>
            <Field id="r-open" label="Opens"><Input type="time" value={f.open} disabled={f.allDay} onChange={(e) => setF({ ...f, open: e.target.value })} className="tabular-nums" /></Field>
            <Field id="r-close" label="Closes" helper="May be after midnight"><Input type="time" value={f.close} disabled={f.allDay} onChange={(e) => setF({ ...f, close: e.target.value })} className="tabular-nums" /></Field>
            <Field id="r-serves" label="Shown to guests as" optional className="col-span-2" helper="Short, like All-day buffet or Poolside bar" error={errs.serves}><Input value={f.serves} onChange={(e) => setF({ ...f, serves: e.target.value })} /></Field>
          </form>
        </SheetBody>
        <SheetFooter className="justify-between">
          {r ? <Button variant="danger" onClick={() => setConfirmDelete(true)}><Trash2 aria-hidden />Remove</Button> : <span />}
          <div className="flex gap-2"><SheetClose asChild><Button variant="ghost">Cancel</Button></SheetClose><Button type="submit" form="rest-form" variant="primary" loading={run.pending}>{r ? "Save venue" : "Add venue"}</Button></div>
        </SheetFooter>
      </SheetContent>
      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogTitle>Remove {r?.restaurantName}?</DialogTitle>
          <DialogDescription>This venue is removed from the ship. This cannot be undone.</DialogDescription>
          <DialogFooter><DialogClose asChild><Button variant="ghost">Keep it</Button></DialogClose>
            <Button variant="danger-solid" onClick={remove} loading={run.pending}>Remove venue</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Sheet>
  );
}
