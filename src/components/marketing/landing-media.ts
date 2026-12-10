// Media for the landing page. Files live in public/media and ship next to index.html (not inlined), so the page
// stays light. Photos are generated landscape with the subject on the left; the right edge, where the generator’s watermark
// sat, was cut off when the files were prepared (stateroom photos 16:9, venue photos portrait). Leave a path undefined until its photo exists.
export const HERO_VIDEO = "media/hero.mp4";
export const HERO_POSTER = "media/hero-poster.jpg";

/** Stateroom photos by stateroom type id. */
export const STATEROOM_PHOTOS: Record<number, string | undefined> = {
  1: "media/photos/stateroom-haven-suite.jpg",
  2: "media/photos/stateroom-club-balcony.jpg",
  3: "media/photos/stateroom-family-large-balcony.jpg",
  4: "media/photos/stateroom-family-balcony.jpg",
  5: "media/photos/stateroom-oceanview.jpg",
  6: "media/photos/stateroom-inside.jpg",
  7: "media/photos/stateroom-studio.jpg",
};
/** The seven stateroom type names, mapped to the photo above. The catalog API returns real
 * stateroom-type ids (not these 1-7 photo slots), so match a type to its photo by name. */
const PHOTO_SLOT_BY_TYPE_NAME: Record<string, number> = {
  "The Haven Suite": 1, "Club Balcony Suite": 2, "Family Large Balcony": 3,
  "Family Balcony": 4, "Oceanview window": 5, "Inside stateroom": 6, "Studio stateroom": 7,
};
export const photoForType = (typeName: string): string | undefined =>
  STATEROOM_PHOTOS[PHOTO_SLOT_BY_TYPE_NAME[typeName] ?? -1];

/** Venue photos by key. These are cut portrait, already framed on the subject, so the flick cards centre them. */
export const VENUE_PHOTOS: Record<string, string | undefined> = {
  dining: "media/photos/venue-dining-room.jpg",
  pool: "media/photos/venue-pool-deck.jpg",
  theatre: "media/photos/venue-theatre.jpg",
  spa: "media/photos/venue-spa.jpg",
  bar: "media/photos/venue-bar.jpg",
  kids: "media/photos/venue-kids-club.jpg",
};
