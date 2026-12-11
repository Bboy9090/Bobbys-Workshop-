// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ runtime: vi.fn(), audit: vi.fn(), exportPacket: vi.fn() }));
vi.mock('../../src/lib/desktop', () => ({
  isTauriRuntime: mocks.runtime,
  buildHardwareFlowReadinessReport: mocks.audit,
  exportHardwareQualificationPacket: mocks.exportPacket,
}));
import HardwareFlowReadiness from '../../src/components/HardwareFlowReadiness';

const report = {
  softwareReady: true, writeReady: false, physicalApprovalRequired: true,
  transportDevices: [], adbDevices: [], fastbootSerials: [],
  approvalGates: [], blockers: [], lanes: [], qualificationQueue: [], workflowPolicies: [],
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.runtime.mockReturnValue(true);
});
afterEach(cleanup);

describe('hardware readiness observation integrity', () => {
  it('clears a previously successful report when a rescan fails and recovers on retry', async () => {
    mocks.audit.mockResolvedValueOnce(report).mockRejectedValueOnce(new Error('USB observation failed')).mockResolvedValueOnce(report);
    render(<HardwareFlowReadiness />);
    await screen.findByText('DIAGNOSTICS READY');
    fireEvent.click(screen.getByRole('button', { name: 'Run readiness check' }));
    await screen.findByText('Hardware readiness audit failed: USB observation failed');
    expect(screen.queryByText('DIAGNOSTICS READY')).toBeNull();
    expect(screen.queryByText('WRITE GATES INCOMPLETE')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Run readiness check' }));
    await screen.findByText('DIAGNOSTICS READY');
    expect(screen.queryByText(/Hardware readiness audit failed/)).toBeNull();
    expect(mocks.audit).toHaveBeenCalledTimes(3);
  });
  it('does not invoke the native audit from a browser preview', async () => {
    mocks.runtime.mockReturnValue(false);
    render(<HardwareFlowReadiness />);
    expect(screen.getByRole('status').textContent).toContain('unverified in browser preview');
    const button = screen.getByRole('button', { name: 'Run readiness check' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    await waitFor(() => expect(mocks.audit).not.toHaveBeenCalled());
    expect(screen.queryByText('DIAGNOSTICS READY')).toBeNull();
  });
});
