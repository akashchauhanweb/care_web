// Loads the whole dataset from GET /snapshot into the in-memory store the staff screens read (src/mock/data.ts),
// mapping the API's raw UPPER_SNAKE columns to the camelCase domain types. A few fields the UI uses are not real
// columns (see "UI assumption" in src/mock/types.ts): booking/group record status default to the live value (there is
// no cancel in Part 1), and trip status is derived (a trip with an itinerary and at least one priced cabin counts as on
// sale). Payment type, entertainment check-in time and applied fee ARE real columns since D-029.
import * as T from "@/mock/types";
import * as db from "@/mock/data";
import { mutate } from "@/mock/store";
import { api } from "./client";

type Raw = Record<string, unknown>;

const camel = (s: string) => s.toLowerCase().replace(/_([a-z0-9])/g, (_m, c: string) => c.toUpperCase());
function cc<R>(row: Raw): R {
  const o: Raw = {};
  for (const k in row) o[camel(k)] = row[k];
  return o as R;
}
const bool = (v: unknown) => v === "T" || v === true || v === 1;

interface SnapshotDTO {
  ships: Raw[]; ports: Raw[]; stateroomTypes: Raw[]; entertainment: Raw[]; packages: Raw[];
  staterooms: Raw[]; entertainmentUnits: Raw[]; restaurants: Raw[]; trips: Raw[]; tripSegments: Raw[];
  tripStaterooms: Raw[]; passengers: Raw[]; userAccounts: Raw[]; staffAccounts: Raw[]; passengerAccounts: Raw[];
  guestGroups: Raw[]; groupMembers: Raw[]; stateroomBookings: Raw[]; cabinOccupancy: Raw[];
  passengerPackages: Raw[]; entReservations: Raw[]; entReservationGuests: Raw[]; payments: Raw[];
}

interface Mapped {
  ships: T.Ship[]; ports: T.Port[]; stateroomTypes: T.StateroomType[]; entertainment: T.Entertainment[];
  packages: T.Package[]; staterooms: T.Stateroom[]; entertainmentUnits: T.EntertainmentUnit[];
  restaurants: T.Restaurant[]; trips: T.Trip[]; tripSegments: T.TripSegment[]; tripStaterooms: T.TripStateroom[];
  passengers: T.Passenger[]; userAccounts: T.UserAccount[]; staffAccounts: T.StaffAccount[];
  passengerAccounts: T.PassengerAccount[]; guestGroups: T.GuestGroup[]; groupMembers: T.GroupMember[];
  stateroomBookings: T.StateroomBooking[]; cabinOccupancy: T.CabinOccupancy[]; passengerPackages: T.PassengerPackage[];
  entReservations: T.EntReservation[]; entReservationGuests: T.EntReservationGuest[]; payments: T.Payment[];
}

function mapSnapshot(d: SnapshotDTO): Mapped {
  const tripsWithSegments = new Set(d.tripSegments.map((s) => Number(s.TRIP_ID)));
  const tripsWithPricing = new Set(d.tripStaterooms.map((s) => Number(s.TRIP_ID)));
  const tripStatus = (tripId: number): T.TripStatus =>
    tripsWithSegments.has(tripId) && tripsWithPricing.has(tripId) ? "ON_SALE" : "DRAFT";

  return {
    ships: d.ships.map((r) => ({ ...cc<T.Ship>(r), isLocked: bool(r.IS_LOCKED) })),
    ports: d.ports.map(cc<T.Port>),
    stateroomTypes: d.stateroomTypes.map(cc<T.StateroomType>),
    entertainment: d.entertainment.map(cc<T.Entertainment>),
    packages: d.packages.map(cc<T.Package>),
    staterooms: d.staterooms.map(cc<T.Stateroom>),
    entertainmentUnits: d.entertainmentUnits.map(cc<T.EntertainmentUnit>),
    restaurants: d.restaurants.map(cc<T.Restaurant>),
    trips: d.trips.map((r) => ({ ...cc<T.Trip>(r), status: tripStatus(Number(r.TRIP_ID)) })),
    tripSegments: d.tripSegments.map(cc<T.TripSegment>),
    tripStaterooms: d.tripStaterooms.map(cc<T.TripStateroom>),
    passengers: d.passengers.map(cc<T.Passenger>),
    userAccounts: d.userAccounts.map((r) => ({
      ...cc<T.UserAccount>(r), isActive: bool(r.IS_ACTIVE), mustChangePassword: bool(r.MUST_CHANGE_PASSWORD),
    })),
    staffAccounts: d.staffAccounts.map(cc<T.StaffAccount>),
    passengerAccounts: d.passengerAccounts.map(cc<T.PassengerAccount>),
    guestGroups: d.guestGroups.map((r) => ({ ...cc<T.GuestGroup>(r), status: "ACTIVE" as T.RecordStatus })),
    groupMembers: d.groupMembers.map((r) => ({ ...cc<T.GroupMember>(r), isLead: bool(r.IS_LEAD) })),
    stateroomBookings: d.stateroomBookings.map((r) => ({ ...cc<T.StateroomBooking>(r), status: "ACTIVE" as T.RecordStatus })),
    cabinOccupancy: d.cabinOccupancy.map(cc<T.CabinOccupancy>),
    passengerPackages: d.passengerPackages.map(cc<T.PassengerPackage>),
    entReservations: d.entReservations.map(cc<T.EntReservation>),
    // CHECKED_IN_AT / FEE_APPLIED_USD now real columns (D-029); cc maps them to checkedInAt / feeAppliedUsd.
    entReservationGuests: d.entReservationGuests.map(cc<T.EntReservationGuest>),
    // PAYMENT_TYPE now a real column (D-029); cc maps it to paymentType ('PAYMENT' | 'REFUND').
    payments: d.payments.map(cc<T.Payment>),
  };
}

function replaceAll<R>(arr: R[], rows: R[]) { arr.splice(0, arr.length, ...rows); }

/** Fetch the snapshot and replace every store array with it, in one mutation so the UI re-renders once. */
export async function loadSnapshot(): Promise<void> {
  const res = await api.get<{ data: SnapshotDTO }>("/snapshot");
  const m = mapSnapshot(res.data);
  mutate(() => {
    replaceAll(db.ships, m.ships);
    replaceAll(db.ports, m.ports);
    replaceAll(db.stateroomTypes, m.stateroomTypes);
    replaceAll(db.entertainment, m.entertainment);
    replaceAll(db.packages, m.packages);
    replaceAll(db.staterooms, m.staterooms);
    replaceAll(db.entertainmentUnits, m.entertainmentUnits);
    replaceAll(db.restaurants, m.restaurants);
    replaceAll(db.trips, m.trips);
    replaceAll(db.tripSegments, m.tripSegments);
    replaceAll(db.tripStaterooms, m.tripStaterooms);
    replaceAll(db.passengers, m.passengers);
    replaceAll(db.userAccounts, m.userAccounts);
    replaceAll(db.staffAccounts, m.staffAccounts);
    replaceAll(db.passengerAccounts, m.passengerAccounts);
    replaceAll(db.guestGroups, m.guestGroups);
    replaceAll(db.groupMembers, m.groupMembers);
    replaceAll(db.stateroomBookings, m.stateroomBookings);
    replaceAll(db.cabinOccupancy, m.cabinOccupancy);
    replaceAll(db.passengerPackages, m.passengerPackages);
    replaceAll(db.entReservations, m.entReservations);
    replaceAll(db.entReservationGuests, m.entReservationGuests);
    replaceAll(db.payments, m.payments);
  });
}
