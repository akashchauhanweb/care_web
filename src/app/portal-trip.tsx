// Which voyage the passenger portal is showing, backed by the self-scoped /me/* API (not the global store).
// A passenger can be in one group per trip, so the trip also fixes the group. Soonest voyage first; the choice
// is remembered for the browser tab. The provider loads the voyage list once, then the chosen voyage's full
// detail, and exposes both to the shell (picker) and the pages.
import * as React from "react";
import { ApiError } from "@/api/client";
import { getMyTrip, getMyTrips, type VoyageDetail, type VoyageSummary } from "@/api/portal";

interface Ctx {
  voyages: VoyageSummary[];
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

export function PortalTripProvider({ children }: { passengerId?: number; children: React.ReactNode }) {
  const [voyages, setVoyages] = React.useState<VoyageSummary[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string>();
  const [chosen, setChosen] = React.useState<number | undefined>(() => {
    try { const v = sessionStorage.getItem(KEY); return v ? Number(v) : undefined; } catch { return undefined; }
  });
  const [detail, setDetail] = React.useState<VoyageDetail>();
  const [detailLoading, setDetailLoading] = React.useState(false);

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

  const current = voyages.find((v) => v.tripId === chosen) ?? voyages[0];
  const currentTripId = current?.tripId;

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

  const value: Ctx = { voyages, current, choose, detail, loading, detailLoading, error, reload };
  return <PortalTripContext.Provider value={value}>{children}</PortalTripContext.Provider>;
}

function useCtx() {
  const c = React.useContext(PortalTripContext);
  if (!c) throw new Error("portal trip hook used outside PortalTripProvider");
  return c;
}

/** The voyage list + current choice, for the shell's voyage picker. */
export function usePortalVoyages() {
  const { voyages, current, choose, loading } = useCtx();
  return { voyages, current, choose, loading };
}

/** The chosen voyage's full detail + its load state, for the portal pages. */
export function usePortalVoyage() {
  const { current, detail, detailLoading, loading, error, reload } = useCtx();
  return { summary: current, detail, loading: loading || detailLoading, error, reload };
}
