// Passenger logins (Phase 6, admin). Give a passenger from the master directory a portal login:
// username is their email, first password is their date of birth (DDMMYYYY), changed on first sign-in (handoff 4).
import * as React from "react";
import { EmptyState } from "@/components/domain/states";
import { useSearchParams } from "react-router";
import * as db from "@/mock/data";
import { useDb } from "@/mock/store";
import { api } from "@/api/client";
import { useWrite } from "@/app/use-write";
import { date } from "@/lib/format";
import { PageHeader } from "@/components/domain/page-header";
import { SearchBox, TableFrame, Toolbar, usePaged, Pager } from "@/components/domain/table-tools";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { Tag } from "@/components/ui/misc";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { KeyValues } from "@/components/domain/table-tools";

const dobPassword = (dob: string) => dob.split("-").reverse().join("");

export function PassengerLogins() {
  useDb();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const show = params.get("show") ?? "all";
  const set = (k: string, v: string) => { const n = new URLSearchParams(params); if (v && v !== "all") n.set(k, v); else n.delete(k); setParams(n, { replace: true }); };
  const [confirming, setConfirming] = React.useState<number | null>(null);
  const [offAcct, setOffAcct] = React.useState<{ accountId: number; name: string } | null>(null);
  const run = useWrite();

  const rows = db.passengers.map((p) => {
    const pa = db.passengerAccounts.find((x) => x.passengerId === p.passengerId);
    const a = pa ? db.userAccounts.find((u) => u.accountId === pa.accountId) : undefined;
    return { p, a };
  }).filter(({ p, a }) => (show === "all" || (show === "with" ? !!a : !a)) && (!q || `${p.firstName} ${p.lastName} ${p.email}`.toLowerCase().includes(q.toLowerCase())))
    .sort((x, y) => x.p.lastName.localeCompare(y.p.lastName) || x.p.firstName.localeCompare(y.p.firstName));
  const paged = usePaged(rows);
  const target = confirming ? db.passengers.find((p) => p.passengerId === confirming) : undefined;

  async function create() {
    if (!target) return;
    const ok = await run(() => api.post("/admin/passenger-logins", { passenger_id: target.passengerId }), `Portal login created for ${target.firstName} ${target.lastName}`);
    if (ok) setConfirming(null);
  }

  return (
    <div>
      <PageHeader title="Passenger logins" context="Portal access for passengers in the directory. One login per passenger." />
      <Toolbar>
        <SearchBox value={q} onChange={(v) => set("q", v)} placeholder="Search name or email" />
        <Select value={show} onValueChange={(v) => set("show", v)}>
          <SelectTrigger className="w-52" aria-label="Show"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All passengers</SelectItem><SelectItem value="with">With a login</SelectItem><SelectItem value="without">Without a login</SelectItem></SelectContent>
        </Select>
      </Toolbar>
      {rows.length === 0 ? <EmptyState title="No passengers match" body="Change the search or the filter." action={<Button size="sm" variant="secondary" onClick={() => setParams({}, { replace: true })}>Clear filters</Button>} /> : (
      <TableFrame footer={<Pager paged={paged} noun="passenger" />}>
        <Table>
          <THead><tr><Th>Passenger</Th><Th>Username</Th><Th>Date of birth</Th><Th>Login</Th><Th>Created</Th><Th className="w-48"><span className="sr-only">Actions</span></Th></tr></THead>
          <TBody>
            {paged.slice.map(({ p, a }) => (
              <Tr key={p.passengerId}>
                <Td className="font-medium">{p.firstName} {p.lastName}</Td>
                <Td className="font-mono text-sm">{a ? a.username : <span className="text-muted">{p.email}</span>}</Td>
                <Td>{date(p.dateOfBirth)}</Td>
                <Td>{!a ? <Tag>No login</Tag> : !a.isActive ? <Tag>Turned off</Tag> : a.mustChangePassword ? <Tag tone="warning">First password</Tag> : <Tag tone="success">Active</Tag>}</Td>
                <Td>{a ? date(a.createdDate) : ""}</Td>
                <Td align="right">
                  {!a ? <Button size="sm" variant="secondary" onClick={() => setConfirming(p.passengerId)}>Create login</Button> : (
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => run(() => api.post(`/admin/passenger-logins/${a.accountId}/reset`), `Password reset to birth date for ${p.firstName} ${p.lastName}`)}>Reset to birth date</Button>
                      <Button size="sm" variant="ghost" onClick={() => { if (a.isActive) setOffAcct({ accountId: a.accountId, name: `${p.firstName} ${p.lastName}` }); else run(() => api.put(`/admin/passenger-logins/${a.accountId}`, { is_active: true }), "Portal login turned on"); }}>{a.isActive ? "Turn off" : "Turn on"}</Button>
                    </div>
                  )}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      </TableFrame>
      )}

      <Dialog open={!!target} onOpenChange={(o) => !o && setConfirming(null)}>
        <DialogContent>
          <DialogTitle>Create a portal login for {target?.firstName} {target?.lastName}?</DialogTitle>
          <DialogDescription>They can see their voyage, cabin, packages and statement, and change their password.</DialogDescription>
          {target ? (
            <KeyValues className="mt-5 rounded-md bg-paper-2 p-4" items={[
              ["Username", <span className="font-mono">{target.email}</span>],
              ["First password", <span className="font-mono">{dobPassword(target.dateOfBirth)}</span>],
              ["Must change it", "At first sign-in"],
            ]} />
          ) : null}
          <p className="mt-3 text-sm text-muted">The first password is their date of birth as day, month, year. Tell them in person or by phone.</p>
          <DialogFooter><DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose><Button variant="primary" loading={run.pending} onClick={create}>Create login</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!offAcct} onOpenChange={(o) => !o && setOffAcct(null)}>
        <DialogContent>
          <DialogTitle>Turn off {offAcct?.name}'s portal login?</DialogTitle>
          <DialogDescription>They will no longer be able to sign in to the passenger portal. You can turn it back on at any time.</DialogDescription>
          <DialogFooter>
            <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
            <Button variant="danger" onClick={() => { const t = offAcct!; setOffAcct(null); run(() => api.put(`/admin/passenger-logins/${t.accountId}`, { is_active: false }), "Portal login turned off"); }}>Turn off login</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
