export type MtpObservationState = 'idle' | 'scanning' | 'unavailable' | 'failed' | 'disconnected' | 'connected';

export type MtpObservationPayload = {
  connected: boolean;
  targetId: string;
  storages: unknown[];
  capabilities: string[];
};

// A rejected or malformed native response is not a successful disconnected scan.
export function normalizeMtpObservation<T extends MtpObservationPayload>(value: T | null): T | null {
  if (!value || typeof value !== 'object' || typeof value.connected !== 'boolean') {
    throw new Error('Native MTP status is invalid.');
  }
  if (!value.connected) return null;
  if (typeof value.targetId !== 'string' || !/^[a-f0-9]{64}$/.test(value.targetId)) {
    throw new Error('MTP target is unverified; rescan before using file actions.');
  }
  if (!Array.isArray(value.storages) || !Array.isArray(value.capabilities) ||
      !value.capabilities.every((capability) => typeof capability === 'string')) {
    throw new Error('Native MTP storage or capability status is invalid.');
  }
  return value;
}

export function describeMtpObservation(state: MtpObservationState): string {
  switch (state) {
    case 'idle': return 'MTP observation not completed';
    case 'scanning': return 'Checking MTP connection';
    case 'unavailable': return 'MTP unavailable in this edition';
    case 'failed': return 'MTP state unverified';
    case 'disconnected': return 'No MTP session in the last completed observation';
    case 'connected': return 'MTP connected';
  }
}
