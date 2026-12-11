// Which voyage the passenger portal is showing, backed by the self-scoped /me/* API (not the global store).
// A passenger can be in one group per trip, so the trip also fixes the group. Soonest voyage first; the choice
// is remembered for the browser tab. The provider loads the voyage list once, then the chosen voyage's full
// detail, and exposes both to the shell (picker) and the pages.
import * as React from "react";
import { ApiError } from "@/api/client";
import { getMyTrip, getMyTrips, type VoyageDetail, type VoyageSummary } from "@/api/portal";

export type TripMode = "upcoming" | "past";
interface Ctx {
  voyages: VoyageSummary[];     // the active mode's voyages (upcoming or past)
  mode: TripMode;
  setMode: (m: TripMode) => void;
  counts: { upcoming: number; past: number };
  current?: VoyageSummary;
  choose: (tripId: number) => void;
  detail?: VoyageDetail;
  loading: boolean;      // the voyage list is still loading
  detailLoading: boolean; // the chosen voyage's detail is still loading
  error?: string;
  reload: () => void;
}
const PortalTripContext = React.createContext<Ctx | null>(null);
const KEY = "care.portal.trip";
const MODE_KEY = "care.portal.mode";
const isPastVoyage = (v: VoyageSummary) => { const end = v.endDt ?? v.startDt; return end ? Date.parse(end) < Date.now() : false; };

export function PortalTripProvider({ children }: { passengerId?: number; children: React.ReactNode }) {
  const [voyages, setVoyages] = React.useState<VoyageSummary[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string>();
  const [chosen, setChosen] = React.useState<number | undefined>(() => {
    try { const v = sessionStorage.getItem(KEY); return v ? Number(v) : undefined; } catch { return undefined; }
  });
  const [detail, setDetail] = React.useState<VoyageDetail>();
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [mode, setModeState] = React.useState<TripMode>(() => {
    try { return sessionStorage.getItem(MODE_KEY) === "past" ? "past" : "upcoming"; } catch { return "upcoming"; }
  });
  const setMode = React.useCallback((m: TripMode) => {
    setModeState(m);
    try { sessionStorage.setItem(MODE_KEY, m); } catch { /* storage unavailable */ }
  }, []);

  const loadList = React.useCallback(async () => {
    setLoading(true); setError(undefined);
    try {
      setVoyages(await getMyTrips());
    } catch (e) {
      setError(e instanceof ApiError ? e.detail : "Could not load your voyages.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => { void loadList(); }, [loadList]);

  // Split the list by whether the voyage has already sailed; the active mode drives both the trip
  // picker and which voyage is shown, so "Upcoming" and "Past" are two views over the same data.
  const upcoming = voyages.filter((v) => !isPastVoyage(v));
  const past = voyages.filter(isPastVoyage);
  const modeVoyages = mode === "past" ? past : upcoming;
  const current = modeVoyages.find((v) => v.tripId === chosen) ?? modeVoyages[0];
  const currentTripId = current?.tripId;

  // On first load, if there's nothing upcoming but there are past trips, open on Past.
  const autoPicked = React.useRef(false);
  React.useEffect(() => {
    if (loading || autoPicked.current) return;
    autoPicked.current = true;
    if (mode === "upcoming" && upcoming.length === 0 && past.length > 0) setMode("past");
  }, [loading, mode, upcoming.length, past.length, setMode]);

  // Load the chosen voyage's detail. A sequence guard drops a stale response if the choice changes mid-flight.
  const seq = React.useRef(0);
  const loadDetail = React.useCallback(async (tripId: number) => {
    const mine = ++seq.current;
    setDetailLoading(true); setError(undefined);
    try {
      const d = await getMyTrip(tripId);
      if (seq.current === mine) setDetail(d);
    } catch (e) {
      if (seq.current === mine) setError(e instanceof ApiError ? e.detail : "Could not load this voyage.");
    } finally {
      if (seq.current === mine) setDetailLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (currentTripId == null) { setDetail(undefined); return; }
    void loadDetail(currentTripId);
  }, [currentTripId, loadDetail]);

  const choose = React.useCallback((tripId: number) => {
    setChosen(tripId);
    try { sessionStorage.setItem(KEY, String(tripId)); } catch { /* storage unavailable */ }
  }, []);

  const reload = React.useCallback(() => {
    void loadList();
    if (currentTripId != null) void loadDetail(currentTripId);
  }, [loadList, loadDetail, currentTripId]);

  const value: Ctx = { voyages: modeVoyages, mode, setMode, counts: { upcoming: upcoming.length, past: past.length }, current, choose, detail, loading, detailLoading, error, reload };
  return <PortalTripContext.Provider value={value}>{children}</PortalTripContext.Provider>;
}

function useCtx() {
  const c = React.useContext(PortalTripContext);
  if (!c) throw new Error("portal trip hook used outside PortalTripProvider");
  return c;
}

/** The voyage list + current choice, for the shell's voyage picker. */
export function usePortalVoyages() {
  const { voyages, current, choose, loading, mode, setMode, counts } = useCtx();
  return { voyages, current, choose, loading, mode, setMode, counts };
}

/** The chosen voyage's full detail + its load state, for the portal pages. */
export function usePortalVoyage() {
  const { current, detail, detailLoading, loading, error, reload, mode } = useCtx();
  return { summary: current, detail, loading: loading || detailLoading, error, reload, mode };
}
