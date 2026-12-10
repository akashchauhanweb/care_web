// Loads the staff dataset from the API into the store before any staff screen renders, and exposes reload()
// so a write can pull a fresh snapshot. The screens keep reading src/mock/data.ts synchronously; this just
// makes sure the store holds real data first.
import * as React from "react";
import { loadSnapshot } from "@/api/snapshot";
import { ApiError } from "@/api/client";

interface DataCtx { reload: () => Promise<void> }
const Ctx = React.createContext<DataCtx | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setError(null);
    try { await loadSnapshot(); setReady(true); }
    catch (e) { setError(e instanceof ApiError ? e.detail : "Could not load data from the server."); }
  }, []);

  React.useEffect(() => { void load(); }, [load]);

  const value = React.useMemo<DataCtx>(() => ({ reload: () => loadSnapshot() }), []);

  if (error) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-paper px-6 text-center" role="alert">
        <p className="text-base text-ink">{error}</p>
        <button type="button" onClick={() => void load()} className="rounded-sm border border-rule-strong px-4 py-2 text-base text-ink transition-colors duration-(--dur-short) hover:bg-paper-2">Try again</button>
      </div>
    );
  }
  if (!ready) {
    return <div className="flex min-h-dvh items-center justify-center bg-paper text-base text-muted" role="status">Loading data</div>;
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useData() {
  const c = React.useContext(Ctx);
  if (!c) throw new Error("useData outside DataProvider");
  return c;
}
