import { describe, expect, it } from 'vitest';
import { classify, findCompanyCandidates, findContactCandidates, type ContactRow } from '../../src/domain/dedupe';
import { corporateDomain, jaroWinkler } from '../../src/domain/text';

const c = (id: string, first: string, last: string, email: string, company_id: string | null = null): ContactRow => ({
  id,
  first_name: first,
  last_name: last,
  email,
  phone: null,
  company_id,
});
const contacts = [
  c('c1', 'John', 'Smith', 'john.smith@acme.com', 'co1'),
  c('c2', 'Alexander', 'Petrenko', 'alex.petrenko@dniprologistics.com', 'co3'),
  c('c3', 'Michael', 'Brown', 'michael.brown@brownlaw.com', 'co6'),
  c('c4', 'Olga', 'Shevchenko', 'olga.s@gmail.com'),
];
const names = new Map([
  ['co1', 'Acme Corp'],
  ['co3', 'Dnipro Logistics'],
  ['co6', 'Brown & Partners Law'],
]);

describe('findContactCandidates', () => {
  it('exact email → 1.0 (case-insensitive) → existing', () => {
    const r = findContactCandidates(contacts, { email: 'JOHN.SMITH@acme.com', name: null });
    expect(r[0]).toMatchObject({ id: 'c1', similarity: 1 });
    expect(classify(r[0])).toBe('existing');
  });
  it('same corporate domain + near-identical name → 0.9 → existing', () => {
    const r = findContactCandidates(contacts, { email: 'j.smith@acme.com', name: 'John Smith' });
    expect(r[0]).toMatchObject({ id: 'c1', similarity: 0.9 });
    expect(classify(r[0])).toBe('existing');
  });
  it('same domain + name variant (0.75–0.9) → possible duplicate', () => {
    const r = findContactCandidates(contacts, {
      email: 'oleksandr.petrenko@dniprologistics.com',
      name: 'Oleksandr Petrenko',
    });
    expect(r[0]!.similarity).toBeGreaterThanOrEqual(0.75);
    expect(r[0]!.similarity).toBeLessThan(0.9);
    expect(classify(r[0])).toBe('possible_duplicate');
  });
  it('different people with the same name are NOT duplicates', () => {
    const r = findContactCandidates(
      contacts,
      { email: 'mbrown@globex.com', name: 'Michael Brown', companyName: 'Globex' },
      names,
    );
    expect(r).toEqual([]);
    expect(classify(r[0])).toBe('new');
  });
  it('same company + same name on a different domain → possible duplicate (0.8)', () => {
    const r = findContactCandidates(
      contacts,
      { email: 'm.brown@gmail.com', name: 'Michael Brown', companyName: 'Brown & Partners Law LLC' },
      names,
    );
    expect(r[0]).toMatchObject({ id: 'c3', similarity: 0.8 });
  });
  it('public email domains never count as a company domain', () => {
    expect(corporateDomain('x@gmail.com')).toBeNull();
    expect(corporateDomain('x@acme.com')).toBe('acme.com');
    const r = findContactCandidates(contacts, { email: 'olga.shevchenko@gmail.com', name: 'Olga Shevchenko' });
    expect(r).toEqual([]); // same public domain is not evidence
  });
});

describe('findCompanyCandidates', () => {
  const companies = [
    { id: 'co1', name: 'Acme Corp', domain: 'acme.com', industry: null },
    { id: 'co2', name: 'Globex', domain: 'globex.com', industry: null },
  ];
  it('domain match → 1.0, legal suffixes are ignored in names', () => {
    expect(findCompanyCandidates(companies, { domain: 'acme.com', name: null })[0]).toMatchObject({
      id: 'co1',
      similarity: 1,
    });
    expect(findCompanyCandidates(companies, { domain: null, name: 'ACME Corporation' })[0]!.id).toBe('co1');
    expect(findCompanyCandidates(companies, { domain: null, name: 'Totally Different Ltd' })).toEqual([]);
  });
  it('a name-only match needs a near-identical name: a shared prefix is not a duplicate (found by a live run)', () => {
    const seed = [{ id: 'co_2', name: 'Northwind Traders', domain: 'northwindtraders.com', industry: null }];
    // "NordLab" vs "Northwind Traders" scores ~0.77 with Jaro-Winkler and used to be flagged as a possible duplicate
    expect(findCompanyCandidates(seed, { domain: 'nordlab.io', name: 'NordLab' })).toEqual([]);
    // a genuine typo still matches
    expect(findCompanyCandidates(seed, { domain: null, name: 'Northwind Trader' })[0]).toMatchObject({ id: 'co_2' });
  });
});
describe('jaroWinkler', () => {
  it('is 1 for equal strings and 0 for disjoint ones', () => {
    expect(jaroWinkler('abc', 'abc')).toBe(1);
    expect(jaroWinkler('abc', 'xyz')).toBe(0);
  });
});
