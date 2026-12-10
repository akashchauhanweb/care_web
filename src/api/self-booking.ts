// Guest self-service booking (write side). A signed-in passenger books a cabin for
// themselves and their party via POST /me/bookings — a single call that creates the
// group, books the cabin under the same lock the staff desk uses, seats everyone, and
// takes payment. Companions are resolved by a typed email (lookup below), never a
// search of the passenger base.
import type { Gender } from "@/mock/types";
import { api } from "./client";

export interface LookupResult {
  found: boolean;
  passenger?: { first_name: string; last_name: string; date_of_birth: string };
}

export interface CompanionPayload {
  email: string;
  first_name?: string;
  last_name?: string;
  date_of_birth?: string;
  gender?: Gender;
  phone?: string;
}

export interface BookingPayload {
  trip_id: number;
  stateroom_id: number;
  companions: CompanionPayload[];
  payment_method: "CARD" | "WALLET";
}

export interface BookingResult {
  group_id: number;
  group_name: string;
  trip_id: number;
  stateroom_id: number;
  guests: number;
  amount_paid_usd: number;
  payment_id: number;
  payment_method: string;
}

/** Resolve one typed email to a known guest (name + birth date only), or found=false. */
export async function lookupPassenger(email: string): Promise<LookupResult> {
  return api.get<LookupResult>(`/me/booking/passenger-lookup?email=${encodeURIComponent(email)}`);
}

/** Book the cabin for the signed-in guest and their party, and pay in full. */
export async function createBooking(payload: BookingPayload): Promise<BookingResult> {
  return api.post<BookingResult>("/me/bookings", payload);
}
