// Page views are only counted on the real site. To try the counter in dev, set
// NEXT_PUBLIC_COUNT_VISITS=1 (it writes to .data/visits.db).
export const COUNTING = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_COUNT_VISITS === "1";
