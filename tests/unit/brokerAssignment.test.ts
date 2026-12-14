import { describe, expect, it } from 'vitest';
import { assignBroker, type BrokerRow } from '../../src/domain/brokerAssignment';

const B = (
  id: string,
  submarkets: string[],
  specialties: string[],
  seniority: BrokerRow['seniority'],
  active: number,
): BrokerRow => ({ id, name: id, email: `${id}@x.test`, submarkets, specialties, seniority, active_leads: active });
const brokers = [
  B('a', ['Downtown'], ['office'], 'mid', 5),
  B('b', ['Downtown'], ['office'], 'senior', 8),
  B('c', ['Airport'], ['industrial'], 'junior', 1),
  B('d', ['Downtown'], ['retail'], 'junior', 0),
];
describe('assignBroker', () => {
  it('prefers region + specialty match, then lowest workload', () => {
    expect(assignBroker(brokers, { submarkets: ['Downtown'], propertyType: 'office', hot: false })!.brokerId).toBe('a');
  });
  it('hot leads go to the senior broker even with higher workload', () => {
    expect(assignBroker(brokers, { submarkets: ['Downtown'], propertyType: 'office', hot: true })!.brokerId).toBe('b');
  });
  it('region-only match beats type-only match', () => {
    expect(assignBroker(brokers, { submarkets: ['Downtown'], propertyType: 'industrial', hot: false })!.brokerId).toBe(
      'd',
    );
  });
  it('falls back to the least loaded broker when nothing matches', () => {
    const r = assignBroker(brokers, { submarkets: [], propertyType: null, hot: false })!;
    expect(r.brokerId).toBe('d');
    expect(r.reason).toContain('no regional/type match');
  });
  it('returns null when there are no brokers', () => {
    expect(assignBroker([], { submarkets: [], propertyType: null, hot: false })).toBeNull();
  });
});
