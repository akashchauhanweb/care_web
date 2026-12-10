// Insights (ADMIN-only). Two divisions:
//   1. Overview: fleet KPI tiles over a mix of server-computed charts (cabin fill
//      columns, collections trend, guest age histogram, demand ranking, party mix).
//   2. Business Analytics: named SQL questions run through a server-side whitelist.
//      The UI sends only a query key, never SQL. See services/insights_service.py.
import * as React from "react";
import { Database, Play, ShieldCheck } from "lucide-react";
import { ApiError } from "@/api/client";
import {
  getOverview, listAnalytics, runAnalytics,
  type Overview, type AnalyticsEntry, type AnalyticsResult,
} from "@/api/insights";
import { money, date, TODAY_ISO } from "@/lib/format";
import { PageHeader } from "@/components/domain/page-header";
import { Stat, StatRow } from "@/components/domain/stat";
import { Tag } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { Panel, HBars, Columns, StackedColumns, AreaLine, Donut, CHART_COLORS } from "@/components/insights/charts";

export function InsightsPage() {
  const [over, setOver] = React.useState<Overview | null>(null);
  const [catalog, setCatalog] = React.useState<AnalyticsEntry[]>([]);
  const [err, setErr] = React.useState<string | null>(null);

  React.useEffect(() => {
    let live = true;
    Promise.all([getOverview(), listAnalytics()])
      .then(([o, c]) => { if (live) { setOver(o); setCatalog(c); } })
      .catch((e) => { if (live) setErr(e instanceof ApiError ? e.detail : "Could not load insights."); });
    return () => { live = false; };
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Insights"
        context={`Operating picture for the fleet. Today is ${date(TODAY_ISO)}.`}
      />
      {err ? <p className="rounded-md border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-ink">{err}</p> : null}

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="analytics">Business Analytics</TabsTrigger>
        </TabsList>
        <TabsContent value="overview">{over ? <OverviewPanel o={over} /> : <Loading />}</TabsContent>
        <TabsContent value="analytics"><AnalyticsPanel catalog={catalog} /></TabsContent>
      </Tabs>
    </div>
  );
}

function Loading() {
  return <p className="py-10 text-center text-sm text-muted">Loading…</p>;
}

// --------------------------------------------------------------------------- //
// Overview
// --------------------------------------------------------------------------- //
function OverviewPanel({ o }: { o: Overview }) {
  const k = o.kpis;
  const [ageView, setAgeView] = React.useState<"voyage" | "all">("voyage");

  const occupancy = o.occupancy.map((r) => ({
    label: r.trip_name.replace(/^Voyage\s+/i, "V"),
    full: `${r.trip_name} · ${r.ship_name} · ${r.booked}/${r.priced} cabins`,
    value: r.priced ? Math.round((r.booked / r.priced) * 100) : 0,
  }));
  const collections = o.collections.map((p) => ({ label: p.label, value: p.net }));
  const ageAll = o.age_hist.map((b) => ({ label: b.band, value: b.count }));
  const ageByVoyage = o.age_by_voyage.map((v) => ({ label: v.label, full: v.trip, segments: v.counts }));
  const demand = o.entertainment_demand.map((r) => ({ label: r.activity, value: r.guests }));
  const adoption = o.package_adoption.map((r) => ({ label: titleCase(r.category), value: r.holders }));
  const parties = o.group_mix.map((r) => ({
    label: titleCase(r.group_type), value: r.group_count, sub: `${r.guests} guests`,
  }));

  const planningNote = o.planning_voyages > 0
    ? ` ${o.planning_voyages} voyage${o.planning_voyages === 1 ? "" : "s"} in planning not shown.`
    : "";

  return (
    <div className="flex flex-col gap-6">
      <StatRow>
        <Stat label="Voyages" value={k.voyages} compare="on the schedule" />
        <Stat label="Cabins booked" value={`${k.cabins_booked} of ${k.cabins_offered}`} compare="across the fleet" />
        <Stat label="Fleet fill" value={`${k.fill_pct}%`} compare="cabins booked vs offered" />
        <Stat label="Guests sailing" value={k.guests_booked} compare="assigned to a cabin" />
      </StatRow>

      <Panel title="Cabin fill by voyage" hint={`Share of offered cabins booked, on-sale voyages.${planningNote}`}>
        <Columns data={occupancy} max={100} fmt={(n) => `${n}%`} />
      </Panel>

      <Panel
        title="Guest age distribution"
        hint={(ageView === "voyage" ? "Booked guests by age band, per on-sale voyage." : "Booked guests by age band, all on-sale voyages combined.") + planningNote}
        action={
          <Toggle
            value={ageView}
            onChange={setAgeView}
            options={[{ value: "voyage", label: "By voyage" }, { value: "all", label: "All voyages" }]}
          />
        }
      >
        {ageView === "voyage"
          ? <StackedColumns data={ageByVoyage} series={o.age_bands} colors={CHART_COLORS.RAMP7} />
          : <Columns data={ageAll} fmt={(n) => `${n}`} histogram />}
      </Panel>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Collections over time" hint="Payments received each month, net of refunds">
          <AreaLine data={collections} fmt={(n) => money(n)} />
        </Panel>
        <Panel title="Entertainment demand" hint="Guests booked onto each activity">
          <HBars data={demand} fmt={(n) => `${n}`} />
        </Panel>
        <Panel title="Booking party mix" hint="Groups by party type">
          <Donut data={parties} centerLabel="groups" colors={[CHART_COLORS.SEA, CHART_COLORS.BLUE[300], CHART_COLORS.BLUE[700]]} />
        </Panel>
        <Panel title="Package adoption" hint="Guests holding a package, by category">
          <Columns data={adoption} fmt={(n) => `${n}`} color={CHART_COLORS.BLUE[400]} />
        </Panel>
      </div>
    </div>
  );
}

const titleCase = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

function Toggle<T extends string>({ value, onChange, options }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[];
}) {
  return (
    <div className="inline-flex rounded-sm border border-rule bg-paper-2 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={
            value === o.value
              ? "rounded-xs bg-surface px-2.5 py-1 text-xs font-medium text-ink shadow-card"
              : "rounded-xs px-2.5 py-1 text-xs text-muted hover:text-ink-2"
          }
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// --------------------------------------------------------------------------- //
// Business Analytics - server-side named-query whitelist
// --------------------------------------------------------------------------- //
function AnalyticsPanel({ catalog }: { catalog: AnalyticsEntry[] }) {
  const [results, setResults] = React.useState<Record<string, AnalyticsResult>>({});
  const [running, setRunning] = React.useState<string | null>(null);
  const [errs, setErrs] = React.useState<Record<string, string>>({});

  const run = async (key: string) => {
    setRunning(key);
    setErrs((e) => ({ ...e, [key]: "" }));
    try {
      const r = await runAnalytics(key);
      setResults((rs) => ({ ...rs, [key]: r }));
    } catch (e) {
      setErrs((es) => ({ ...es, [key]: e instanceof ApiError ? e.detail : "Query failed." }));
    } finally {
      setRunning(null);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <p className="flex items-start gap-2.5 rounded-md border border-rule bg-paper-2 px-4 py-3 text-sm text-ink-2">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-sea" />
        <span>
          Each question runs a reviewed SQL query stored on the server. Running one sends only its
          name, never SQL. The SQL shown below is for reference only and is never submitted from the browser.
        </span>
      </p>

      {catalog.length === 0 ? <Loading /> : catalog.map((q) => (
        <article key={q.key} className="flex flex-col gap-3 rounded-md border border-rule bg-surface p-5 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-md font-medium text-ink">{q.title}</h3>
            <Tag tone="info">{q.technique}</Tag>
          </div>
          <p className="text-sm text-ink-2"><span className="font-medium text-ink">Question. </span>{q.question}</p>
          <p className="text-sm text-muted">{q.explanation}</p>

          <details className="group rounded-sm border border-rule bg-paper-2">
            <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm text-ink-2 select-none">
              <Database className="size-3.5 text-muted" /> Show SQL
            </summary>
            <pre className="overflow-x-auto border-t border-rule px-3 py-3 font-mono text-xs leading-relaxed text-ink">{q.sql}</pre>
          </details>

          <div className="flex items-center gap-3">
            <Button variant="primary" size="sm" loading={running === q.key} onClick={() => run(q.key)}>
              <Play className="size-3.5" /> Run query
            </Button>
            {results[q.key] ? <span className="text-sm text-muted tabular-nums">{results[q.key].row_count} rows</span> : null}
            {errs[q.key] ? <span className="text-sm text-danger">{errs[q.key]}</span> : null}
          </div>

          {results[q.key] ? <ResultTable result={results[q.key]} /> : null}
        </article>
      ))}
    </div>
  );
}

function ResultTable({ result }: { result: AnalyticsResult }) {
  if (result.row_count === 0) return <p className="text-sm text-muted">No rows.</p>;
  const cell = (v: unknown) => {
    if (v === null || v === undefined) return { text: "–", num: false };
    if (typeof v === "number") return { text: v.toLocaleString(), num: true };
    return { text: String(v), num: false };
  };
  return (
    <div className="max-h-96 overflow-auto rounded-sm border border-rule">
      <Table>
        <THead>
          <Tr>{result.columns.map((c) => <Th key={c}>{c}</Th>)}</Tr>
        </THead>
        <TBody>
          {result.rows.map((row, i) => (
            <Tr key={i}>
              {result.columns.map((c) => {
                const { text, num } = cell(row[c]);
                return <Td key={c} align={num ? "right" : undefined} className={num ? "tabular-nums" : undefined}>{text}</Td>;
              })}
            </Tr>
          ))}
        </TBody>
      </Table>
    </div>
  );
}
