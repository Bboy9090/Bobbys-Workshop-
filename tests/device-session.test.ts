import { describe, expect, it } from 'vitest';
import { isRetryTargetOnline, summarizeTransports } from '../src/state/device-session';

describe('live device and job identity', () => {
  const authorized = [{ serial: 'R9WN929QFKJ', authorized: true, state: 'device' }] as any;
  it('blocks a missing, stale or mismatched retry target', () => {
    expect(isRetryTargetOnline({ serial: 'ZA223NF3P9' }, authorized)).toBe(false);
    expect(isRetryTargetOnline({ serial: null }, authorized)).toBe(false);
    expect(isRetryTargetOnline({ serial: 'R9WN929QFKJ' }, authorized)).toBe(true);
    expect(isRetryTargetOnline({ serial: 'R9WN929QFKJ' }, [{...authorized[0], authorized:false}])).toBe(false);
  });
  it('preserves USB visible even when ADB is unavailable', () => {
    expect(summarizeTransports([{ deviceUid:'usb-a' }] as any,[],false)).toEqual({usb:'Connected', mtp:'Inactive', adb:'Unavailable'});
    expect(summarizeTransports([],[{serial:'A',authorized:false}] as any,false).adb).toBe('Unauthorized / unavailable');
  });
});
