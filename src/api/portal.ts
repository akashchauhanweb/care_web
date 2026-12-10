// The passenger portal's own data layer. Unlike the staff app (one GET /snapshot into the global store),
// the portal reads ONLY its own self-scoped /me/* endpoints so it can never see another guest's data
// (D-027). These calls and view types back PortalTripProvider and the portal pages; nothing here touches
// src/mock/data.ts.
import type { Gender, Location, PackageCategory, PricingUnit, RestaurantCategory } from "@/mock/types";
import { api } from "./client";

type Raw = Record<string, unknown>;

const camelKey = (s: string) => s.toLowerCase().replace(/_([a-z0-9])/g, (_m, c: string) => c.toUpperCase());
/** Recursively camelCase every key of an API payload (the /me detail is nested: cabinmates, guests, account). */
function deepCamel<T>(v: unknown): T {
  if (Array.isArray(v)) return v.map((x) => deepCamel(x)) as T;
  if (v && typeof v === "object") {
    const o: Raw = {};
    for (const [k, val] of Object.entries(v as Raw)) o[camelKey(k)] = deepCamel(val);
    return o as T;
  }
  return v as T;
}

// --------------------------------------------------------------------------- //
// Profile
// --------------------------------------------------------------------------- //
export interface MyProfile {
  passengerId: number; firstName: string; lastName: string; dateOfBirth: string; gender: Gender;
  nationality: string; email: string; phone: string; streetAddress: string; city: string;
  state: string | null; country: string; postalCode: string | null; username: string | null;
}
export interface ProfileUpdate {
  phone: string; street_address: string; city: string;
  state: string | null; country: string; postal_code: string | null;
}

export async function getMyProfile(): Promise<MyProfile> {
  const r = await api.get<{ data: Raw }>("/me/profile");
  return deepCamel<MyProfile>(r.data);
}
export async function updateMyProfile(body: ProfileUpdate): Promise<void> {
  await api.put("/me/profile", body);
}

// --------------------------------------------------------------------------- //
// Trips
// --------------------------------------------------------------------------- //
export interface VoyageSummary {
  tripId: number; tripName: string; shipName: string;
  groupId: number; groupName: string; isLead: boolean;
  startDt: string | null; endDt: string | null; nights: number | null;
}

export async function getMyTrips(): Promise<VoyageSummary[]> {
  const r = await api.get<{ data: Raw[] }>("/me/trips");
  return r.data.map((row) => ({
    tripId: Number(row.TRIP_ID),
    tripName: String(row.TRIP_NAME),
    shipName: String(row.SHIP_NAME),
    groupId: Number(row.GROUP_ID),
    groupName: String(row.GROUP_NAME),
    isLead: row.IS_LEAD === "T",
    startDt: (row.start_dt as string | null) ?? null,
    endDt: (row.end_dt as string | null) ?? null,
    nights: row.nights == null ? null : Number(row.nights),
  }));
}

export interface Itin {
  segmentSequence: number; portId: number; portName: string; city: string; country: string;
  arrivalDatetime: string | null; departureDatetime: string | null;
}
export interface Cabinmate { passengerId: number; firstName: string; lastName: string; age: number }
export interface MyCabin {
  stateroomId: number; shipId: number; cabinNumber: string; location: Location; deckNumber: number;
  stateroomTypeId: number; typeName: string; numBeds: number; sizeSqft: number;
  numBalconies: number; numBathrooms: number; cabinmates: Cabinmate[];
}
export interface DeckCabinRow {
  stateroomId: number; shipId: number; stateroomTypeId: number; location: Location;
  deckNumber: number; cabinNumber: string; typeName: string;
}
export interface GroupCabinRow { stateroomId: number; cabinNumber: string; deckNumber: number; occupants: string[] }
export interface MyPackage {
  packageName: string; packageCategory: PackageCategory; pricingUnit: PricingUnit;
  priceUsd: number; minAge: number | null; purchaseDate: string;
}
export interface MyRestaurant {
  restaurantId: number; restaurantName: string; category: RestaurantCategory; cuisine: string | null;
  servesDesc: string; floorNumber: number; openTime: string; closeTime: string;
}
export interface MyResGuest {
  passengerId: number; firstName: string; lastName: string; checkedInAt: string | null; isMe: boolean;
}
export interface MyReservation {
  reservationId: number; entertainmentId: number; entertainmentName: string; feeUsd: number;
  minAge: number | null; reservationDatetime: string | null; guests: MyResGuest[]; decks: number[];
}

// The group account (§8), as computed by the backend (compute_group_statement), camelCased.
export interface AccountCabin {
  stateroomId: number; cabinNumber: string; pricePerNightUsd: number; nights: number; base: number;
  guests5plus: number; extraPerPaxNight: number; surcharge: number; subtotal: number;
}
export interface AccountPackage {
  passengerId: number; passenger: string; packageName: string; pricingUnit: PricingUnit;
  priceUsd: number; charge: number;
}
export interface AccountEnt {
  reservationId: number; entertainmentName: string; feeUsd: number;
  guestCount: number; checkedInCount: number; charge: number;
}
export interface AccountPayment {
  paymentId: number; paymentDate: string; amountUsd: number; paymentMethod: string; paymentType: string;
}
export interface Account {
  groupId: number; groupName: string; tripId: number; tripName: string; nights: number;
  charges: {
    cabins: AccountCabin[]; packages: AccountPackage[]; entertainment: AccountEnt[];
    cabinsTotal: number; packagesTotal: number; entertainmentTotal: number; total: number;
  };
  payments: AccountPayment[];
  paymentsTotal: number; refundsTotal: number; netCollected: number; balanceDue: number;
}

export interface VoyageDetail {
  trip: { tripId: number; tripName: string; shipId: number; shipName: string };
  nights: number;
  group: { groupId: number; groupName: string; isLead: boolean; guestCount: number; leadName: string | null };
  itinerary: Itin[];
  cabin: MyCabin | null;
  deckCabins: DeckCabinRow[];
  groupCabins: GroupCabinRow[];
  packages: MyPackage[];
  restaurants: MyRestaurant[];
  reservations: MyReservation[];
  account: Account | null;
}

export async function getMyTrip(tripId: number): Promise<VoyageDetail> {
  const r = await api.get<{ data: Raw }>(`/me/trips/${tripId}`);
  return deepCamel<VoyageDetail>(r.data);
}
