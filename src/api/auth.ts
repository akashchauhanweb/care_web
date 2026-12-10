// Auth calls and the Session they produce. The backend returns the account type, permission level, display
// name and (for guests) their passenger id; we fold account type + permission level into the UI's single Role.
import type { Gender, Role } from "@/mock/types";
import { api, setToken } from "./client";

export interface Session {
  accountId: number;
  username: string;
  role: Role;
  displayName: string;
  passengerId?: number;
  mustChangePassword: boolean;
}

interface AuthResponse {
  access_token?: string;
  account_id?: number;
  account_type: "STAFF" | "PASSENGER";
  permission_level: Role | null;
  display_name: string;
  passenger_id: number | null;
  must_change_password: boolean;
  username?: string;
}

function toSession(r: AuthResponse, fallbackUsername: string): Session {
  return {
    accountId: r.account_id ?? 0,
    username: r.username ?? fallbackUsername,
    role: r.account_type === "PASSENGER" ? "PASSENGER" : (r.permission_level ?? "BOOKINGS_ONLY"),
    displayName: r.display_name,
    passengerId: r.passenger_id ?? undefined,
    mustChangePassword: r.must_change_password,
  };
}

/** Sign in; on success the bearer token is stored and the Session is returned. */
export async function login(username: string, password: string): Promise<Session> {
  const r = await api.post<AuthResponse & { access_token: string }>("/auth/login", { username, password });
  setToken(r.access_token);
  return toSession(r, username);
}

/** The master-record fields a guest supplies to self-register, plus the password they choose. */
export interface RegisterPayload {
  first_name: string;
  last_name: string;
  date_of_birth: string;
  gender: Gender;
  nationality: string;
  email: string;
  phone: string;
  street_address: string;
  city: string;
  state?: string;
  country: string;
  postal_code?: string;
  password: string;
}

/** Self sign-up; on success the bearer token is stored and the new guest's Session returned. */
export async function register(payload: RegisterPayload): Promise<Session> {
  const r = await api.post<AuthResponse & { access_token: string }>("/auth/register", payload);
  setToken(r.access_token);
  return toSession(r, payload.email);
}

/** Restore the Session for a stored token (returns null if the token is missing or rejected). */
export async function getMe(): Promise<Session | null> {
  try {
    const r = await api.get<AuthResponse>("/auth/me");
    return toSession(r, r.username ?? "");
  } catch {
    setToken(null);
    return null;
  }
}

export async function changePassword(
  currentPassword: string,
  newPassword: string,
  security?: { question: string; answer: string },
): Promise<void> {
  await api.post("/auth/change-password", {
    current_password: currentPassword,
    new_password: newPassword,
    ...(security ? { security_question: security.question, security_answer: security.answer } : {}),
  });
}

/** Step 1 of self-service recovery: fetch the account's security question (D-039). */
export async function recoveryQuestion(username: string): Promise<string> {
  const r = await api.post<{ question: string }>("/auth/recovery/question", { username });
  return r.question;
}

/** Step 2: answer the question and set a new password. */
export async function recoveryReset(username: string, answer: string, newPassword: string): Promise<void> {
  await api.post("/auth/recovery/reset", { username, answer, new_password: newPassword });
}

export function logout() {
  setToken(null);
}
