// Runs a write against the API and keeps the local store in step: on success it reloads the snapshot (so every
// screen re-renders with the server's truth) and shows a success toast; on failure it surfaces the server's own
// message (the rule it rejected). The server is authoritative — the client-side rule checks are only for fast
// feedback before the call. Returns true on success so callers can close a drawer or reset a form.
//
// While a write is in flight the returned `run` ignores further calls (an in-flight guard) so a double-click or
// an impatient second press can't submit the same action twice, and it carries a live `run.pending` flag so a
// caller can disable its button and show a spinner. `run` keeps its plain-callable shape — `const run = useWrite()`
// and `run(action, msg)` are unchanged — with `pending` attached as a property that reflects the current render.
import * as React from "react";
import { toast } from "@/components/ui/toaster";
import { ApiError } from "@/api/client";
import { useData } from "./data";

export interface WriteRun {
  (action: () => Promise<unknown>, successMsg?: string): Promise<boolean>;
  /** True while a write started by this hook instance is in flight. */
  pending: boolean;
}

export function useWrite(): WriteRun {
  const { reload } = useData();
  const [pending, setPending] = React.useState(false);
  const inFlight = React.useRef(false);
  const run = React.useCallback(async (action: () => Promise<unknown>, successMsg?: string): Promise<boolean> => {
    if (inFlight.current) return false; // a write is already running for this hook — ignore the extra press
    inFlight.current = true;
    setPending(true);
    try {
      await action();
      await reload();
      if (successMsg) toast.success(successMsg);
      return true;
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Something went wrong. Try again.");
      return false;
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }, [reload]) as WriteRun;
  // Re-expose the current pending value on the stable callback each render so `run.pending` reads live.
  run.pending = pending;
  return run;
}
