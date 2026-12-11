// The one place the UI talks to the CARE API. Every call goes through `request`, which attaches the
// bearer token, sends/parses JSON, and turns a non-2xx response into an ApiError carrying the server's
// own message (FastAPI's `detail`) so screens can show exactly what the server said.
//
// Base URL comes from VITE_API_BASE at build time, defaulting to the local backend (run_local.py on :8000).

const BASE = (import.meta.env.VITE_API_BASE ?? "http://localhost:8000").replace(/\/$/, "");

const TOKEN_KEY = "care.token";

export function getToken(): string | null {
  try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; }
}
export function setToken(token: string | null) {
  try { token ? sessionStorage.setItem(TOKEN_KEY, token) : sessionStorage.removeItem(TOKEN_KEY); } catch { /* storage unavailable */ }
}

/** A failed request. `status` is the HTTP code (0 if the network call itself failed); `detail` is the server's message. */
export class ApiError extends Error {
  constructor(public status: number, public detail: string) {
    super(detail);
    this.name = "ApiError";
  }
}

type Method = "GET" | "POST" | "PUT" | "DELETE";

async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Can't reach the CARE server. Check that the backend is running.");
  }

  if (res.status === 204) return undefined as T;

  // A 401 on a request we DID authenticate means the token expired or was revoked mid-session
  // (not a sign-in failure — those come from /auth/* with no token yet). Clear it and bounce to
  // the login screen so a long session doesn't get stuck showing errors on every call.
  if (res.status === 401 && token && !path.startsWith("/auth/")) {
    setToken(null);
    if (!location.hash.startsWith("#/login")) location.hash = "#/login";
  }

  let data: unknown = null;
  const text = await res.text();
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }

  if (!res.ok) {
    const detail = (data && typeof data === "object" && "detail" in data)
      ? String((data as { detail: unknown }).detail)
      : res.statusText || `Request failed (${res.status})`;
    throw new ApiError(res.status, detail);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body),
  put: <T>(path: string, body?: unknown) => request<T>("PUT", path, body),
  del: <T>(path: string) => request<T>("DELETE", path),
};
