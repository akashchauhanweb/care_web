// Audit log (ADMIN-only, under Analytics). A read-only, filterable view of AK_AUDIT_LOG,
// the append-only trail of security-sensitive events. Two capture layers are tagged by
// source: APP (written by the request handlers — logins, wallet operations) and TRIGGER
// (written by AFTER triggers on payments and accounts, which catch a write even if it
// bypasses the app). The UI only reads. See care_backend/services/admin_service.list_audit.
import * as React from "react";
import { ApiError } from "@/api/client";
import { listAudit, type AuditPage, type AuditRow } from "@/api/audit";
import { dateTime } from "@/lib/format";
import { PageHeader } from "@/components/domain/page-header";
import { SearchBox, TableFrame, Toolbar } from "@/components/domain/table-tools";
import { EmptyState } from "@/components/domain/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { Tag, type Tone } from "@/components/ui/misc";

const PAGE_SIZE = 30;

interface Filters {
  source: string;
  action: string;
  actor: string;
  target_type: string;
  date_from: string;
  date_to: string;
}
const EMPTY: Filters = { source: "ALL", action: "ALL", actor: "", target_type: "ALL", date_from: "", date_to: "" };

/** A readable label for an action's severity, so the tag colour is never the only signal. */
function actionTone(action: string): Tone {
  if (action.includes("FAIL") || action.includes("DELETE")) return "danger";
  if (action.includes("DECLINE") || action.includes("CANCEL")) return "warning";
  if (action.includes("LOGIN_OK")) return "success";
  return "neutral";
}

export function AuditLogPage() {
  const [filters, setFilters] = React.useState<Filters>(EMPTY);
  const [offset, setOffset] = React.useState(0);
  const [page, setPage] = React.useState<AuditPage | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  // A filter change resets paging to the first page.
  const setFilter = (k: keyof Filters, v: string) => { setFilters((f) => ({ ...f, [k]: v })); setOffset(0); };
  const clear = () => { setFilters(EMPTY); setOffset(0); };
  const dirty = JSON.stringify(filters) !== JSON.stringify(EMPTY);

  React.useEffect(() => {
    let live = true;
    setLoading(true);
    listAudit({
      source: filters.source === "ALL" ? undefined : filters.source,
      action: filters.action === "ALL" ? undefined : filters.action,
      actor: filters.actor.trim() || undefined,
      target_type: filters.target_type === "ALL" ? undefined : filters.target_type,
      date_from: filters.date_from || undefined,
      date_to: filters.date_to || undefined,
      limit: PAGE_SIZE,
      offset,
    })
      .then((p) => { if (live) { setPage(p); setErr(null); } })
      .catch((e) => { if (live) setErr(e instanceof ApiError ? e.detail : "Could not load the audit log."); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [filters, offset]);

  const rows = page?.data ?? [];
  const total = page?.total ?? 0;
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + PAGE_SIZE, total);
  const actions = page?.facets.actions ?? [];
  const targets = page?.facets.target_types ?? [];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Audit log"
        context="Every security-sensitive event — payments and voids, account and password changes, logins and wallet activity. Appended by the app and by database triggers; never edited or deleted."
      />

      <Toolbar>
        <SearchBox value={filters.actor} onChange={(v) => setFilter("actor", v)} placeholder="Search actor (username or account id)" />
        <Select value={filters.source} onValueChange={(v) => setFilter("source", v)}>
          <SelectTrigger className="w-40" aria-label="Source"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All sources</SelectItem>
            <SelectItem value="APP">App</SelectItem>
            <SelectItem value="TRIGGER">Trigger</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filters.action} onValueChange={(v) => setFilter("action", v)}>
          <SelectTrigger className="w-52" aria-label="Action"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All actions</SelectItem>
            {actions.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filters.target_type} onValueChange={(v) => setFilter("target_type", v)}>
          <SelectTrigger className="w-40" aria-label="Target type"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All targets</SelectItem>
            {targets.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
        <Input type="date" value={filters.date_from} onChange={(e) => setFilter("date_from", e.target.value)} className="w-40" aria-label="From date" />
        <Input type="date" value={filters.date_to} onChange={(e) => setFilter("date_to", e.target.value)} className="w-40" aria-label="To date" />
        {dirty ? <Button size="sm" variant="ghost" onClick={clear}>Clear</Button> : null}
      </Toolbar>

      {err ? (
        <p className="rounded-md border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-ink">{err}</p>
      ) : loading && !page ? (
        <p className="py-10 text-center text-sm text-muted">Loading…</p>
      ) : rows.length === 0 ? (
        <EmptyState
          title={dirty ? "No events match these filters" : "No events recorded yet"}
          body={dirty ? "Widen the date range or clear the filters." : "Security-sensitive actions will appear here as they happen."}
          action={dirty ? <Button size="sm" onClick={clear}>Clear filters</Button> : undefined}
        />
      ) : (
        <TableFrame footer={
          <div className="flex items-center justify-between gap-4">
            <span>{from}–{to} of {total} event{total === 1 ? "" : "s"}</span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}>Previous</Button>
              <Button size="sm" variant="ghost" disabled={to >= total} onClick={() => setOffset((o) => o + PAGE_SIZE)}>Next</Button>
            </div>
          </div>
        }>
          <Table>
            <THead><tr>
              <Th className="w-44">Time</Th>
              <Th className="w-24">Source</Th>
              <Th className="w-56">Action</Th>
              <Th>Actor</Th>
              <Th>Target</Th>
              <Th>Details</Th>
            </tr></THead>
            <TBody>
              {rows.map((r) => <AuditRowView key={r.audit_id} r={r} />)}
            </TBody>
          </Table>
        </TableFrame>
      )}
    </div>
  );
}

function AuditRowView({ r }: { r: AuditRow }) {
  return (
    <Tr>
      <Td className="whitespace-nowrap text-sm text-ink-2">{dateTime(r.occurred_at)}</Td>
      <Td><Tag tone={r.source === "TRIGGER" ? "navy" : "info"}>{r.source === "TRIGGER" ? "Trigger" : "App"}</Tag></Td>
      <Td><Tag tone={actionTone(r.action)}><span className="font-mono">{r.action}</span></Tag></Td>
      <Td>
        {r.actor_username
          ? <span>{r.actor_username}{r.actor_account_id != null ? <span className="ml-1 text-sm text-muted">#{r.actor_account_id}</span> : null}</span>
          : <span className="text-muted">system</span>}
      </Td>
      <Td className="text-ink-2">{r.target_type ? <span>{r.target_type}{r.target_id != null ? <span className="ml-1 text-sm text-muted">#{r.target_id}</span> : null}</span> : <span className="text-muted">—</span>}</Td>
      <Td className="text-sm text-ink-2">{r.details || <span className="text-muted">—</span>}</Td>
    </Tr>
  );
}
