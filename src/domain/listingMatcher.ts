import type { LeadRequirements } from '../schemas';

export interface ListingRow {
  id: string;
  title: string;
  type: string;
  submarket: string;
  city: string;
  size_sqft: number;
  price_per_sqft: number;
  available_from: string;
  status: string;
}
export interface MatchedListing {
  id: string;
  title: string;
  submarket: string;
  sizeSqft: number;
  pricePerSqft: number;
  availableFrom: string;
  matchScore: number;
}
const STRICT = { sizeTol: 0.2, budgetTol: 0.1, availSlackDays: 0 };
const RELAXED = { sizeTol: 0.4, budgetTol: 0.25, availSlackDays: 90 };
const DAY = 86_400_000;
const r2 = (n: number) => Math.round(n * 100) / 100;

function deadline(timeline: string | null): number | null {
  if (!timeline) return null;
  const [y, m] = timeline.split('-').map(Number);
  return Date.UTC(y!, m!, 0); // last day of the month
}

function run(listings: ListingRow[], req: LeadRequirements, p: typeof STRICT): MatchedListing[] {
  const low = req.sizeMin ?? req.sizeMax;
  const high = req.sizeMax ?? req.sizeMin;
  const dl = deadline(req.timeline);
  const out: MatchedListing[] = [];
  for (const l of listings) {
    if (l.status !== 'available') continue;
    if (req.propertyType && l.type !== req.propertyType) continue;
    if (req.submarkets.length && !req.submarkets.some((s) => s.toLowerCase() === l.submarket.toLowerCase())) continue;
    let sizeScore = 1;
    if (low && high) {
      if (l.size_sqft < low * (1 - p.sizeTol) || l.size_sqft > high * (1 + p.sizeTol)) continue;
      if (l.size_sqft < low) sizeScore = 1 - ((low - l.size_sqft) / (low * p.sizeTol)) * 0.5;
      else if (l.size_sqft > high) sizeScore = 1 - ((l.size_sqft - high) / (high * p.sizeTol)) * 0.5;
    }
    let priceScore = 0.7;
    if (req.budgetPerSqft) {
      if (l.price_per_sqft > req.budgetPerSqft * (1 + p.budgetTol)) continue;
      priceScore =
        l.price_per_sqft <= req.budgetPerSqft ? 1 : Math.max(0, 1 - (l.price_per_sqft / req.budgetPerSqft - 1) * 5);
    }
    let availScore = 1;
    if (dl !== null) {
      const af = Date.parse(l.available_from);
      if (af > dl + p.availSlackDays * DAY) continue;
      availScore = af <= dl ? 1 : 0.5;
    }
    const matchScore = r2(0.4 * Math.max(0, sizeScore) + 0.3 * priceScore + 0.2 * availScore + 0.1);
    out.push({
      id: l.id,
      title: l.title,
      submarket: l.submarket,
      sizeSqft: l.size_sqft,
      pricePerSqft: l.price_per_sqft,
      availableFrom: l.available_from,
      matchScore,
    });
  }
  return out.sort((a, b) => b.matchScore - a.matchScore || a.id.localeCompare(b.id));
}

export function searchListings(
  listings: ListingRow[],
  req: LeadRequirements,
  limit = 5,
): { listings: MatchedListing[]; relaxed: boolean } {
  const strict = run(listings, req, STRICT);
  if (strict.length) return { listings: strict.slice(0, limit), relaxed: false };
  const relaxed = run(listings, req, RELAXED);
  return { listings: relaxed.slice(0, limit), relaxed: relaxed.length > 0 };
}
