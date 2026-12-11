import { describe, expect, it } from 'vitest';
import { describeMtpObservation, normalizeMtpObservation, type MtpObservationPayload } from '../src/lib/mtpObservation';

const connected = { connected: true, targetId: 'a'.repeat(64), storages: [], capabilities: ['list'] };

describe('MTP observation integrity', () => {
  it('keeps a valid connected response', () => {
    expect(normalizeMtpObservation(connected)).toBe(connected);
  });
  it('normalizes a completed disconnected response to no active target', () => {
    expect(normalizeMtpObservation({ ...connected, connected: false })).toBeNull();
  });
  it.each([null, {}, { ...connected, connected: 'true' }, { ...connected, targetId: '' },
    { ...connected, targetId: 'A'.repeat(64) }, { ...connected, storages: null },
    { ...connected, capabilities: null }, { ...connected, capabilities: [false] }])('rejects malformed or unverified responses: %j', (value) => {
    expect(() => normalizeMtpObservation(value as MtpObservationPayload | null)).toThrow();
  });
  it.each(['idle', 'scanning', 'unavailable', 'failed', 'disconnected'] as const)('does not advertise a connection in %s state', (state) => {
    expect(describeMtpObservation(state)).not.toBe('MTP connected');
  });
  it('distinguishes failed discovery from a completed disconnected observation', () => {
    expect(describeMtpObservation('failed')).toBe('MTP state unverified');
    expect(describeMtpObservation('disconnected')).toContain('last completed observation');
    expect(describeMtpObservation('connected')).toBe('MTP connected');
  });
});
