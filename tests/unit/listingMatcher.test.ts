import { describe, expect, it } from 'vitest';
import { searchListings, type ListingRow } from '../../src/domain/listingMatcher';
import type { LeadRequirements } from '../../src/schemas';

const L = (id: string, o: Partial<ListingRow> = {}): ListingRow => ({
  id,
  title: id,
  type: 'office',
  submarket: 'Downtown',
  city: 'X',
  size_sqft: 10000,
  price_per_sqft: 40,
  available_from: '2027-01-01',
  status: 'available',
  ...o,
});
const req = (o: Partial<LeadRequirements> = {}): LeadRequirements => ({
  propertyType: 'office',
  sizeMin: 10000,
  sizeMax: 12000,
  submarkets: ['Downtown'],
  budgetPerSqft: 45,
  timeline: '2027-03',
  contactName: null,
  companyName: null,
  phone: null,
  language: 'en',
  missingFields: [],
  ...o,
});
const ids = (r: ReturnType<typeof searchListings>) => r.listings.map((l) => l.id);

describe('searchListings', () => {
  it('filters by type, submarket and status', () => {
    const r = searchListings(
      [
        L('ok'),
        L('retail', { type: 'retail' }),
        L('west', { submarket: 'Westside' }),
        L('leased', { status: 'leased' }),
      ],
      req(),
    );
    expect(ids(r)).toEqual(['ok']);
    expect(r.relaxed).toBe(false);
  });
  it('size window is ±20%: 8000 and 14400 are in, 7999 and 14401 are out', () => {
    const r = searchListings(
      [
        L('a', { size_sqft: 8000 }),
        L('b', { size_sqft: 14400 }),
        L('c', { size_sqft: 7999 }),
        L('d', { size_sqft: 14401 }),
      ],
      req(),
    );
    expect(ids(r).sort()).toEqual(['a', 'b']);
  });
  it('budget tolerance is +10%', () => {
    const r = searchListings([L('in', { price_per_sqft: 49.5 }), L('out', { price_per_sqft: 49.6 })], req());
    expect(ids(r)).toEqual(['in']);
  });
  it('listing must be available by the requested month', () => {
    const r = searchListings(
      [L('early', { available_from: '2027-03-31' }), L('late', { available_from: '2027-04-01' })],
      req(),
    );
    expect(ids(r)).toEqual(['early']);
  });
  it('ranks the better fit first and returns at most 5', () => {
    const many = Array.from({ length: 8 }, (_, i) => L(`x${i}`, { size_sqft: 10000 + i * 100 }));
    const r = searchListings([...many, L('best', { size_sqft: 11000, price_per_sqft: 30 })], req());
    expect(r.listings).toHaveLength(5);
    expect(r.listings[0]!.id).toBe('best');
  });
  it('relaxes criteria with relaxed=true when nothing matches strictly', () => {
    const r = searchListings([L('big', { size_sqft: 16000, price_per_sqft: 52 })], req());
    expect(ids(r)).toEqual(['big']);
    expect(r.relaxed).toBe(true);
  });
  it('returns an empty result (not relaxed) when nothing fits even when relaxed — type/submarket are never relaxed', () => {
    const r = searchListings([L('retail', { type: 'retail' })], req());
    expect(r).toEqual({ listings: [], relaxed: false });
  });
});
