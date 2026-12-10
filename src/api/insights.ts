// Insights API (ADMIN-only). The overview is server-computed aggregates for the main
// panel; the analytics catalog + runner is the §1.9 named-query whitelist. The UI only
// ever sends a query KEY — never SQL. See care_backend/services/insights_service.py.
import { api } from "@/api/client";

export interface Headline {
  business_done: number;
  collected: number;
  pending: number;
  groups_with_balance: number;
  groups_total: number;
}
export interface Kpis {
  voyages: number; cabins_offered: number; cabins_booked: number;
  fill_pct: number; guests_booked: number;
}
export interface OccupancyRow {
  trip_name: string; ship_name: string; start_dt: string | null;
  nights: number; priced: number; booked: number;
}
export interface CollectionsPoint { ym: string; label: string; net: number }
export interface AgeBand { band: string; count: number }
export interface AgeByVoyage { trip: string; label: string; counts: number[] }
export interface DemandRow { activity: string; guests: number }
export interface AdoptionRow { category: string; holders: number }
export interface GroupMixRow { group_type: string; group_count: number; guests: number }

export interface Overview {
  headline: Headline;
  kpis: Kpis;
  planning_voyages: number;
  occupancy: OccupancyRow[];
  collections: CollectionsPoint[];
  age_bands: string[];
  age_hist: AgeBand[];
  age_by_voyage: AgeByVoyage[];
  entertainment_demand: DemandRow[];
  package_adoption: AdoptionRow[];
  group_mix: GroupMixRow[];
}

export interface AnalyticsEntry {
  key: string; title: string; question: string; technique: string;
  explanation: string; sql: string;
}
export interface AnalyticsResult {
  key: string; title: string; columns: string[];
  rows: Record<string, unknown>[]; row_count: number;
}

type Envelope<T> = { success: boolean; data: T };

export const getOverview = () =>
  api.get<Envelope<Overview>>("/insights/overview").then((r) => r.data);

export const listAnalytics = () =>
  api.get<Envelope<AnalyticsEntry[]>>("/insights/analytics").then((r) => r.data);

export const runAnalytics = (key: string) =>
  api.get<Envelope<AnalyticsResult>>(`/insights/analytics/${encodeURIComponent(key)}`).then((r) => r.data);
