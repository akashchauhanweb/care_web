// Runs a write against the API and keeps the local store in step: on success it reloads the snapshot (so every
// screen re-renders with the server's truth) and shows a success toast; on failure it surfaces the server's own
// message (the rule it rejected). The server is authoritative — the client-side rule checks are only for fast
// feedback before the call. Returns true on success so callers can close a drawer or reset a form.
import * as React from "react";
import { toast } from "@/components/ui/toaster";
import { ApiError } from "@/api/client";
import { useData } from "./data";

export function useWrite() {
  const { reload } = useData();
  return React.useCallback(async (action: () => Promise<unknown>, successMsg?: string): Promise<boolean> => {
    try {
      await action();
      await reload();
      if (successMsg) toast.success(successMsg);
      return true;
    } catch (e) {
      toast.error(e instanceof ApiError ? e.detail : "Something went wrong. Try again.");
      return false;
    }
  }, [reload]);
}
