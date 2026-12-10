// Audit log API (ADMIN-only). Reads AK_AUDIT_LOG, the append-only trail written by two
// layers: SOURCE 'APP' rows from the request handlers (logins, wallet operations) and
// SOURCE 'TRIGGER' rows from AFTER triggers on payments and accounts. The UI only ever
// reads. See care_backend/services/admin_service.list_audit (GET /admin/audit).
import { api } from "@/api/client";

export interface AuditRow {
  audit_id: number;
  occurred_at: string;
  source: "APP" | "TRIGGER";
  action: string;
  actor_account_id: number | null;
  actor_username: string | null;
  target_type: string | null;
  target_id: number | null;
  details: string | null;
}

export interface AuditFacets {
  sources: string[];
  actions: string[];
  target_types: string[];
}

export interface AuditPage {
  success: boolean;
  total: number;
  limit: number;
  offset: number;
  facets: AuditFacets;
  data: AuditRow[];
}

export interface AuditQuery {
  source?: string;
  action?: string;
  actor?: string;
  target_type?: string;
  date_from?: string;
  date_to?: string;
  limit?: number;
  offset?: number;
}

export function listAudit(q: AuditQuery = {}): Promise<AuditPage> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) {
    if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
  }
  const qs = params.toString();
  return api.get<AuditPage>(`/admin/audit${qs ? `?${qs}` : ""}`);
}
