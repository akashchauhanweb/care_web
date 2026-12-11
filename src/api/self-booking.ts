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

/** An optional extra and which party members it is for. Guests are named by party index:
 *  0 is the lead (the booker), 1 is the first companion, and so on. */
export interface PackageSelection { package_id: number; guest_indexes: number[] }
export interface ReservationSelection { entertainment_id: number; guest_indexes: number[] }

export interface BookingPayload {
  trip_id: number;
  stateroom_id: number;
  companions: CompanionPayload[];
  packages?: PackageSelection[];
  reservations?: ReservationSelection[];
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

/** Is this phone free for a brand-new companion? PHONE is unique per passenger, so a new
 *  guest can't reuse one — lets the form flag it while typing, not only at submit. */
export async function checkPhoneAvailable(phone: string): Promise<boolean> {
  const r = await api.get<{ available: boolean }>(`/me/booking/phone-check?phone=${encodeURIComponent(phone)}`);
  return r.available;
}

/** Book the cabin for the signed-in guest and their party, and pay in full. */
export async function createBooking(payload: BookingPayload): Promise<BookingResult> {
  return api.post<BookingResult>("/me/bookings", payload);
}
