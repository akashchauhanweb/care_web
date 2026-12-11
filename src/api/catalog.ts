// Public voyage catalog — the read side of self-service booking. These calls hit the
// unauthenticated /catalog routes, so a visitor can browse voyages and cabins before
// they sign up. Shapes mirror the landing-data snapshot so the browse pages reuse the
// same DeckMap / RouteLine the marketing page uses.
import type { Location } from "@/mock/types";
import { api } from "./client";

export interface CatalogRouteStop { name: string; at?: string }

export interface CatalogVoyage {
  tripId: number;
  tripName: string;
  shipId: number;
  shipName: string;
  startDate: string;
  endDate: string;
  nights: number;
  portCalls: number;
  fromUsd?: number;
  availableCabins: number;
  route: CatalogRouteStop[];
}

export interface CatalogSegment {
  seq: number;
  city: string;
  portName: string;
  country: string;
  arrival?: string;
  departure?: string;
}

export interface CatalogRoomType {
  id: number;
  typeName: string;
  sizeSqft: number;
  numBeds: number;
  numBathrooms: number;
  numBalconies: number;
  fromUsd?: number;
}

export interface CatalogCabin {
  stateroomId: number;
  stateroomTypeId: number;
  location: Location;
  deckNumber: number;
  cabinNumber: string;
  typeName: string;
  beds: number;
  sqft: number;
  balconies?: number;
  pricePerNightUsd?: number;
  extraPricePerPaxNight?: number;
  booked: boolean;
}

export interface CatalogPackage {
  packageId: number;
  packageName: string;
  category: string;
  pricingUnit: "PER_NIGHT" | "PER_TRIP";
  priceUsd: number;
  minAge: number | null;
}

export interface CatalogEntertainment {
  entertainmentId: number;
  entertainmentName: string;
  feeUsd: number;
  minAge: number | null;
}

export interface CatalogVoyageDetail {
  voyage: CatalogVoyage & { embarkCity: string; returnCity: string; decks: number[] };
  segments: CatalogSegment[];
  route: CatalogRouteStop[];
  roomTypes: CatalogRoomType[];
  cabins: CatalogCabin[];
  packages: CatalogPackage[];
  entertainment: CatalogEntertainment[];
}

/** Every voyage open for booking, soonest departure first. */
export async function listVoyages(): Promise<CatalogVoyage[]> {
  const r = await api.get<{ data: CatalogVoyage[] }>("/catalog/voyages");
  return r.data;
}

/** One voyage in full: itinerary, stateroom types, and the deck plan with live prices. */
export async function getVoyage(tripId: number): Promise<CatalogVoyageDetail> {
  const r = await api.get<{ data: CatalogVoyageDetail }>(`/catalog/voyages/${tripId}`);
  return r.data;
}
