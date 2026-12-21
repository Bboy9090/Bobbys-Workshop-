import { invoke } from '@tauri-apps/api/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { describeUsbScan, type UsbScanState } from './lib/usbScanStatus';
import { describeMtpObservation, normalizeMtpObservation, type MtpObservationState } from './lib/mtpObservation';
import { FeatureGate } from './components/Guard/FeatureGate';
import { canRefreshWithManifest, hasRegisteredCommand } from './lib/featureGates';
import RepairCommandCenter from './components/RepairCommandCenter';
import { SamsungDownloadStatus } from './components/SamsungDownloadStatus';
import OperatorTimeline from './components/OperatorTimeline';
import AuditLedger from './components/AuditLedger';
import RecoverySafetyTools from './components/RecoverySafetyTools';
import FirehoseDryRun from './components/FirehoseDryRun';
import QualificationDossier from './components/QualificationDossier';
import QualifiedFlashConsole from './components/QualifiedFlashConsole';
import { DeviceModeGuide } from './components/DeviceModeGuide';
import {
  chooseDownloadDestination,
  chooseUploadSource,
  frontendBackendHandshake,
  diagnosePhone,
  getAdbBatteryInfo,
  getAdbDeviceInfo,
  getAdbLogcatSnapshot,
  installApkOnDevice,
  prepareAdb,
  getMtpStatus,
  getNativeUsbDevices,
  getWorkflowCapabilities,
  getWorkstationReadiness,
  isTauriRuntime,
  saveAdbScreenshot,
  scanAdbDevices,
  getAdbModeCapabilities,
  openAdvancedDeviceActionsWindow,
  getFastbootModeDevices,
  fastbootRebootMode,
  verifyModeTransition,
  listMtpDirectory,
  downloadMtpPath,
  uploadMtpPath,
  listAdbUserPackages,
  runUsbCableDoctor,
  scanRecoveryCandidates,
  autodiscoverRecoveryArtifacts,
  buildRecoveryPlan,
  prepareRecoveryJob,
  scanFirmwareLibrary,
  getVerifiedFirmwareBundleArtifacts,
  revalidateRecoveryJob,
  exportRecoveryEvidence,
  exportRecoveryReadinessCertificate,
  reviewRecoveryReadinessCertificate,
  reviewRecoveryReadinessCertificatePath,
  listWorkflowJobs,
  retryWorkflowJob,
  runAdbPackageAction,
  startWorkflowJob,
  type AdbDeviceRecord,
  type FrontendBackendHandshake,
  type MtpBrowserObject,
  type MtpStatus,
  type MtpTransferResult,
  type UsbDeviceRecord,
  type DeviceCapabilityMatrix,
  type PhoneDiagnosticReport,
  type WorkflowJobRecord,
  type AdbPackageRecord,
  type CableDoctorReport,
  type RecoveryCandidate,
  type RecoveryPlan,
  type RecoveryJob,
  type RecoveryWorkflow,
  type RecoveryReadinessCertificateReview,
  type FirmwareBundleSummary,
  type ModeTransitionVerification,
  type AdbModeCapabilities,
  type WorkstationReadiness,
} from './lib/desktop';
import { StudioLaunchSplash } from './components/Studio/StudioLaunchSplash';
import { TopHardwareBar } from './components/Studio/TopHardwareBar';
import { StudioSidebar } from './components/Studio/StudioSidebar';
import { StudioOverviewPanel } from './components/Studio/StudioOverviewPanel';
import { ConsoleLogPanel } from './components/Studio/ConsoleLogPanel';
import type {
  StudioLogEntry,
  StudioLogLevel,
  StudioModuleId,
  StudioTargetOption,
} from './components/Studio/types';

function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value < 0) return 'Unknown';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let n = value;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function hex(value: number): string {
  return value.toString(16).padStart(4, '0').toUpperCase();
}

type LockedRecoveryFirmwareIdentity = {
  model: string;
  board: string;
  sku: string;
  source: string;
  trustedForWrite: boolean;
};

function sameIdentityValue(a?: string | null, b?: string | null): boolean {
  return Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());
}

export default function App() {
  const [usbDevices, setUsbDevices] = useState<UsbDeviceRecord[]>([]);
  const [mtp, setMtp] = useState<MtpStatus | null>(null);
  const [mtpObservation, setMtpObservation] = useState<MtpObservationState>('idle');
  const [mtpProbeError, setMtpProbeError] = useState<string | null>(null);
  const mtpTargetRef = useRef<string | null>(null);
  const mtpActionInFlight = useRef(false);
  const [mtpFolderState, setMtpFolderState] = useState<'idle' | 'loading' | 'ready' | 'failed' | 'unavailable'>('idle');
  const [mtpFolderError, setMtpFolderError] = useState<string | null>(null);
  const [adbDevices, setAdbDevices] = useState<AdbDeviceRecord[]>([]);
  const [fastbootModeDevices, setFastbootModeDevices] = useState<string[]>([]);
  const [modeActionBusy, setModeActionBusy] = useState<string | null>(null);
  const [modeTransitionReceipts, setModeTransitionReceipts] = useState<Record<string, ModeTransitionVerification>>({});
  const [adbModeCapabilities, setAdbModeCapabilities] = useState<Record<string, AdbModeCapabilities>>({});
  const [capabilities, setCapabilities] = useState<DeviceCapabilityMatrix | null>(null);
  const [adbSelectedSerial, setAdbSelectedSerial] = useState<string | null>(null);
  const [adbOutput, setAdbOutput] = useState<string | null>(null);
  const [storageIndex, setStorageIndex] = useState(0);
  const [mtpPath, setMtpPath] = useState<string[]>([]);
  const [mtpObjects, setMtpObjects] = useState<MtpBrowserObject[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [transferBusy, setTransferBusy] = useState(false);
  const [nativeError, setNativeError] = useState<string | null>(null);
  const [handshake, setHandshake] = useState<FrontendBackendHandshake | null>(null);
  const [lastTransfer, setLastTransfer] = useState<MtpTransferResult | null>(null);
  const [diagnostic, setDiagnostic] = useState<PhoneDiagnosticReport | null>(null);
  const [selectedDiagnosticUid, setSelectedDiagnosticUid] = useState<string | null>(null);
  const [diagnosing, setDiagnosing] = useState(false);
  const [workflowJobs, setWorkflowJobs] = useState<WorkflowJobRecord[]>([]);
  const [adbPackages, setAdbPackages] = useState<AdbPackageRecord[]>([]);
  const [packageQuery, setPackageQuery] = useState('');
  const [packageBusy, setPackageBusy] = useState<string | null>(null);
  const [cableDoctor, setCableDoctor] = useState<CableDoctorReport | null>(null);
  const [cableDoctorBusy, setCableDoctorBusy] = useState(false);
  const [recoveryCandidates, setRecoveryCandidates] = useState<RecoveryCandidate[]>([]);
  const [selectedRecoveryUid, setSelectedRecoveryUid] = useState<string | null>(null);
  const [recoveryKind, setRecoveryKind] = useState<RecoveryWorkflow>('qualcomm-edl');
  const [recoveryArtifacts, setRecoveryArtifacts] = useState<string[]>([]);
  const [recoveryPlan, setRecoveryPlan] = useState<RecoveryPlan | null>(null);
  const [recoveryJob, setRecoveryJob] = useState<RecoveryJob | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryEvidencePath, setRecoveryEvidencePath] = useState<string | null>(null);
  const [recoveryCertificatePath, setRecoveryCertificatePath] = useState<string | null>(null);
  const [recoveryCertificateReview, setRecoveryCertificateReview] = useState<RecoveryReadinessCertificateReview | null>(null);
  const [verifiedFirmwareBundles, setVerifiedFirmwareBundles] = useState<FirmwareBundleSummary[]>([]);
  const [selectedVerifiedBundle, setSelectedVerifiedBundle] = useState('');
  const [recoveryIdentityDraft, setRecoveryIdentityDraft] = useState({ model: '', board: '', sku: '' });
  const [lockedRecoveryIdentity, setLockedRecoveryIdentity] = useState<LockedRecoveryFirmwareIdentity | null>(null);
  const nativeRuntime = useMemo(() => isTauriRuntime(), []);
  const [registeredCommands, setRegisteredCommands] = useState<string[] | null>(null);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const [manifestAttempt, setManifestAttempt] = useState(0);
  const [usbScanState, setUsbScanState] = useState<UsbScanState>('idle');
  const [activeStudioModule, setActiveStudioModule] = useState<StudioModuleId>('matrix-doctor');
  const [workstation, setWorkstation] = useState<WorkstationReadiness | null>(null);
  const [selectedStudioTargetId, setSelectedStudioTargetId] = useState<string>('');
  const [studioDetailsOpen, setStudioDetailsOpen] = useState<boolean>(false);
  const [showLaunchSplash, setShowLaunchSplash] = useState<boolean>(
    () => isTauriRuntime() && typeof navigator !== 'undefined' && !/jsdom/i.test(navigator.userAgent),
  );
  const [studioLogs, setStudioLogs] = useState<StudioLogEntry[]>([]);
  const logSeq = useRef(0);
  const refreshInFlight = useRef<AbortController | null>(null);

  const appendStudioLog = useCallback((level: StudioLogLevel, message: string) => {
    logSeq.current += 1;
    const timestamp = new Date().toTimeString().slice(0, 8);
    const id = `${timestamp}-${logSeq.current}`;
    setStudioLogs((current) => [...current.slice(-149), { id, timestamp, level, message }]);
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!nativeRuntime) {
      setRegisteredCommands([]);
      return;
    }

    setRegisteredCommands(null);
    refreshInFlight.current?.abort();
    refreshInFlight.current = null;
    setRefreshing(false);
    setManifestError(null);
    setHandshake(null);
    setNativeError(null);
    invoke<string[]>('tauri_get_registered_commands')
      .then((commands) => {
        if (!Array.isArray(commands) || !commands.every((command) => typeof command === 'string')) {
          throw new Error('Native command manifest is invalid.');
        }
        if (!cancelled) setRegisteredCommands(commands);
      })
      .catch((error) => {
        if (!cancelled) {
          setRegisteredCommands(null);
          setManifestError(error instanceof Error ? error.message : String(error));
          // This independent read-only handshake remains available when discovery fails.
          // Never start device scans or infer a command manifest from its response.
          void frontendBackendHandshake()
            .then((hello) => {
              if (!cancelled) setHandshake(hello);
            })
            .catch((handshakeError) => {
              if (!cancelled) {
                setHandshake(null);
                setNativeError(handshakeError instanceof Error ? handshakeError.message : String(handshakeError));
              }
            });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [nativeRuntime, manifestAttempt]);

  const hasCommand = useCallback(
    (command: string) => hasRegisteredCommand(registeredCommands, command),
    [registeredCommands],
  );
  const usbStatus = describeUsbScan({
    nativeRuntime,
    manifest: manifestError !== null ? 'failed' : registeredCommands === null ? 'pending' : 'ready',
    commandAvailable: hasCommand('bootforgeusb_scan'),
    scanState: usbScanState,
    deviceCount: usbDevices.length,
  });

  const filteredPackages = useMemo(() => {
    const q = packageQuery.trim().toLowerCase();
    return q ? adbPackages.filter((pkg) => pkg.packageName.toLowerCase().includes(q)) : adbPackages;
  }, [adbPackages, packageQuery]);

  const selectedRecoveryCandidate = useMemo(
    () => recoveryCandidates.find((item) => item.deviceUid === selectedRecoveryUid) || null,
    [recoveryCandidates, selectedRecoveryUid],
  );

  const expectedRecoveryVendor = (selectedRecoveryCandidate?.workflow ?? recoveryKind) === 'qualcomm-edl'
    ? 'qualcomm'
    : 'mediatek';

  const laneVerifiedFirmwareBundles = useMemo(() => {
    if (!lockedRecoveryIdentity?.trustedForWrite) return [];
    return verifiedFirmwareBundles.filter(
      (bundle) =>
        bundle.planningReady &&
        bundle.vendorHint === expectedRecoveryVendor &&
        sameIdentityValue(bundle.model, lockedRecoveryIdentity.model) &&
        sameIdentityValue(bundle.board, lockedRecoveryIdentity.board) &&
        sameIdentityValue(bundle.sku, lockedRecoveryIdentity.sku),
    );
  }, [verifiedFirmwareBundles, expectedRecoveryVendor, lockedRecoveryIdentity]);

  useEffect(() => {
    setSelectedVerifiedBundle((current) => {
      if (current && laneVerifiedFirmwareBundles.some((bundle) => bundle.directory === current)) {
        return current;
      }
      return laneVerifiedFirmwareBundles[0]?.directory ?? '';
    });
  }, [laneVerifiedFirmwareBundles]);

  const captureRecoveryIdentityFromAdb = async () => {
    if (!adbSelectedSerial) {
      setNativeError('Select an authorized ADB device before capturing exact firmware identity.');
      return;
    }
    const adb = adbDevices.find((device) => device.serial === adbSelectedSerial && device.authorized);
    if (!adb) {
      setNativeError('The selected ADB device is not currently authorized.');
      return;
    }

    try {
      const info = await getAdbDeviceInfo(adbSelectedSerial);
      const props = info.properties;
      const first = (...keys: string[]) => keys.map((key) => props[key]?.trim()).find(Boolean) || '';
      const model = first('ro.product.model', 'ro.product.vendor.model', 'ro.product.system.model');
      const board = first('ro.product.board', 'ro.board.platform', 'ro.hardware');
      const sku = first('ro.boot.hardware.sku', 'ro.boot.product.hardware.sku', 'ro.product.vendor.device', 'ro.product.device');

      setRecoveryIdentityDraft({ model, board, sku });
      if (model && board && sku) {
        setLockedRecoveryIdentity({
          model,
          board,
          sku,
          source: `adb:${adbSelectedSerial}`,
          trustedForWrite: true,
        });
      } else {
        setLockedRecoveryIdentity(null);
        setNativeError('ADB identity was only partially available. You may fill the missing fields for planning, but manual identity entry will not unlock write-qualified firmware.');
      }
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    }
  };

  const lockRecoveryIdentity = () => {
    const model = recoveryIdentityDraft.model.trim();
    const board = recoveryIdentityDraft.board.trim();
    const sku = recoveryIdentityDraft.sku.trim();
    if (!model || !board || !sku) {
      setNativeError('Exact firmware identity requires model, board, and SKU before a package can be selected.');
      return;
    }
    setLockedRecoveryIdentity({
      model,
      board,
      sku,
      source: 'operator-asserted',
      trustedForWrite: false,
    });
    setNativeError(null);
  };

  const selectedDiagnosticUsb = useMemo(
    () => diagnostic?.usbConnections.find((item) => item.deviceUid === selectedDiagnosticUid) || null,
    [diagnostic, selectedDiagnosticUid],
  );

  const selectedDeviceActions = useMemo(() => {
    if (!selectedDiagnosticUsb) return [] as { id: string; label: string; ready: boolean; reason: string }[];

    const serial = selectedDiagnosticUsb.serialNumber?.trim() || null;
    const normalizedMode = `${selectedDiagnosticUsb.mode} ${selectedDiagnosticUsb.platformHint}`.toLowerCase();
    const adbMatch = !!serial && adbDevices.some((device) => device.serial === serial && device.authorized);
    const mtpMatch = mtpObservation === 'connected' && !!serial && !!mtp?.serialNumber && mtp.serialNumber === serial;
    const actions: { id: string; label: string; ready: boolean; reason: string }[] = [
      {
        id: 'usb-observation',
        label: 'USB diagnostics',
        ready: true,
        reason: 'This exact USB device is selected and observable.',
      },
    ];

    if (normalizedMode.includes('samsung-download')) {
      actions.push(
        { id: 'samsung-firmware-inspection', label: 'Samsung firmware inspection', ready: true, reason: 'Samsung Download Mode is detected on this target.' },
        { id: 'samsung-guarded-planning', label: 'Samsung guarded flash planning', ready: true, reason: 'Planning is allowed; exact model compatibility still must be independently verified.' },
      );
      return actions;
    }

    if (normalizedMode.includes('qualcomm-edl')) {
      actions.push(
        { id: 'qualcomm-edl-diagnostics', label: 'Qualcomm EDL diagnostics', ready: true, reason: 'This target is detected in Qualcomm EDL/9008 mode.' },
        { id: 'qualcomm-recovery-planning', label: 'EDL recovery planning', ready: true, reason: 'Artifact inspection and dry-run planning are available; destructive execution remains qualification-gated.' },
      );
      return actions;
    }

    if (normalizedMode.includes('mediatek-preloader') || normalizedMode.includes('mediatek-brom')) {
      actions.push(
        { id: 'mediatek-download-diagnostics', label: 'MediaTek recovery diagnostics', ready: true, reason: 'This target is detected in a MediaTek recovery USB mode.' },
        { id: 'mediatek-recovery-planning', label: 'MediaTek recovery planning', ready: true, reason: 'DA/auth inspection and dry-run planning are available; bypass execution is unsupported.' },
      );
      return actions;
    }

    if (normalizedMode.includes('fastboot')) {
      actions.push({
        id: 'fastboot-present',
        label: 'Fastboot diagnostics',
        ready: true,
        reason: 'This selected USB target is already in a Fastboot/bootloader mode.',
      });
      return actions;
    }

    actions.push(
      {
        id: 'mtp-browse',
        label: 'MTP file access',
        ready: mtpMatch,
        reason: mtpMatch
          ? 'The active MTP session serial matches this selected USB target.'
          : serial
            ? 'MTP is not proven for this selected device serial.'
            : 'This USB descriptor has no serial, so BobFWTools cannot safely bind the MTP session to it.',
      },
      {
        id: 'adb-device-info',
        label: 'ADB diagnostics',
        ready: adbMatch,
        reason: adbMatch
          ? 'An authorized ADB transport matches this selected device serial.'
          : serial
            ? 'No authorized ADB transport matches this selected device serial.'
            : 'This USB descriptor has no serial, so BobFWTools cannot safely bind an ADB transport to it.',
      },
    );

    return actions;
  }, [selectedDiagnosticUsb, adbDevices, mtp, mtpObservation]);

  const selectedNextAction = useMemo(() => {
    if (!selectedDiagnosticUsb) {
      return {
        kind: 'none' as const,
        label: 'Select a detected device',
        detail: 'Choose one USB target above so BobFWTools can route you to the correct service lane.',
      };
    }

    const normalizedMode = `${selectedDiagnosticUsb.mode} ${selectedDiagnosticUsb.platformHint}`.toLowerCase();
    if (normalizedMode.includes('qualcomm-edl') || normalizedMode.includes('mediatek-preloader') || normalizedMode.includes('mediatek-brom')) {
      return {
        kind: 'recovery' as const,
        label: 'Open matching recovery lane',
        detail: 'This target is already in a recovery USB mode. Continue with device-bound artifact inspection and dry-run planning.',
      };
    }
    if (normalizedMode.includes('samsung-download')) {
      return {
        kind: 'command-center' as const,
        label: 'Open Samsung firmware tools',
        detail: 'Download Mode is detected. Inspect only stock firmware intended for the exact independently verified model.',
      };
    }
    if (normalizedMode.includes('fastboot')) {
      return {
        kind: 'command-center' as const,
        label: 'Open Fastboot service lane',
        detail: 'The selected device is already in Fastboot/bootloader mode. Continue with verified target diagnostics.',
      };
    }

    const normalTransportReady = selectedDeviceActions.some(
      (action) => action.ready && (action.id === 'mtp-browse' || action.id === 'adb-device-info'),
    );
    if (!normalTransportReady) {
      return {
        kind: 'cable' as const,
        label: 'Test this device connection',
        detail: 'Normal Android is visible, but ADB/MTP is not proven for this exact target. Run the scoped stability test first.',
      };
    }

    return {
      kind: 'command-center' as const,
      label: 'Continue with verified service tools',
      detail: 'This selected device has a target-bound normal-service transport. Open the command center for the applicable safe actions.',
    };
  }, [selectedDiagnosticUsb, selectedDeviceActions]);

  const refreshJobs = useCallback(async (signal?: AbortSignal) => {
    if (signal?.aborted || !nativeRuntime || !hasCommand('workflow_job_list')) return;
    try {
      const jobs = await listWorkflowJobs();
      if (!signal?.aborted) setWorkflowJobs(jobs);
    } catch {
      // The job ledger should never make core transport refresh fail.
    }
  }, [nativeRuntime, hasCommand]);

  const invalidateMtpObservation = useCallback((state: MtpObservationState, error: string | null = null) => {
    mtpTargetRef.current = null;
    setMtp(null);
    setMtpObservation(state);
    setMtpProbeError(error);
    setMtpFolderState(state === 'unavailable' ? 'unavailable' : 'idle');
    setMtpFolderError(null);
    setMtpObjects([]);
    setStorageIndex(0);
    setMtpPath((current) => current.length ? [] : current);
  }, []);

  const readMtpFolder = useCallback(async (index: number, path: string[], targetId: string, signal?: AbortSignal) => {
    if (signal?.aborted) return;
    setMtpFolderState('loading');
    setMtpFolderError(null);
    setMtpObjects([]);
    setStorageIndex(index);
    setMtpPath((current) => current.length === path.length && current.every((segment, i) => segment === path[i]) ? current : path);
    try {
      const objects = await listMtpDirectory(index, path, targetId);
      if (signal?.aborted) return;
      if (!Array.isArray(objects)) throw new Error('Native MTP directory response is invalid.');
      setMtpObjects(objects);
      setMtpFolderState('ready');
    } catch (error) {
      if (signal?.aborted) return;
      setMtpObjects([]);
      setMtpFolderState('failed');
      setMtpFolderError(error instanceof Error ? error.message : String(error));
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!nativeRuntime || transferBusy || refreshInFlight.current || mtpActionInFlight.current) return;
    if (!canRefreshWithManifest(nativeRuntime, registeredCommands)) return;
    const controller = new AbortController();
    const signal = controller.signal;
    refreshInFlight.current = controller;
    setRefreshing(true);
    setUsbScanState('scanning');
    setMtpObservation(hasCommand('mtp_status') ? 'scanning' : 'unavailable');
    setMtpProbeError(null);
    setMtpFolderState(hasCommand('mtp_list_directory') ? 'loading' : 'unavailable');
    setMtpFolderError(null);
    setNativeError(null);
    let usbCompleted = false;
    let mtpCompleted = false;

    try {
      const hello = await frontendBackendHandshake();
      if (signal.aborted) return;
      setHandshake(hello);
      if (hello?.status !== 'ready') throw new Error('Native desktop handshake is not ready.');
      if (hasCommand('bootforgeusb_scan')) {
        const devices = await getNativeUsbDevices();
        if (signal.aborted) return;
        if (!Array.isArray(devices)) throw new Error('Native USB scan returned an invalid result.');
        setUsbDevices(devices);
        usbCompleted = true;
        setUsbScanState('complete');
      } else {
        setUsbDevices([]);
        setUsbScanState('idle');
      }

      try {
        const recovery = hasCommand('bootforge_recovery_scan') ? await scanRecoveryCandidates() : [];
        if (signal.aborted) return;
        setRecoveryCandidates(recovery);
        if (!selectedRecoveryUid && recovery.length) {
          setSelectedRecoveryUid(recovery[0].deviceUid);
          setRecoveryKind(recovery[0].workflow);
        } else if (selectedRecoveryUid && !recovery.some((candidate) => candidate.deviceUid === selectedRecoveryUid)) {
          setSelectedRecoveryUid(recovery[0]?.deviceUid ?? null);
          if (recovery[0]) setRecoveryKind(recovery[0].workflow);
          setRecoveryArtifacts([]);
          setRecoveryPlan(null);
          setRecoveryJob(null);
          setRecoveryEvidencePath(null);
          setRecoveryCertificatePath(null);
          setRecoveryCertificateReview(null);
        }
      } catch {
        if (signal.aborted) return;
        setRecoveryCandidates([]);
        setSelectedRecoveryUid(null);
        setRecoveryArtifacts([]);
        setRecoveryPlan(null);
        setRecoveryJob(null);
        setRecoveryEvidencePath(null);
        setRecoveryCertificatePath(null);
        setRecoveryCertificateReview(null);
      }

      const adb = hasCommand('adb_scan') ? await scanAdbDevices() : [];
      if (signal.aborted) return;
      setAdbDevices(adb);
      const capabilityPairs = hasCommand('adb_mode_capabilities')
        ? await Promise.all(
            adb
              .filter((device) => device.authorized)
              .map(async (device) => {
                try {
                  return [device.serial, await getAdbModeCapabilities(device.serial)] as const;
                } catch {
                  return null;
                }
              }),
          )
        : [];
      if (signal.aborted) return;
      setAdbModeCapabilities(
        Object.fromEntries(capabilityPairs.filter((item): item is readonly [string, AdbModeCapabilities] => item !== null)),
      );
      try {
        const devices = hasCommand('fastboot_mode_devices') ? await getFastbootModeDevices() : [];
        if (signal.aborted) return;
        setFastbootModeDevices(devices);
      } catch {
        if (signal.aborted) return;
        setFastbootModeDevices([]);
      }
      if (!adbSelectedSerial && adb.length) {
        setAdbSelectedSerial(adb[0].serial);
      } else if (adbSelectedSerial && !adb.some((device) => device.serial === adbSelectedSerial)) {
        setAdbSelectedSerial(adb[0]?.serial ?? null);
      }

      let mtpStatus: MtpStatus | null = null;
      let mtpTargetChanged = false;
      if (!hasCommand('mtp_status')) {
        invalidateMtpObservation('unavailable');
      } else {
        try {
          mtpStatus = normalizeMtpObservation(await getMtpStatus(true));
          if (signal.aborted) return;
          if (!mtpStatus) {
            invalidateMtpObservation('disconnected');
          } else {
            mtpTargetChanged = mtpTargetRef.current !== mtpStatus.targetId;
            if (mtpTargetChanged) {
              setMtpObjects([]);
              setStorageIndex(0);
              setMtpPath((current) => current.length ? [] : current);
            }
            mtpTargetRef.current = mtpStatus.targetId;
            setMtp(mtpStatus);
            setMtpObservation('connected');
          }
        } catch (error) {
          if (signal.aborted) return;
          mtpStatus = null;
          invalidateMtpObservation('failed', error instanceof Error ? error.message : String(error));
        }
      }
      mtpCompleted = true;

      const matrix = hasCommand('workflow_capabilities') ? await getWorkflowCapabilities() : null;
      if (signal.aborted) return;
      setCapabilities(matrix);
      if (hasCommand('workstation_readiness')) {
        try {
          const readiness = await getWorkstationReadiness();
          if (signal.aborted) return;
          if (readiness) setWorkstation(readiness);
        } catch {
          if (signal.aborted) return;
          // Keep last readiness snapshot if transient probe fails.
        }
      }
      try {
        const firmware = hasCommand('firmware_library_scan') ? await scanFirmwareLibrary() : null;
        if (signal.aborted) return;
        const readyBundles = firmware?.bundles.filter((bundle) => bundle.planningReady) ?? [];
        setVerifiedFirmwareBundles(readyBundles);
        setSelectedVerifiedBundle((current) =>
          current && readyBundles.some((bundle) => bundle.directory === current)
            ? current
            : readyBundles[0]?.directory ?? '',
        );
      } catch {
        if (signal.aborted) return;
        setVerifiedFirmwareBundles([]);
        setSelectedVerifiedBundle('');
      }
      if (hasCommand('workflow_job_list')) await refreshJobs(signal);
      if (signal.aborted) return;

      if (mtpStatus?.storages.length && hasCommand('mtp_list_directory')) {
        const resetFolder = mtpTargetChanged || storageIndex >= mtpStatus.storages.length;
        await readMtpFolder(resetFolder ? 0 : storageIndex, resetFolder ? [] : mtpPath, mtpStatus.targetId, signal);
      } else {
        setMtpObjects([]);
        setMtpFolderState('unavailable');
        setMtpPath((current) => current.length ? [] : current);
      }
    } catch (error) {
      if (signal.aborted) return;
      if (!usbCompleted) {
        setUsbDevices([]);
        setUsbScanState('failed');
      }
      if (!mtpCompleted) {
        invalidateMtpObservation('failed', 'MTP was not observed because the transport refresh failed.');
      } else {
        setMtpObjects([]);
        setMtpFolderState('failed');
        setMtpFolderError('Folder listing was not completed because the transport refresh failed.');
      }
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      // A superseded refresh may finish after a new one starts. It must not
      // clear that new run's lock or publish its own stale state.
      if (refreshInFlight.current === controller) {
        refreshInFlight.current = null;
        if (!signal.aborted) setRefreshing(false);
      }
    }
  }, [storageIndex, mtpPath, transferBusy, adbSelectedSerial, selectedRecoveryUid, refreshJobs, hasCommand, nativeRuntime, registeredCommands, invalidateMtpObservation, readMtpFolder]);

  const retryJob = async (id: string) => {
    if (!hasCommand('workflow_job_retry') || transferBusy) return;
    setTransferBusy(true);
    setNativeError(null);
    try {
      const job = await retryWorkflowJob(id);
      setAdbOutput(`Retry job ${job.id}\n${job.summary}\nState: ${job.state}${job.verified ? ' · verified' : ''}`);
      await refreshJobs();
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setTransferBusy(false);
    }
  };

  const runDiagnosis = async () => {
    if (transferBusy || diagnosing) return;
    setDiagnosing(true);
    setNativeError(null);
    try {
      const report = await diagnosePhone();
      setDiagnostic(report);
      setSelectedDiagnosticUid((current) =>
        current && report.usbConnections.some((item) => item.deviceUid === current)
          ? current
          : report.usbConnections[0]?.deviceUid ?? null,
      );
      if (report.selectedAdbSerial) setAdbSelectedSerial(report.selectedAdbSerial);
      appendStudioLog(
        'OK',
        `Diagnosis complete: ${report.usbDevicesSeen} USB · ${report.authorizedAdbDevices}/${report.adbDevicesSeen} ADB · grade ${report.connectionGrade}`,
      );
      await refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      appendStudioLog('ERR', `Diagnosis failed: ${message}`);
      setNativeError(message);
    } finally {
      setDiagnosing(false);
    }
  };

  const runCableDoctor = async () => {
    if (transferBusy || diagnosing || cableDoctorBusy) return;
    setCableDoctorBusy(true);
    setNativeError(null);
    try {
      const doctor = await runUsbCableDoctor(selectedDiagnosticUid);
      setCableDoctor(doctor);
      appendStudioLog('OK', `Cable Doctor (${doctor.grade}): ${doctor.summary}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      appendStudioLog('ERR', `Cable Doctor failed: ${message}`);
      setNativeError(message);
    } finally {
      setCableDoctorBusy(false);
    }
  };

  const runSelectedNextAction = async () => {
    if (selectedNextAction.kind === 'cable') {
      await runCableDoctor();
      return;
    }

    if (selectedNextAction.kind === 'recovery') {
      const candidate = recoveryCandidates.find((item) => item.deviceUid === selectedDiagnosticUid);
      document.getElementById('safe-repair-workflows')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (!candidate) {
        setNativeError('The selected USB target is no longer present in the recovery scan. Refresh detection before preparing a recovery job.');
        return;
      }
      await autoPrepareRecoveryForCandidate(candidate);
      return;
    }

    if (selectedNextAction.kind === 'command-center') {
      document.getElementById('repair-command-center')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const openStorage = async (index: number) => {
    if (!mtp || mtpObservation !== 'connected' || !hasCommand('mtp_list_directory') ||
        transferBusy || refreshInFlight.current || mtpActionInFlight.current ||
        index < 0 || index >= mtp.storages.length) return;
    mtpActionInFlight.current = true;
    setTransferBusy(true);
    try {
      await readMtpFolder(index, [], mtp.targetId);
    } finally {
      mtpActionInFlight.current = false;
      setTransferBusy(false);
    }
  };

  const openMtpFolder = async (path: string[]) => {
    if (!mtp || mtpObservation !== 'connected' || !hasCommand('mtp_list_directory') ||
        transferBusy || refreshInFlight.current || mtpActionInFlight.current ||
        storageIndex >= mtp.storages.length) return;
    mtpActionInFlight.current = true;
    setTransferBusy(true);
    try {
      await readMtpFolder(storageIndex, path, mtp.targetId);
    } finally {
      mtpActionInFlight.current = false;
      setTransferBusy(false);
    }
  };

  const uploadFile = async () => {
    if (!hasCommand('mtp_upload_path') || !mtp || mtpObservation !== 'connected' ||
        mtpFolderState !== 'ready' || transferBusy || refreshInFlight.current || mtpActionInFlight.current) return;
    mtpActionInFlight.current = true;
    setTransferBusy(true);
    setNativeError(null);
    try {
      const source = await chooseUploadSource();
      if (!source) return;
      setLastTransfer(null);
      const result = await uploadMtpPath(storageIndex, mtpPath, source, mtp.targetId);
      setLastTransfer(result);
      await readMtpFolder(storageIndex, mtpPath, mtp.targetId);
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      mtpActionInFlight.current = false;
      setTransferBusy(false);
    }
  };

  const downloadFile = async (object: MtpBrowserObject) => {
    if (!hasCommand('mtp_download_path') || !mtp || mtpObservation !== 'connected' ||
        mtpFolderState !== 'ready' || object.isFolder || transferBusy ||
        refreshInFlight.current || mtpActionInFlight.current) return;
    mtpActionInFlight.current = true;
    setTransferBusy(true);
    setNativeError(null);
    try {
      const destination = await chooseDownloadDestination(object.filename || 'android-file');
      if (!destination) return;
      setLastTransfer(null);
      const result = await downloadMtpPath(storageIndex, object.path, destination, mtp.targetId);
      setLastTransfer(result);
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      mtpActionInFlight.current = false;
      setTransferBusy(false);
    }
  };

  const runOneClickAdb = async () => {
    if (!hasCommand('adb_prepare') || transferBusy) return;
    setTransferBusy(true);
    setNativeError(null);
    try {
      const devices = await prepareAdb();
      setAdbDevices(devices);
      setAdbOutput(devices.length ? `ADB ready: ${devices.length} device(s) detected.` : 'ADB server ready; no device detected.');
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setTransferBusy(false);
    }
  };

  const runAdbBattery = async () => {
    if (!adbSelectedSerial || transferBusy) return;
    setTransferBusy(true);
    setNativeError(null);
    try {
      const result = await getAdbBatteryInfo(adbSelectedSerial);
      setAdbOutput(`Verified battery info (${result.evidenceSource})\n${result.output}`);
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setTransferBusy(false);
    }
  };

  const verifyTransitionLater = (
    serial: string,
    requestedMode: 'normal' | 'recovery' | 'bootloader' | 'download',
  ) => {
    const verifyAt = (delay: number) => {
      window.setTimeout(async () => {
        try {
          const receipt = await verifyModeTransition(serial, requestedMode);
          setModeTransitionReceipts((current) => ({ ...current, [serial]: receipt }));
          await refresh();
        } catch {
          // Re-enumeration can temporarily make every transport disappear. Later verification attempts remain authoritative.
        }
      }, delay);
    };
    verifyAt(1800);
    verifyAt(4500);
    verifyAt(8000);
  };

  const runAdbModeForSerial = async (
    serial: string,
    action: 'reboot-normal' | 'reboot-recovery' | 'reboot-bootloader' | 'reboot-download',
  ) => {
    if (transferBusy || modeActionBusy) return;
    setModeActionBusy(serial + ':' + action);
    setNativeError(null);
    setModeTransitionReceipts((current) => {
      const next = { ...current };
      delete next[serial];
      return next;
    });
    try {
      const workflowMap = {
        'reboot-normal': 'adb-reboot-normal',
        'reboot-recovery': 'adb-reboot-recovery',
        'reboot-bootloader': 'adb-reboot-bootloader',
        'reboot-download': 'adb-reboot-download',
      } as const;
      const job = await startWorkflowJob(workflowMap[action], serial);
      setAdbSelectedSerial(serial);
      setAdbOutput(
        `Mode command for ${serial}\n${job.summary}\nState: ${job.state}${job.verified ? ' · verified' : ' · awaiting re-detection'}`,
      );
      await refreshJobs();
      verifyTransitionLater(serial, action.replace('reboot-', '') as 'normal' | 'recovery' | 'bootloader' | 'download');
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setModeActionBusy(null);
    }
  };

  const runFastbootModeForSerial = async (
    serial: string,
    mode: 'normal' | 'bootloader' | 'recovery',
  ) => {
    if (transferBusy || modeActionBusy) return;
    setModeActionBusy(serial + ':fastboot-' + mode);
    setNativeError(null);
    setModeTransitionReceipts((current) => {
      const next = { ...current };
      delete next[serial];
      return next;
    });
    try {
      const result = await fastbootRebootMode(serial, mode);
      setAdbOutput(
        `Fastboot mode command for ${serial}\n${result.message}\nRequested: ${result.requestedMode}\nStatus: accepted · awaiting re-detection`,
      );
      verifyTransitionLater(serial, mode);
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setModeActionBusy(null);
    }
  };

  const runSimpleAdbAction = async (
    action: 'network' | 'factory-reset-settings' | 'install-apk' | 'reboot-normal' | 'reboot-recovery' | 'reboot-bootloader' | 'reboot-download',
  ) => {
    const command = action === 'network'
      ? 'adb_open_network_settings'
      : action === 'factory-reset-settings'
        ? 'adb_open_factory_reset_settings'
        : action === 'install-apk'
          ? 'adb_install_apk'
          : 'adb_reboot_mode';
    if (!hasCommand(command) || !adbSelectedSerial || transferBusy) return;
    setTransferBusy(true);
    setNativeError(null);
    try {
      if (action === 'install-apk') {
        const result = await installApkOnDevice(adbSelectedSerial);
        if (result) {
          setAdbOutput(`${result.message}\n${result.evidenceSource}\nVerified`);
        }
        return;
      }

      const workflowMap = {
        network: 'adb-network-settings',
        'factory-reset-settings': 'adb-factory-reset-settings',
        'reboot-normal': 'adb-reboot-normal',
        'reboot-recovery': 'adb-reboot-recovery',
        'reboot-bootloader': 'adb-reboot-bootloader',
        'reboot-download': 'adb-reboot-download',
      } as const;
      const job = await startWorkflowJob(workflowMap[action], adbSelectedSerial);
      setAdbOutput(
        `Job ${job.id}\n${job.summary}\n${job.evidence.join('\n') || 'No evidence returned'}\nState: ${job.state}${job.verified ? ' · verified' : ''}`,
      );
      await refreshJobs();
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setTransferBusy(false);
    }
  };

  const refreshPackages = async () => {
    if (!hasCommand('adb_list_user_packages') || !adbSelectedSerial || transferBusy) return;
    setTransferBusy(true);
    setNativeError(null);
    try {
      setAdbPackages(await listAdbUserPackages(adbSelectedSerial));
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
      setAdbPackages([]);
    } finally {
      setTransferBusy(false);
    }
  };

  const packageAction = async (
    packageName: string,
    action: 'enable' | 'disable-user' | 'clear-data' | 'uninstall-user',
  ) => {
    if (!hasCommand('adb_package_action') || !adbSelectedSerial || transferBusy || packageBusy) return;
    if (
      (action === 'clear-data' || action === 'uninstall-user') &&
      !window.confirm(
        action === 'clear-data'
          ? `Clear all app data for ${packageName}? This cannot be undone.`
          : `Uninstall ${packageName} for the current Android user?`,
      )
    ) {
      return;
    }
    setPackageBusy(packageName);
    setNativeError(null);
    try {
      const result = await runAdbPackageAction(adbSelectedSerial, packageName, action);
      setAdbOutput(`${result.message}\n${result.evidenceSource}\nVerified`);
      setAdbPackages(await listAdbUserPackages(adbSelectedSerial));
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setPackageBusy(null);
    }
  };

  const runAdbDeviceInfo = async () => {
    if (!adbSelectedSerial || transferBusy) return;
    setTransferBusy(true);
    setNativeError(null);
    setAdbOutput(null);
    try {
      const result = await getAdbDeviceInfo(adbSelectedSerial);
      const lines = Object.entries(result.properties)
        .map(([key, value]) => `${key}: ${value}`)
        .join('\n');
      setAdbOutput(`Verified device info (${result.evidenceSource})\n${lines}`);
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setTransferBusy(false);
    }
  };

  const runAdbLogcat = async () => {
    if (!adbSelectedSerial || transferBusy) return;
    setTransferBusy(true);
    setNativeError(null);
    setAdbOutput(null);
    try {
      const result = await getAdbLogcatSnapshot(adbSelectedSerial, 250);
      setAdbOutput(`Verified logcat snapshot (${result.evidenceSource})\n${result.output}`);
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setTransferBusy(false);
    }
  };

  const runAdbScreenshot = async () => {
    if (!hasCommand('adb_screenshot') || !adbSelectedSerial || transferBusy) return;
    setTransferBusy(true);
    setNativeError(null);
    try {
      const result = await saveAdbScreenshot(adbSelectedSerial);
      if (result) {
        setAdbOutput(
          `Verified screenshot saved\n${result.destination}\n${formatBytes(result.bytes)} · ${result.evidenceSource}`,
        );
      }
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setTransferBusy(false);
    }
  };

  // Keep a single polling lifecycle for the current capability manifest.
  // Folder selection and busy-state transitions update the callback, not the timer.
  const latestRefresh = useRef(refresh);
  useEffect(() => {
    latestRefresh.current = refresh;
  }, [refresh]);

  useEffect(() => {
    if (!nativeRuntime || registeredCommands === null) return;
    void latestRefresh.current();
    const id = window.setInterval(() => {
      void latestRefresh.current();
    }, 5000);
    return () => {
      window.clearInterval(id);
      // Stop scheduling additional IPC after the manifest is superseded or
      // the component unmounts. Already-issued native calls may still finish.
      refreshInFlight.current?.abort();
      refreshInFlight.current = null;
    };
  }, [nativeRuntime, registeredCommands]);


  const autoPrepareRecoveryForCandidate = async (candidate: RecoveryCandidate) => {
    if (recoveryBusy || !nativeRuntime) return;
    setRecoveryBusy(true);
    setNativeError(null);
    setSelectedRecoveryUid(candidate.deviceUid);
    setRecoveryKind(candidate.workflow);
    setRecoveryArtifacts([]);
    setRecoveryPlan(null);
    setRecoveryJob(null);
    setRecoveryEvidencePath(null);
    setRecoveryCertificatePath(null);
    setRecoveryCertificateReview(null);
    try {
      const paths = await autodiscoverRecoveryArtifacts(candidate.workflow);
      if (!paths.length) {
        throw new Error(
          'No safe ' +
            (candidate.workflow === 'qualcomm-edl' ? 'Qualcomm EDL' : 'MediaTek Download') +
            ' artifacts were found for this selected recovery target in Downloads, Documents, Desktop, Projects, or repair-artifacts.',
        );
      }
      const plan = await buildRecoveryPlan(candidate.workflow, paths);
      const job = await prepareRecoveryJob(candidate, paths);
      setRecoveryArtifacts(paths);
      setRecoveryPlan(plan);
      setRecoveryJob(job);
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setRecoveryBusy(false);
    }
  };

  const autoDiscoverRecoveryArtifacts = async () => {
    if (recoveryBusy || !nativeRuntime) return;
    setRecoveryBusy(true);
    setNativeError(null);
    setRecoveryEvidencePath(null);
    setRecoveryCertificatePath(null);
    setRecoveryCertificateReview(null);
    try {
      const effectiveWorkflow = selectedRecoveryCandidate?.workflow ?? recoveryKind;
      const paths = await autodiscoverRecoveryArtifacts(effectiveWorkflow);
      if (!paths.length) {
        throw new Error(
          'No safe ' + (effectiveWorkflow === 'qualcomm-edl' ? 'Qualcomm EDL' : 'MediaTek Download') + ' artifacts were found in Downloads, Documents, Desktop, Projects, or repair-artifacts.',
        );
      }
      setRecoveryKind(effectiveWorkflow);
      setRecoveryArtifacts(paths);
      setRecoveryPlan(null);
      setRecoveryJob(null);
      setRecoveryEvidencePath(null);
      setRecoveryCertificatePath(null);
      setRecoveryCertificateReview(null);
      const plan = await buildRecoveryPlan(effectiveWorkflow, paths);
      setRecoveryPlan(plan);
      if (selectedRecoveryCandidate) {
        const job = await prepareRecoveryJob(selectedRecoveryCandidate, paths);
        setRecoveryJob(job);
      }
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setRecoveryBusy(false);
    }
  };

  const applyVerifiedFirmwareBundle = async () => {
    if (recoveryBusy || !selectedVerifiedBundle) return;
    setRecoveryBusy(true);
    setNativeError(null);
    setRecoveryEvidencePath(null);
    setRecoveryCertificatePath(null);
    setRecoveryCertificateReview(null);
    try {
      const bundle = verifiedFirmwareBundles.find((item) => item.directory === selectedVerifiedBundle);
      if (!bundle || !bundle.planningReady) {
        throw new Error('The selected firmware bundle is no longer verified for planning. Rescan the firmware library and resolve its blockers first.');
      }
      if (!bundle.packageFingerprint) {
        throw new Error('The selected firmware bundle has no deterministic package fingerprint. Rescan or rebuild provenance before recovery handoff.');
      }
      if (!lockedRecoveryIdentity?.trustedForWrite) {
        throw new Error('Write-qualified recovery requires independently captured exact device identity. Manual model/board/SKU entry is planning-only.');
      }
      if (
        !sameIdentityValue(bundle.model, lockedRecoveryIdentity.model) ||
        !sameIdentityValue(bundle.board, lockedRecoveryIdentity.board) ||
        !sameIdentityValue(bundle.sku, lockedRecoveryIdentity.sku)
      ) {
        throw new Error('The selected firmware bundle does not exactly match the locked device model/board/SKU identity.');
      }

      const expectedVendor = (selectedRecoveryCandidate?.workflow ?? recoveryKind) === 'qualcomm-edl'
        ? 'qualcomm'
        : 'mediatek';
      if (bundle.vendorHint !== expectedVendor) {
        throw new Error(
          `The selected verified bundle is ${bundle.vendorHint}, but the active recovery lane requires ${expectedVendor}. Choose a package for the detected hardware lane.`,
        );
      }

      const paths = await getVerifiedFirmwareBundleArtifacts(bundle.directory);
      if (!paths.length) {
        throw new Error('The verified bundle no longer exposes planning artifacts. Rescan the managed firmware library.');
      }
      const effectiveWorkflow = selectedRecoveryCandidate?.workflow ?? recoveryKind;
      const plan = await buildRecoveryPlan(effectiveWorkflow, paths);
      setRecoveryArtifacts(paths);
      setRecoveryPlan(plan);
      setRecoveryJob(null);
      if (selectedRecoveryCandidate) {
        const job = await prepareRecoveryJob(
          selectedRecoveryCandidate,
          paths,
          bundle.packageFingerprint,
        );
        setRecoveryJob(job);
      }
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setRecoveryBusy(false);
    }
  };

  const inspectRecoveryPlan = async () => {
    if (recoveryBusy || !recoveryArtifacts.length) return;
    setRecoveryBusy(true);
    setNativeError(null);
    try {
      const effectiveWorkflow = selectedRecoveryCandidate?.workflow ?? recoveryKind;
      setRecoveryKind(effectiveWorkflow);
      const plan = await buildRecoveryPlan(effectiveWorkflow, recoveryArtifacts);
      setRecoveryPlan(plan);
      setRecoveryJob(null);
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setRecoveryBusy(false);
    }
  };

  const prepareSelectedRecoveryJob = async () => {
    if (recoveryBusy || !recoveryArtifacts.length) return;
    const candidate = recoveryCandidates.find((item) => item.deviceUid === selectedRecoveryUid);
    if (!candidate) {
      setNativeError('Connect a device in Qualcomm EDL or MediaTek Download/Preloader mode before preparing a hardware-bound recovery job.');
      return;
    }
    setRecoveryBusy(true);
    setNativeError(null);
    try {
      const job = await prepareRecoveryJob(candidate, recoveryArtifacts);
      setRecoveryKind(candidate.workflow);
      setRecoveryJob(job);
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setRecoveryBusy(false);
    }
  };


  const revalidateSelectedRecoveryJob = async () => {
    if (!recoveryJob) return;
    setRecoveryBusy(true);
    setNativeError(null);
    try {
      const refreshed = await revalidateRecoveryJob(recoveryJob);
      setRecoveryJob(refreshed);
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setRecoveryBusy(false);
    }
  };

  const exportSelectedRecoveryEvidence = async () => {
    if (!recoveryJob) return;
    setRecoveryBusy(true);
    setNativeError(null);
    try {
      const path = await exportRecoveryEvidence(recoveryJob, recoveryPlan);
      if (path) setRecoveryEvidencePath(path);
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setRecoveryBusy(false);
    }
  };

  const exportSelectedRecoveryCertificate = async () => {
    if (!recoveryJob) return;
    setRecoveryBusy(true);
    setNativeError(null);
    try {
      const path = await exportRecoveryReadinessCertificate(recoveryJob, recoveryPlan);
      if (path) {
        setRecoveryCertificatePath(path);
        const review = await reviewRecoveryReadinessCertificatePath(path, recoveryJob.jobFingerprint);
        setRecoveryCertificateReview(review);
      }
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setRecoveryBusy(false);
    }
  };

  const reviewSelectedRecoveryCertificate = async () => {
    if (!recoveryJob) return;
    setRecoveryBusy(true);
    setNativeError(null);
    try {
      const review = await reviewRecoveryReadinessCertificate(recoveryJob.jobFingerprint);
      if (review) setRecoveryCertificateReview(review);
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setRecoveryBusy(false);
    }
  };


  const studioTargets = useMemo<StudioTargetOption[]>(() => {
    const options: StudioTargetOption[] = [];
    const seenSerials = new Set<string>();

    for (const device of usbDevices) {
      const serial = device.serialNumber?.trim() || '';
      if (serial) seenSerials.add(serial);
      const matchingAdb = serial
        ? adbDevices.find((adb) => adb.serial === serial)
        : undefined;
      options.push({
        id: `usb:${device.deviceUid}`,
        label: device.productName || device.manufacturer || device.platformHint,
        transport: 'USB',
        name: device.productName || device.manufacturer || device.platformHint || 'USB Device',
        model: device.productName || device.platformHint,
        manufacturer: device.manufacturer || '',
        serial,
        vidPid: `${hex(device.vendorId)}:${hex(device.productId)}`,
        speed: device.speed,
        platformHint: device.platformHint,
        mode: device.mode,
        evidenceSource: device.evidenceSource,
        authorized: matchingAdb?.authorized,
        usbUid: device.deviceUid,
        adbSerial: matchingAdb?.serial,
      });
    }

    for (const adb of adbDevices) {
      if (seenSerials.has(adb.serial)) continue;
      seenSerials.add(adb.serial);
      const caps = adbModeCapabilities[adb.serial];
      options.push({
        id: `adb:${adb.serial}`,
        label: caps?.model || adb.serial,
        transport: 'ADB',
        name: [caps?.manufacturer, caps?.model].filter(Boolean).join(' ') || adb.serial,
        model: caps?.model || 'Android ADB',
        manufacturer: caps?.manufacturer || '',
        serial: adb.serial,
        vidPid: 'ADB',
        speed: adb.state,
        platformHint: 'android-adb',
        mode: adb.authorized ? 'adb-authorized' : 'adb-unauthorized',
        evidenceSource: adb.evidenceSource,
        authorized: adb.authorized,
        adbSerial: adb.serial,
      });
    }

    for (const serial of fastbootModeDevices) {
      if (seenSerials.has(serial)) continue;
      seenSerials.add(serial);
      options.push({
        id: `fastboot:${serial}`,
        label: serial,
        transport: 'FASTBOOT',
        name: `Fastboot (${serial})`,
        model: 'Fastboot Target',
        manufacturer: '',
        serial,
        vidPid: 'FASTBOOT',
        speed: 'fastboot',
        platformHint: 'android-fastboot',
        mode: 'fastboot',
        evidenceSource: 'fastboot:devices',
      });
    }

    if (mtpObservation === 'connected' && mtp && (!mtp.serialNumber || !seenSerials.has(mtp.serialNumber))) {
      options.push({
        id: `mtp:${mtp.targetId}`,
        label: mtp.model || 'MTP Target',
        transport: 'MTP',
        name: [mtp.manufacturer, mtp.model].filter(Boolean).join(' ') || 'MTP Device',
        model: mtp.model || 'Android MTP',
        manufacturer: mtp.manufacturer || '',
        serial: mtp.serialNumber || '',
        vidPid: 'MTP',
        speed: `${mtp.storages.length} storage`,
        platformHint: mtp.deviceFamily,
        mode: 'mtp',
        evidenceSource: mtp.evidenceSource,
      });
    }

    return options;
  }, [usbDevices, adbDevices, adbModeCapabilities, fastbootModeDevices, mtp, mtpObservation]);

  useEffect(() => {
    setSelectedStudioTargetId((current) => {
      if (current && studioTargets.some((target) => target.id === current)) {
        return current;
      }
      return studioTargets[0]?.id ?? '';
    });
  }, [studioTargets]);

  const selectedStudioTarget = useMemo(
    () => studioTargets.find((target) => target.id === selectedStudioTargetId) ?? studioTargets[0] ?? null,
    [studioTargets, selectedStudioTargetId],
  );

  const handleSelectStudioTarget = useCallback(
    (targetId: string) => {
      setSelectedStudioTargetId(targetId);
      const found = studioTargets.find((target) => target.id === targetId);
      if (!found) return;
      if (found.usbUid) setSelectedDiagnosticUid(found.usbUid);
      if (found.adbSerial) setAdbSelectedSerial(found.adbSerial);
      appendStudioLog('INFO', `Selected target: [${found.transport}] ${found.name}`);
    },
    [studioTargets, appendStudioLog],
  );

  const handleSelectModule = useCallback((id: StudioModuleId, anchorId: string) => {
    setActiveStudioModule(id);
    document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const studioLinkGrade = useMemo(() => {
    if (diagnostic?.connectionGrade) return diagnostic.connectionGrade;
    if (cableDoctor?.grade) return cableDoctor.grade;
    if (adbDevices.some((device) => device.authorized) || mtpObservation === 'connected') {
      return 'EXCELLENT';
    }
    if (usbDevices.length > 0 || fastbootModeDevices.length > 0) return 'USABLE';
    return 'NONE';
  }, [diagnostic, cableDoctor, adbDevices, mtpObservation, usbDevices.length, fastbootModeDevices.length]);

  useEffect(() => {
    if (handshake?.status === 'ready') {
      appendStudioLog('OK', `Native handshake ready (${handshake.correlation_id})`);
    }
  }, [handshake?.correlation_id, handshake?.status, appendStudioLog]);

  return (
    <div className="bw-workspace flex h-screen flex-col bg-white text-[#182435]">
      <StudioLaunchSplash visible={showLaunchSplash} onDismiss={() => setShowLaunchSplash(false)} />

      <TopHardwareBar
        subtitle="Android connectivity · native USB + MTP"
        nativeRuntime={nativeRuntime}
        refreshing={refreshing}
        transferBusy={transferBusy}
        cableDoctorBusy={cableDoctorBusy}
        registeredCommands={registeredCommands}
        manifestError={manifestError}
        handshake={handshake}
        targets={studioTargets}
        selectedTargetId={selectedStudioTargetId}
        onSelectTarget={handleSelectStudioTarget}
        onScanAction={() => {
          if (manifestError !== null) {
            appendStudioLog('CMD', 'Retrying native capability discovery');
            setManifestError(null);
            setManifestAttempt((attempt) => attempt + 1);
          } else {
            appendStudioLog('CMD', 'Scanning USB, ADB, Fastboot, and MTP buses');
            void refresh();
          }
        }}
        onRunCableDoctor={() => {
          appendStudioLog('CMD', 'Running USB Cable Doctor (5x stability test)');
          void runCableDoctor();
        }}
        linkGrade={studioLinkGrade}
        usbDevices={usbDevices}
        onSelectModuleAnchor={(anchorId) => {
          document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
      />

      <div className="flex min-h-0 flex-1 flex-col xl:flex-row">
        <StudioSidebar
          activeModule={activeStudioModule}
          onSelectModule={handleSelectModule}
          workstation={workstation}
          usbStatus={usbStatus}
          usbScanState={usbScanState}
          manifestError={manifestError}
          usbDevices={usbDevices}
          onInspectUsbDevice={(deviceUid) => {
            handleSelectStudioTarget(`usb:${deviceUid}`);
            setStudioDetailsOpen(true);
            document.getElementById('studio-matrix-doctor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        />

        <main className="min-w-0 flex-1 overflow-y-auto bg-white p-5">
          {!nativeRuntime && <div role="status" className="mb-4 rounded-lg border border-cyan-700 bg-cyan-950/10 p-3 text-sm text-cyan-300">Browser preview: native hardware operations require the installed desktop application. No device scan or repair is performed here.</div>}
          <fieldset disabled={!nativeRuntime} className="min-w-0 border-0 p-0 m-0">
          {nativeError && (
            <div className="mb-4 rounded border border-red-900 bg-red-950/30 p-3 text-sm text-red-200">
              {nativeError}
            </div>
          )}

          <StudioOverviewPanel
            nativeRuntime={nativeRuntime}
            refreshing={refreshing}
            diagnosing={diagnosing}
            cableDoctorBusy={cableDoctorBusy}
            targets={studioTargets}
            selectedTarget={selectedStudioTarget}
            onSelectTarget={handleSelectStudioTarget}
            detailsOpen={studioDetailsOpen}
            onToggleDetails={setStudioDetailsOpen}
            onScanBus={() => {
              appendStudioLog('CMD', 'Inspecting USB descriptors (bootforgeusb scan)');
              void refresh();
            }}
            onRunDiagnosis={() => {
              appendStudioLog('CMD', 'Running read-only phone diagnosis');
              void runDiagnosis();
            }}
            onRunCableDoctor={() => {
              appendStudioLog('CMD', 'Running USB Cable Doctor');
              void runCableDoctor();
            }}
            linkGrade={studioLinkGrade}
            usbDevices={usbDevices}
            adbDevices={adbDevices}
            adbModeCapabilities={adbModeCapabilities}
            fastbootModeDevices={fastbootModeDevices}
            mtp={mtp}
            mtpConnected={mtpObservation === 'connected'}
          />

          {(adbDevices.length > 0 || usbDevices.length > 0) && (
            <section className="mb-4 rounded-lg border border-emerald-900/70 bg-emerald-950/10 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-white">1. Choose the detected phone</h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Select a phone below. BobFWTools will show only actions supported by its current connection and authorization.
                  </p>
                </div>
                <span className="rounded bg-slate-900 px-2 py-1 text-xs text-slate-400">
                  {adbDevices.length + usbDevices.length} device signal{adbDevices.length + usbDevices.length === 1 ? '' : 's'} found
                </span>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {adbDevices.map((device) => {
                  const selected = adbSelectedSerial === device.serial;
                  return (
                    <div
                      key={`adb-${device.serial}`}
                      className={`rounded border p-4 text-left transition ${selected ? 'border-cyan-500 bg-cyan-950/30' : 'border-slate-800 bg-slate-950/60'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-white">Android phone</span>
                        <div className="flex items-center gap-2">
                          <span className={device.authorized ? 'text-xs text-emerald-300' : 'text-xs text-amber-300'}>
                            {device.authorized ? 'Authorized' : 'Needs authorization'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setAdbSelectedSerial(device.serial)}
                            className={selected ? 'rounded border border-cyan-700 px-2 py-1 text-[10px] font-semibold text-cyan-300' : 'rounded border border-slate-700 px-2 py-1 text-[10px] text-slate-400 hover:bg-slate-800'}
                          >
                            {selected ? 'Selected' : 'Select device'}
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 font-mono text-xs text-cyan-300">{device.serial}</div>
                      <div className="mt-1 text-xs text-slate-400">{device.state} · ADB connection</div>
                      {selected && <div className="mt-3 text-xs font-medium text-cyan-200">Selected — actions below use this phone</div>}
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={!device.authorized || !!modeActionBusy}
                          onClick={(event) => { event.stopPropagation(); void runAdbModeForSerial(device.serial, 'reboot-normal'); }}
                          className="rounded border border-slate-700 px-2 py-1.5 text-[10px] text-slate-200 disabled:opacity-40 hover:bg-slate-800"
                        >
                          Normal
                        </button>
                        <button
                          type="button"
                          disabled={!device.authorized || !!modeActionBusy}
                          onClick={(event) => { event.stopPropagation(); void runAdbModeForSerial(device.serial, 'reboot-recovery'); }}
                          className="rounded border border-violet-800 px-2 py-1.5 text-[10px] text-violet-300 disabled:opacity-40 hover:bg-violet-950/40"
                        >
                          Recovery
                        </button>
                        <button
                          type="button"
                          disabled={!device.authorized || !!modeActionBusy}
                          onClick={(event) => { event.stopPropagation(); void runAdbModeForSerial(device.serial, 'reboot-bootloader'); }}
                          className="rounded border border-cyan-800 px-2 py-1.5 text-[10px] text-cyan-300 disabled:opacity-40 hover:bg-cyan-950/40"
                        >
                          Bootloader
                        </button>
                        <button
                          type="button"
                          disabled={!device.authorized || !!modeActionBusy || !adbModeCapabilities[device.serial]?.download}
                          onClick={(event) => { event.stopPropagation(); void runAdbModeForSerial(device.serial, 'reboot-download'); }}
                          className="rounded border border-amber-800 px-2 py-1.5 text-[10px] text-amber-300 disabled:opacity-40 hover:bg-amber-950/40"
                          title="OEM/device-specific. Common on Samsung; unsupported devices will fail truthfully."
                        >
                          Download
                        </button>
                      </div>
                      <div className="mt-2 text-[10px] leading-4 text-slate-500">
                        Commands are sent only to serial <span className="font-mono">{device.serial}</span>. BobFWTools re-scans after the phone disconnects and changes mode.
                      </div>
                      <button
                        type="button"
                        disabled={!device.authorized || !!modeActionBusy}
                        onClick={(event) => {
                          event.stopPropagation();
                          setNativeError(null);
                          void openAdvancedDeviceActionsWindow(device.serial).catch((error) => {
                            setNativeError(error instanceof Error ? error.message : String(error));
                          });
                        }}
                        className="mt-3 w-full rounded border border-emerald-800 bg-emerald-950/20 px-3 py-2 text-xs font-semibold text-emerald-300 disabled:opacity-40 hover:bg-emerald-950/40"
                      >
                        Open Advanced Device Actions…
                      </button>
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={refreshing || transferBusy || !!modeActionBusy}
                          onClick={() => void refresh()}
                          className="rounded border border-slate-700 px-2 py-1 text-[10px] text-slate-300 disabled:opacity-40 hover:bg-slate-800"
                        >
                          Re-scan modes
                        </button>
                        <span className="text-[10px] text-slate-600">
                          Use after a manual OEM key-combo/service entry so BobFWTools can identify the new USB mode.
                        </span>
                      </div>
                      {adbModeCapabilities[device.serial] && (
                        <div className="mt-2 rounded border border-slate-800 bg-black/20 p-2 text-[10px] leading-4 text-slate-500">
                          <div className="font-semibold text-slate-300">
                            {adbModeCapabilities[device.serial].manufacturer || 'Android'} {adbModeCapabilities[device.serial].model || ''}
                          </div>
                          <div className="mt-1">
                            Automated: Normal · Recovery · Bootloader{adbModeCapabilities[device.serial].download ? ' · Samsung Download' : ''}
                          </div>
                          {adbModeCapabilities[device.serial].qualcommEdl === false && adbModeCapabilities[device.serial].notes.some((note) => note.includes('Qualcomm hardware detected')) && (
                            <div className="mt-1 text-amber-300">
                              Qualcomm EDL: device/OEM-specific entry required; no generic adb reboot edl button is exposed.
                            </div>
                          )}
                          {adbModeCapabilities[device.serial].mediatekBrom === false && adbModeCapabilities[device.serial].notes.some((note) => note.includes('MediaTek hardware detected')) && (
                            <div className="mt-1 text-amber-300">
                              MediaTek BROM/Preloader: device-specific or physical entry required; no fake generic ADB transition is exposed.
                            </div>
                          )}
                        </div>
                      )}
                      {modeTransitionReceipts[device.serial] && (
                        <div className={modeTransitionReceipts[device.serial].verified
                          ? 'mt-2 rounded border border-emerald-900/60 bg-emerald-950/20 p-2 text-[10px] text-emerald-300'
                          : 'mt-2 rounded border border-amber-900/60 bg-amber-950/20 p-2 text-[10px] text-amber-300'}>
                          <div className="font-semibold">
                            {modeTransitionReceipts[device.serial].verified ? 'MODE VERIFIED' : 'MODE NOT YET VERIFIED'}
                          </div>
                          <div className="mt-1">
                            requested {modeTransitionReceipts[device.serial].requestedMode} · observed {modeTransitionReceipts[device.serial].observedMode || 'not yet observed'}
                          </div>
                          <div className="mt-1 text-slate-500">
                            identity: {modeTransitionReceipts[device.serial].identityConfidence}
                          </div>
                          {modeTransitionReceipts[device.serial].blockers.map((blocker) => (
                            <div key={blocker} className="mt-1">{blocker}</div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                {usbDevices.map((device) => {
                  const serviceOnlyMode = ['qualcomm-edl', 'mediatek-brom', 'mediatek-preloader', 'samsung-download'].includes(device.mode);
                  return (
                    <div key={`usb-${device.deviceUid}`} className="rounded border border-slate-800 bg-slate-950/60 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-white">{device.productName || device.manufacturer || 'Detected USB phone/device'}</span>
                        <span className="text-xs text-cyan-300">Detected</span>
                      </div>
                      <div className="mt-2 text-xs text-slate-300">{device.platformHint} · {device.mode}</div>
                      <div className="mt-1 text-xs text-slate-500">This connection is available for matching recovery and firmware workflows.</div>

                      {serviceOnlyMode && (
                        <div className="mt-3 rounded border border-slate-800 bg-black/20 p-3">
                          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Mode transition matrix</div>
                          {device.mode === 'qualcomm-edl' && (
                            <>
                              <div className="mt-2 text-[11px] text-amber-300">Normal/reboot signal: not exposed until an authorized Firehose session proves a supported reset command for this exact target.</div>
                              <div className="mt-1 text-[10px] text-slate-500">Do not send guessed Sahara/Firehose reset packets. Use the OEM-supported physical exit procedure, then re-scan.</div>
                            </>
                          )}
                          {(device.mode === 'mediatek-brom' || device.mode === 'mediatek-preloader') && (
                            <>
                              <div className="mt-2 text-[11px] text-amber-300">Normal/reboot signal: no generic BROM/Preloader exit command is exposed.</div>
                              <div className="mt-1 text-[10px] text-slate-500">A software reset requires a legitimate compatible Download Agent session; otherwise use the OEM-supported physical exit procedure.</div>
                            </>
                          )}
                          {device.mode === 'samsung-download' && (
                            <>
                              <div className="mt-2 text-[11px] text-amber-300">Normal/reboot signal: no generic unauthenticated Download Mode exit command is exposed in this transport layer.</div>
                              <div className="mt-1 text-[10px] text-slate-500">Use the device's OEM-supported key/power exit procedure or a supported authorized service session, then re-scan.</div>
                            </>
                          )}
                          <button
                            type="button"
                            disabled={refreshing || transferBusy || !!modeActionBusy}
                            onClick={() => void refresh()}
                            className="mt-3 rounded border border-slate-700 px-2 py-1 text-[10px] text-slate-300 disabled:opacity-40 hover:bg-slate-800"
                          >
                            Re-scan this mode
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {fastbootModeDevices.length > 0 && (
            <section className="mb-4 rounded-lg border border-cyan-900/60 bg-cyan-950/10 p-5">
              <div>
                <h2 className="text-base font-semibold text-white">Fastboot mode controls</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Each button is bound to the exact Fastboot serial shown on its card. These are reboot/mode commands only; they do not grant flash authority.
                </p>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {fastbootModeDevices.map((serial) => (
                  <div key={serial} className="rounded border border-slate-800 bg-slate-950/60 p-4">
                    <div className="text-xs font-semibold uppercase tracking-wide text-cyan-400">Fastboot target</div>
                    <div className="mt-1 break-all font-mono text-xs text-white">{serial}</div>
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        disabled={!!modeActionBusy}
                        onClick={() => void runFastbootModeForSerial(serial, 'normal')}
                        className="rounded border border-slate-700 px-2 py-1.5 text-[10px] text-slate-200 disabled:opacity-40 hover:bg-slate-800"
                      >
                        Normal
                      </button>
                      <button
                        type="button"
                        disabled={!!modeActionBusy}
                        onClick={() => void runFastbootModeForSerial(serial, 'recovery')}
                        className="rounded border border-violet-800 px-2 py-1.5 text-[10px] text-violet-300 disabled:opacity-40 hover:bg-violet-950/40"
                        title="Supported only by bootloaders that implement fastboot reboot recovery."
                      >
                        Recovery
                      </button>
                      <button
                        type="button"
                        disabled={!!modeActionBusy}
                        onClick={() => void runFastbootModeForSerial(serial, 'bootloader')}
                        className="rounded border border-cyan-800 px-2 py-1.5 text-[10px] text-cyan-300 disabled:opacity-40 hover:bg-cyan-950/40"
                      >
                        Bootloader
                      </button>
                    </div>
                    <div className="mt-2 text-[10px] leading-4 text-slate-500">
                      Download Mode is not exposed here because it is not a generic Fastboot transition.
                    </div>
                    {modeTransitionReceipts[serial] && (
                      <div className={modeTransitionReceipts[serial].verified
                        ? 'mt-2 rounded border border-emerald-900/60 bg-emerald-950/20 p-2 text-[10px] text-emerald-300'
                        : 'mt-2 rounded border border-amber-900/60 bg-amber-950/20 p-2 text-[10px] text-amber-300'}>
                        <div className="font-semibold">
                          {modeTransitionReceipts[serial].verified ? 'MODE VERIFIED' : 'MODE NOT YET VERIFIED'}
                        </div>
                        <div className="mt-1">
                          requested {modeTransitionReceipts[serial].requestedMode} · observed {modeTransitionReceipts[serial].observedMode || 'not yet observed'}
                        </div>
                        <div className="mt-1 text-slate-500">
                          identity: {modeTransitionReceipts[serial].identityConfidence}
                        </div>
                        {modeTransitionReceipts[serial].blockers.map((blocker) => (
                          <div key={blocker} className="mt-1">{blocker}</div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {lastTransfer && (
            <div className="mb-4 rounded border border-emerald-900 bg-emerald-950/30 p-3 text-sm text-emerald-200">
              Verified {lastTransfer.operation}: {lastTransfer.filename} · {formatBytes(lastTransfer.bytes)}
              <div className="mt-1 break-all text-xs text-emerald-400/80">
                {lastTransfer.destination} · {lastTransfer.evidenceSource}
              </div>
            </div>
          )}

          <div id="samsung-status" tabIndex={-1} className="mb-4">
            <SamsungDownloadStatus receipt={usbDevices.some(device => device.vendorId === 0x04e8 && device.productName === 'Gadget Serial') ? {
              schema: 'bobfwtools.samsung.detect.v1',
              transport: 'Samsung USB Gadget Serial',
              detected: true,
              protocolSessionVerified: false,
              pitDownloaded: false,
              modelIdentityVerified: false,
              flashAuthorized: false,
              frpStateChanged: false,
              exitCode: 0
            } : null} />
          </div>
          <div id="repair-center" tabIndex={-1}><RepairCommandCenter /></div>
          <div id="recovery-evidence" tabIndex={-1}>
          <OperatorTimeline />
          <AuditLedger />
          <RecoverySafetyTools />
          <FirehoseDryRun />
          <QualificationDossier
            recoveryJobFingerprint={recoveryJob?.jobFingerprint ?? null}
            preparedRecoveryIdentity={recoveryJob?.identity ?? null}
          />
          <QualifiedFlashConsole
            recoveryJobFingerprint={recoveryJob?.jobFingerprint ?? null}
            readinessCertificatePath={recoveryCertificateReview?.safeToReview ? recoveryCertificatePath : null}
          />

          </div>
          <section id="diagnostics" tabIndex={-1} className="mb-4 rounded-lg border border-cyan-900/70 bg-cyan-950/10 p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-white">2. Check this phone and show its safe options</h2>
                <p className="mt-1 max-w-2xl text-sm text-slate-400">
                  One scan checks physical USB, MTP, ADB authorization, Fastboot, verified device properties,
                  battery state, and the workflows BobFWTools can actually run right now.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void runDiagnosis()}
                disabled={diagnosing || transferBusy || !nativeRuntime}
                className="rounded bg-cyan-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-cyan-500"
              >
                {diagnosing ? 'Diagnosing…' : 'Diagnose This Phone'}
              </button>
            </div>

            {diagnostic && (
              <>
                <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
                    <div className="text-[10px] uppercase text-slate-600">USB</div>
                    <div className="mt-1 text-sm text-white">{diagnostic.usbDevicesSeen} observed</div>
                  </div>
                  <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
                    <div className="text-[10px] uppercase text-slate-600">MTP</div>
                    <div className="mt-1 text-sm text-white">{diagnostic.mtpConnected ? 'Ready' : 'Unavailable'}</div>
                  </div>
                  <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
                    <div className="text-[10px] uppercase text-slate-600">ADB</div>
                    <div className="mt-1 text-sm text-white">
                      {diagnostic.authorizedAdbDevices}/{diagnostic.adbDevicesSeen} authorized
                    </div>
                  </div>
                  <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
                    <div className="text-[10px] uppercase text-slate-600">Fastboot</div>
                    <div className="mt-1 text-sm text-white">{diagnostic.fastbootPresent ? 'Detected' : 'Not detected'}</div>
                  </div>
                  <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
                    <div className="text-[10px] uppercase text-slate-600">Workflows</div>
                    <div className="mt-1 text-sm text-white">{diagnostic.availableWorkflows.length} ready</div>
                  </div>
                </div>

                <div className="mt-4 rounded border border-slate-800 bg-slate-950/50 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">USB / Cable Doctor</h3>
                      <div className="mt-1 text-sm text-slate-300">{diagnostic.connectionSummary}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={cableDoctorBusy || transferBusy || !nativeRuntime}
                        onClick={() => void runCableDoctor()}
                        className="rounded border border-cyan-800 px-3 py-1.5 text-xs font-medium text-cyan-300 disabled:opacity-40 hover:bg-cyan-950/50"
                      >
                        {cableDoctorBusy ? 'Testing…' : 'Run stability test'}
                      </button>
                      {selectedDiagnosticUid && (
                        <span className="max-w-[360px] truncate font-mono text-[10px] text-cyan-500" title={selectedDiagnosticUid}>
                          target {selectedDiagnosticUid}
                        </span>
                      )}
                      <span className={
                      diagnostic.connectionGrade === 'excellent'
                        ? 'rounded bg-emerald-950 px-2 py-1 text-xs text-emerald-300'
                        : diagnostic.connectionGrade === 'usable'
                          ? 'rounded bg-cyan-950 px-2 py-1 text-xs text-cyan-300'
                          : diagnostic.connectionGrade === 'limited'
                            ? 'rounded bg-amber-950 px-2 py-1 text-xs text-amber-300'
                            : 'rounded bg-red-950 px-2 py-1 text-xs text-red-300'
                    }>
                      {diagnostic.connectionGrade}
                      </span>
                    </div>
                  </div>

                  {cableDoctor && (
                    <div className="mt-3 rounded border border-slate-800 bg-slate-950/70 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-medium text-white">{cableDoctor.summary}</div>
                          <div className="mt-1 text-xs text-slate-500">
                            {cableDoctor.androidPresentSamples}/{cableDoctor.samples} Android USB samples present · {cableDoctor.reconnectEvents} identity changes
                          </div>
                        </div>
                        <span className={
                          cableDoctor.grade === 'healthy'
                            ? 'rounded bg-emerald-950 px-2 py-1 text-xs text-emerald-300'
                            : cableDoctor.grade === 'limited'
                              ? 'rounded bg-amber-950 px-2 py-1 text-xs text-amber-300'
                              : 'rounded bg-red-950 px-2 py-1 text-xs text-red-300'
                        }>
                          {cableDoctor.grade}
                        </span>
                      </div>
                      <div className="mt-3 grid gap-2 sm:grid-cols-3">
                        <div className="rounded border border-slate-800 p-2 text-xs">
                          <span className="text-slate-500">Speed</span>
                          <div className="mt-1 text-white">{cableDoctor.observedSpeeds.join(', ') || 'Unavailable'}</div>
                        </div>
                        <div className="rounded border border-slate-800 p-2 text-xs">
                          <span className="text-slate-500">Mode</span>
                          <div className="mt-1 text-white">{cableDoctor.observedModes.join(', ') || 'Unavailable'}</div>
                        </div>
                        <div className="rounded border border-slate-800 p-2 text-xs">
                          <span className="text-slate-500">Transports</span>
                          <div className="mt-1 text-white">ADB {cableDoctor.adbState} · MTP {cableDoctor.mtpConnected ? 'yes' : 'no'} · Fastboot {cableDoctor.fastbootPresent ? 'yes' : 'no'}</div>
                        </div>
                      </div>
                      {cableDoctor.recommendations.length > 0 && (
                        <div className="mt-3 space-y-1">
                          {cableDoctor.recommendations.map((item) => (
                            <div key={item} className="text-xs text-cyan-300">• {item}</div>
                          ))}
                        </div>
                      )}
                      <details className="mt-3">
                        <summary className="cursor-pointer text-xs text-slate-400">Cable test evidence</summary>
                        <div className="mt-2 space-y-1 font-mono text-[10px] text-slate-600">
                          {cableDoctor.evidence.map((item, index) => (
                            <div key={`${item.source}-${index}`}>{item.source}: {item.detail}</div>
                          ))}
                        </div>
                      </details>
                    </div>
                  )}

                  <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {diagnostic.usbConnections.length ? diagnostic.usbConnections.map((usb, index) => (
                      <div key={`${usb.vendorId}-${usb.productId}-${usb.busNumber}-${usb.deviceAddress}-${index}`} className={selectedDiagnosticUid === usb.deviceUid ? 'rounded border border-cyan-700 bg-cyan-950/20 p-3' : 'rounded border border-slate-800 bg-slate-950/70 p-3'}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-sm font-medium text-white">{usb.productName || usb.manufacturer || usb.platformHint}</div>
                          <button
                            type="button"
                            onClick={() => { setSelectedDiagnosticUid(usb.deviceUid); setCableDoctor(null); }}
                            className={selectedDiagnosticUid === usb.deviceUid ? 'rounded border border-cyan-700 px-2 py-1 text-[10px] font-semibold text-cyan-300' : 'rounded border border-slate-700 px-2 py-1 text-[10px] text-slate-400'}
                          >
                            {selectedDiagnosticUid === usb.deviceUid ? 'Cable target' : 'Test this device'}
                          </button>
                        </div>
                        <div className="mt-1 text-xs text-cyan-300">{usb.platformHint} · {usb.mode}</div>
                        <div className="mt-1 font-mono text-[11px] text-slate-500">
                          {hex(usb.vendorId)}:{hex(usb.productId)} · {usb.speed} · bus {usb.busNumber} · addr {usb.deviceAddress}
                        </div>
                        <div className="mt-1 break-all text-[10px] text-slate-600">
                          {usb.serialNumber || 'no descriptor serial'} · {usb.evidenceSource}
                        </div>
                      </div>
                    )) : (
                      <div className="text-sm text-slate-500">No Android-class USB descriptor is visible.</div>
                    )}
                  </div>
                  {selectedDiagnosticUsb && (
                    <div className="mt-3">
                      <DeviceModeGuide
                        mode={selectedDiagnosticUsb.mode}
                        platformHint={selectedDiagnosticUsb.platformHint}
                        manufacturer={selectedDiagnosticUsb.manufacturer}
                        productName={selectedDiagnosticUsb.productName}
                      />
                    </div>
                  )}
                </div>

                <div className="mt-4 grid gap-4 xl:grid-cols-2">
                  <div className="rounded border border-slate-800 bg-slate-950/50 p-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Verified device profile</h3>
                    <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                      <span className="text-slate-500">Device</span>
                      <span className="text-white">{[diagnostic.device.manufacturer, diagnostic.device.model].filter(Boolean).join(' ') || 'Unavailable'}</span>
                      <span className="text-slate-500">Serial</span>
                      <span className="break-all font-mono text-xs text-white">{diagnostic.device.serial || 'Unavailable'}</span>
                      <span className="text-slate-500">Android</span>
                      <span className="text-white">{diagnostic.device.androidVersion || 'Unavailable'}{diagnostic.device.sdk ? ` · SDK ${diagnostic.device.sdk}` : ''}</span>
                      <span className="text-slate-500">Security patch</span>
                      <span className="text-white">{diagnostic.device.securityPatch || 'Unavailable'}</span>
                      <span className="text-slate-500">Bootloader</span>
                      <span className="break-all text-white">{diagnostic.device.bootloader || 'Unavailable'}</span>
                      <span className="text-slate-500">Verified boot</span>
                      <span className="text-white">{diagnostic.device.verifiedBootState || 'Unavailable'}</span>
                      <span className="text-slate-500">Battery</span>
                      <span className="text-white">{diagnostic.device.batterySummary || 'Unavailable'}</span>
                    </div>
                  </div>

                  <div className="rounded border border-slate-800 bg-slate-950/50 p-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Findings</h3>
                    <div className="mt-3 space-y-2">
                      {diagnostic.findings.length === 0 ? (
                        <div className="text-sm text-slate-500">No diagnostic findings were produced.</div>
                      ) : diagnostic.findings.map((finding) => (
                        <div key={finding.id} className="rounded border border-slate-800 p-3">
                          <div className={
                            finding.severity === 'ok'
                              ? 'text-sm font-medium text-emerald-300'
                              : finding.severity === 'warning'
                                ? 'text-sm font-medium text-amber-300'
                                : 'text-sm font-medium text-red-300'
                          }>
                            {finding.title}
                          </div>
                          <div className="mt-1 text-xs text-slate-400">{finding.detail}</div>
                          {finding.recommendation && (
                            <div className="mt-2 text-xs text-cyan-300">{finding.recommendation}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="mt-4 rounded border border-cyan-900/60 bg-cyan-950/10 p-4">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-cyan-500">Best next action</div>
                  <div className="mt-1 text-sm font-semibold text-white">{selectedNextAction.label}</div>
                  <div className="mt-1 max-w-3xl text-xs leading-5 text-slate-400">{selectedNextAction.detail}</div>
                  <button
                    type="button"
                    onClick={() => void runSelectedNextAction()}
                    disabled={selectedNextAction.kind === 'none' || cableDoctorBusy}
                    className="mt-3 rounded border border-cyan-800 bg-cyan-950/30 px-3 py-2 text-xs font-semibold text-cyan-300 disabled:opacity-40"
                  >
                    {selectedNextAction.label}
                  </button>
                </div>

                <div className="mt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Selected-device workflows</div>
                    {selectedDiagnosticUsb && (
                      <div className="max-w-[420px] truncate font-mono text-[10px] text-cyan-500" title={selectedDiagnosticUsb.deviceUid}>
                        {selectedDiagnosticUsb.deviceUid}
                      </div>
                    )}
                  </div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {selectedDeviceActions.length ? selectedDeviceActions.map((action) => (
                      <div
                        key={action.id}
                        className={action.ready
                          ? 'rounded border border-emerald-900/60 bg-emerald-950/20 p-3'
                          : 'rounded border border-slate-800 bg-slate-950/60 p-3'}
                      >
                        <div className={action.ready ? 'text-xs font-semibold text-emerald-300' : 'text-xs font-semibold text-slate-500'}>
                          {action.ready ? 'READY' : 'NOT PROVEN'} · {action.label}
                        </div>
                        <div className="mt-1 text-[11px] leading-5 text-slate-400">{action.reason}</div>
                      </div>
                    )) : (
                      <div className="text-xs text-slate-500">
                        Select a detected USB device above to scope workflows to that target.
                      </div>
                    )}
                  </div>
                </div>

                <details className="mt-4 rounded border border-slate-800 bg-slate-950/40 p-3">
                  <summary className="cursor-pointer text-xs font-medium text-slate-300">Evidence and blocked workflows</summary>
                  <div className="mt-3 space-y-1 font-mono text-[11px] text-slate-500">
                    {diagnostic.evidence.map((item, index) => (
                      <div key={`${item.source}-${index}`}>{item.source}: {item.detail}</div>
                    ))}
                    {diagnostic.blockedWorkflows.map((item) => (
                      <div key={item}>blocked: {item}</div>
                    ))}
                  </div>
                </details>
              </>
            )}
          </section>

          <FeatureGate
            requiredCommand="bootforge_recovery_scan"
            registeredCommands={registeredCommands}
            manifestFailed={manifestError !== null}
            fallbackMessage="Recovery planning is unavailable in this build. Detection and read-only diagnostics remain available."
          >
          <section id="safe-repair-workflows" className="mb-4 rounded-lg border border-orange-900/60 bg-orange-950/10 p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-white">3. Choose a safe repair workflow</h2>
                <p className="mt-1 max-w-3xl text-sm text-slate-400">
                  Safe recovery is enabled for live hardware detection, artifact inspection, payload hashing, dry-run planning,
                  audited job preparation, identity revalidation, and qualification evidence. Destructive writes remain locked
                  until the exact executor/device combination passes physical qualification.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border border-emerald-800 bg-emerald-950/40 px-2 py-1 text-xs font-semibold text-emerald-300">
                  ENABLED
                </span>
                <span className="rounded border border-amber-900 bg-amber-950/50 px-2 py-1 text-xs text-amber-300">
                  WRITE GATE LOCKED
                </span>
              </div>
            </div>

            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              <div className="rounded border border-slate-800 bg-slate-950/60 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Recovery-mode hardware</h3>
                  <span className="text-xs text-slate-600">{recoveryCandidates.length} detected</span>
                </div>
                {recoveryCandidates.length === 0 ? (
                  <div className="mt-3 text-sm text-slate-500">
                    No Qualcomm EDL or MediaTek Download/Preloader device is connected. Planning can still inspect artifacts offline.
                  </div>
                ) : (
                  <div className="mt-3 space-y-2">
                    {recoveryCandidates.map((candidate) => (
                      <button
                        key={candidate.deviceUid}
                        type="button"
                        onClick={() => {
                          setSelectedRecoveryUid(candidate.deviceUid);
                          setRecoveryKind(candidate.workflow);
                          setRecoveryArtifacts([]);
                          setRecoveryPlan(null);
                          setRecoveryJob(null);
                          setRecoveryEvidencePath(null);
                          setRecoveryCertificatePath(null);
                          setRecoveryCertificateReview(null);
                        }}
                        className={`w-full rounded border p-3 text-left ${
                          selectedRecoveryUid === candidate.deviceUid
                            ? 'border-orange-600 bg-orange-950/30'
                            : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-white">{candidate.productName || candidate.detectedMode}</span>
                          <span className="font-mono text-[11px] text-orange-300">{candidate.workflow}</span>
                        </div>
                        <div className="mt-1 text-xs text-slate-500">
                          {candidate.detectedMode} · {hex(candidate.vendorId)}:{hex(candidate.productId)}
                        </div>
                        <div className="mt-1 truncate font-mono text-[10px] text-slate-600">{candidate.deviceUid}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded border border-slate-800 bg-slate-950/60 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Recovery lane</h3>
                {selectedRecoveryCandidate ? (
                  <div className="mt-3 rounded border border-orange-900/60 bg-orange-950/20 p-3">
                    <div className="text-xs font-semibold text-orange-200">
                      Lane locked to detected hardware: {selectedRecoveryCandidate.workflow === 'qualcomm-edl' ? 'Qualcomm EDL' : 'MediaTek Download'}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      Live hardware controls the recovery protocol. Switch devices above to change lanes.
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="mt-2 text-[11px] text-slate-500">
                      Manual lane selection is available only for offline artifact inspection.
                    </div>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRecoveryKind('qualcomm-edl');
                          setRecoveryArtifacts([]);
                          setRecoveryPlan(null);
                          setRecoveryJob(null);
                        }}
                        className={`rounded border px-3 py-2 text-left text-xs ${
                          recoveryKind === 'qualcomm-edl'
                            ? 'border-orange-600 bg-orange-950/30 text-orange-200'
                            : 'border-slate-700 text-slate-300 hover:bg-slate-900'
                        }`}
                      >
                        <div className="font-semibold">Qualcomm EDL</div>
                        <div className="mt-1 text-[11px] text-slate-500">Authenticated Sahara / Firehose repair</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRecoveryKind('mediatek-download');
                          setRecoveryArtifacts([]);
                          setRecoveryPlan(null);
                          setRecoveryJob(null);
                        }}
                        className={`rounded border px-3 py-2 text-left text-xs ${
                          recoveryKind === 'mediatek-download'
                            ? 'border-orange-600 bg-orange-950/30 text-orange-200'
                            : 'border-slate-700 text-slate-300 hover:bg-slate-900'
                        }`}
                      >
                        <div className="font-semibold">MediaTek Download</div>
                        <div className="mt-1 text-[11px] text-slate-500">Preloader / BROM + legitimate DA/auth path</div>
                      </button>
                    </div>
                  </>
                )}

                <div className="mt-4 rounded border border-emerald-900/50 bg-emerald-950/10 p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-400">Verified firmware handoff</div>
                  <div className="mt-1 text-xs leading-5 text-slate-400">
                    Use a package that already passed provenance, exact model/board/SKU binding, chipset consistency, completeness, and SHA-256 verification.
                  </div>

                  <div className="mt-3 rounded border border-cyan-900/40 bg-black/20 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-cyan-400">Exact device firmware identity</div>
                        <div className="mt-1 text-[10px] leading-4 text-slate-500">
                          Firmware stays hidden until model, board, and SKU are locked for this device. Capture from authorized ADB before changing modes when possible.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void captureRecoveryIdentityFromAdb()}
                        disabled={!adbSelectedSerial || recoveryBusy}
                        className="rounded border border-cyan-800 px-2 py-1 text-[10px] font-semibold text-cyan-300 disabled:opacity-40 hover:bg-cyan-950/30"
                      >
                        Fill from authorized ADB
                      </button>
                    </div>

                    <div className="mt-2 grid gap-2 md:grid-cols-3">
                      <input
                        value={recoveryIdentityDraft.model}
                        onChange={(event) => {
                          setRecoveryIdentityDraft((current) => ({ ...current, model: event.target.value }));
                          setLockedRecoveryIdentity(null);
                        }}
                        placeholder="Exact model"
                        className="rounded border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white"
                      />
                      <input
                        value={recoveryIdentityDraft.board}
                        onChange={(event) => {
                          setRecoveryIdentityDraft((current) => ({ ...current, board: event.target.value }));
                          setLockedRecoveryIdentity(null);
                        }}
                        placeholder="Exact board"
                        className="rounded border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white"
                      />
                      <input
                        value={recoveryIdentityDraft.sku}
                        onChange={(event) => {
                          setRecoveryIdentityDraft((current) => ({ ...current, sku: event.target.value }));
                          setLockedRecoveryIdentity(null);
                        }}
                        placeholder="Exact SKU / device code"
                        className="rounded border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white"
                      />
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={lockRecoveryIdentity}
                        disabled={recoveryBusy}
                        className="rounded bg-cyan-800 px-3 py-1.5 text-[10px] font-semibold text-white disabled:opacity-40 hover:bg-cyan-700"
                      >
                        Set planning identity
                      </button>
                      <span className={lockedRecoveryIdentity?.trustedForWrite ? 'text-[10px] text-emerald-300' : 'text-[10px] text-amber-300'}>
                        {lockedRecoveryIdentity
                          ? lockedRecoveryIdentity.trustedForWrite
                            ? `WRITE-QUALIFIED · ${lockedRecoveryIdentity.model} · ${lockedRecoveryIdentity.board} · ${lockedRecoveryIdentity.sku} · ${lockedRecoveryIdentity.source}`
                            : `PLANNING ONLY · ${lockedRecoveryIdentity.model} · ${lockedRecoveryIdentity.board} · ${lockedRecoveryIdentity.sku} · ${lockedRecoveryIdentity.source} · independently capture identity before write handoff`
                          : 'NOT LOCKED — verified firmware remains withheld'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 grid gap-2 lg:grid-cols-[1fr_auto]">
                    <select
                      value={selectedVerifiedBundle}
                      onChange={(event) => setSelectedVerifiedBundle(event.target.value)}
                      className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    >
                      <option value="">No verified package selected</option>
                      {laneVerifiedFirmwareBundles.map((bundle) => (
                          <option key={bundle.directory} value={bundle.directory}>
                            {bundle.model || 'unknown model'} · {bundle.board || 'unknown board'} · {bundle.sku || 'unknown SKU'} · {bundle.packageFingerprint ? bundle.packageFingerprint.slice(0, 12) + '…' : 'no fingerprint'} · {bundle.directory}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => void applyVerifiedFirmwareBundle()}
                      disabled={
                        recoveryBusy ||
                        !selectedVerifiedBundle ||
                        !laneVerifiedFirmwareBundles.some((bundle) => bundle.directory === selectedVerifiedBundle)
                      }
                      className="rounded bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40 hover:bg-emerald-600"
                    >
                      {recoveryBusy ? 'Verifying package…' : 'Use verified package'}
                    </button>
                  </div>
                  <div className="mt-2 text-[11px] leading-5 text-emerald-200/80">
                    The backend rescans this package before handoff. If provenance, hashes, package contents, or readiness changed, planning stops instead of using stale UI state.
                  </div>
                  {selectedVerifiedBundle && (() => {
                    const selectedBundle = laneVerifiedFirmwareBundles.find((bundle) => bundle.directory === selectedVerifiedBundle);
                    return selectedBundle ? (
                      <div className="mt-2 rounded border border-emerald-900/40 bg-black/20 p-2 text-[10px] leading-4 text-slate-500">
                        <span className="font-semibold text-slate-300">Selected package fingerprint:</span>{' '}
                        <span className="break-all font-mono">{selectedBundle.packageFingerprint || 'unavailable — rescan/rebuild provenance before relying on this package'}</span>
                      </div>
                    ) : null;
                  })()}
                  <div className="mt-1 text-[10px] leading-4 text-slate-500">
                    Active lane requires {expectedRecoveryVendor}. Switching recovery lanes automatically clears or replaces any package from the other vendor.
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void autoDiscoverRecoveryArtifacts()}
                    disabled={recoveryBusy || !nativeRuntime}
                    className="rounded bg-slate-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-40 hover:bg-slate-600"
                  >
                    {recoveryBusy ? 'Searching artifacts…' : 'Find artifacts & inspect'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void inspectRecoveryPlan()}
                    disabled={recoveryBusy || !recoveryArtifacts.length}
                    className="rounded bg-orange-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-40 hover:bg-orange-600"
                  >
                    {recoveryBusy ? 'Inspecting…' : 'Inspect recovery plan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void prepareSelectedRecoveryJob()}
                    disabled={recoveryBusy || !recoveryArtifacts.length || !selectedRecoveryUid}
                    className="rounded border border-cyan-800 px-3 py-2 text-xs font-medium text-cyan-300 disabled:opacity-40 hover:bg-cyan-950/40"
                  >
                    Prepare audited job
                  </button>
                </div>

                {recoveryArtifacts.length > 0 && (
                  <div className="mt-3 rounded border border-slate-800 bg-black/20 p-3">
                    <div className="text-[10px] uppercase tracking-wide text-slate-600">Selected artifacts</div>
                    <div className="mt-2 space-y-1">
                      {recoveryArtifacts.map((path) => (
                        <div key={path} className="truncate font-mono text-[11px] text-slate-400" title={path}>
                          {path.split(/[\\/]/).pop() || path}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {recoveryPlan && (
              <div className="mt-4 rounded border border-slate-800 bg-slate-950/60 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-wide text-slate-600">Plan</div>
                    <div className="mt-1 font-mono text-sm text-white">{recoveryPlan.protocol}</div>
                    <div className="mt-1 text-xs text-slate-500">Required mode: {recoveryPlan.modeRequired}</div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <span className={recoveryPlan.prerequisitesMet ? 'rounded bg-emerald-950 px-2 py-1 text-xs text-emerald-300' : 'rounded bg-amber-950 px-2 py-1 text-xs text-amber-300'}>
                      {recoveryPlan.prerequisitesMet ? 'prerequisites met' : 'prerequisites missing'}
                    </span>
                    {recoveryPlan.destructive && (
                      <span className="rounded bg-red-950 px-2 py-1 text-xs text-red-300">destructive</span>
                    )}
                    {recoveryPlan.requiresVendorAuthentication && (
                      <span className="rounded bg-violet-950 px-2 py-1 text-xs text-violet-300">vendor auth required</span>
                    )}
                  </div>
                </div>

                {recoveryPlan.missingPrerequisites.length > 0 && (
                  <div className="mt-3 rounded border border-amber-900/60 bg-amber-950/20 p-3 text-xs text-amber-200">
                    Missing: {recoveryPlan.missingPrerequisites.join(' · ')}
                  </div>
                )}

                <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                  {recoveryPlan.artifacts.map((artifact) => (
                    <div key={artifact.path} className="rounded border border-slate-800 bg-slate-950 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs text-white">{artifact.role}</span>
                        <span className={artifact.structurallyValid ? 'text-[10px] text-emerald-400' : 'text-[10px] text-red-400'}>
                          {artifact.structurallyValid ? 'valid structure' : 'invalid structure'}
                        </span>
                      </div>
                      <div className="mt-1 truncate text-[11px] text-slate-500" title={artifact.path}>
                        {artifact.path.split(/[\\/]/).pop() || artifact.path}
                      </div>
                      <div className="mt-1 text-[10px] text-slate-600">{formatBytes(artifact.size)}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {recoveryJob && (
              <div className="mt-4 rounded border border-cyan-900/70 bg-cyan-950/10 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-wide text-cyan-700">Audited recovery job</div>
                    <div className="mt-1 font-mono text-sm text-cyan-200">{recoveryJob.protocol}</div>
                    <div className="mt-1 break-all font-mono text-[10px] text-slate-600" title={recoveryJob.jobFingerprint}>
                      job {recoveryJob.jobFingerprint}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      {recoveryJob.operations.length} normalized partition operation(s) · {recoveryJob.artifactDigests.length} layout/service artifact(s) · {recoveryJob.payloadDigests.length} hashed payload(s)
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void revalidateSelectedRecoveryJob()}
                      disabled={recoveryBusy}
                      className="rounded border border-cyan-800 px-2.5 py-1 text-xs font-medium text-cyan-300 disabled:opacity-40 hover:bg-cyan-950/40"
                    >
                      {recoveryBusy ? 'Revalidating…' : recoveryJob.identityRevalidated ? 'Revalidate hardware again' : 'Revalidate hardware'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void exportSelectedRecoveryEvidence()}
                      disabled={recoveryBusy}
                      className="rounded border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-300 disabled:opacity-40 hover:bg-slate-900"
                    >
                      Export evidence receipt
                    </button>
                    <button
                      type="button"
                      onClick={() => void exportSelectedRecoveryCertificate()}
                      disabled={recoveryBusy}
                      className="rounded border border-cyan-800 px-2.5 py-1 text-xs font-medium text-cyan-300 disabled:opacity-40 hover:bg-cyan-950/40"
                    >
                      Export readiness certificate
                    </button>
                    <button
                      type="button"
                      onClick={() => void reviewSelectedRecoveryCertificate()}
                      disabled={recoveryBusy}
                      className="rounded border border-violet-800 px-2.5 py-1 text-xs font-medium text-violet-300 disabled:opacity-40 hover:bg-violet-950/40"
                    >
                      Review readiness certificate
                    </button>
                    <span className={recoveryJob.executorQualified ? 'rounded bg-emerald-950 px-2 py-1 text-xs text-emerald-300' : 'rounded bg-amber-950 px-2 py-1 text-xs text-amber-300'}>
                      {recoveryJob.executorQualified ? 'executor qualified' : 'executor not yet physically qualified'}
                    </span>
                  </div>
                </div>

                {recoveryEvidencePath && (
                  <div className="mt-3 rounded border border-emerald-900/60 bg-emerald-950/20 p-3 text-xs text-emerald-300">
                    Evidence receipt saved: <span className="font-mono">{recoveryEvidencePath}</span>
                  </div>
                )}
                {recoveryCertificatePath && (
                  <div className="mt-3 rounded border border-cyan-900/60 bg-cyan-950/20 p-3 text-xs text-cyan-300">
                    Readiness certificate saved: <span className="font-mono">{recoveryCertificatePath}</span>
                    <div className="mt-1 text-[11px] text-slate-400">
                      Certificate is evidence only and does not grant destructive execution authority.
                    </div>
                  </div>
                )}
                {recoveryCertificateReview && (
                  <div className={recoveryCertificateReview.safeToReview
                    ? 'mt-3 rounded border border-emerald-900/60 bg-emerald-950/20 p-3 text-xs text-emerald-300'
                    : 'mt-3 rounded border border-rose-900/60 bg-rose-950/20 p-3 text-xs text-rose-300'}>
                    <div className="font-semibold">
                      {recoveryCertificateReview.safeToReview
                        ? `VERIFIED EVIDENCE · ${recoveryCertificateReview.readinessStatus || 'unknown'}`
                        : 'CERTIFICATE BLOCKED'}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400">
                      Fingerprint {recoveryCertificateReview.fingerprintValid ? 'verified' : 'failed'} · job binding {recoveryCertificateReview.jobMatchesExpected ? 'matched' : 'mismatch'} · gate matrix {recoveryCertificateReview.semanticConsistencyValid ? 'consistent' : 'inconsistent'}
                    </div>
                    {!!recoveryCertificateReview.blockers.length && (
                      <div className="mt-2 space-y-1 text-[11px]">
                        {recoveryCertificateReview.blockers.map((blocker) => <div key={blocker}>{blocker}</div>)}
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-6">
                  {[
                    ['Artifacts + payloads hashed', recoveryJob.artifactDigests.length > 0 && recoveryJob.payloadDigests.length > 0],
                    ['Payload integrity', recoveryJob.integrityChecksPassed],
                    ['Partition map normalized', recoveryJob.operations.length > 0],
                    ['Prerequisites met', recoveryJob.prerequisitesMet],
                    ['Hardware identity revalidated', recoveryJob.identityRevalidated],
                    ['Executor physically qualified', recoveryJob.executorQualified],
                  ].map(([label, ok]) => (
                    <div key={String(label)} className="rounded border border-slate-800 bg-slate-950/70 p-3">
                      <div className="text-[10px] uppercase tracking-wide text-slate-600">{label}</div>
                      <div className={ok ? 'mt-1 text-xs font-semibold text-emerald-300' : 'mt-1 text-xs font-semibold text-amber-300'}>
                        {ok ? 'PASS' : 'BLOCKED'}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-3 grid gap-2 lg:grid-cols-2">
                  <div className="rounded border border-slate-800 bg-slate-950/70 p-3">
                    <div className="text-[10px] uppercase tracking-wide text-slate-600">Frozen device identity</div>
                    <div className="mt-2 font-mono text-[11px] text-slate-300">{recoveryJob.identity.deviceUid}</div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      {recoveryJob.identity.mode} · {hex(recoveryJob.identity.vendorId)}:{hex(recoveryJob.identity.productId)}
                    </div>
                  </div>
                  <div className="rounded border border-slate-800 bg-slate-950/70 p-3">
                    <div className="text-[10px] uppercase tracking-wide text-slate-600">Execution blockers</div>
                    <div className="mt-2 space-y-1 text-xs text-amber-300">
                      {recoveryJob.blockers.length ? recoveryJob.blockers.map((blocker) => <div key={blocker}>{blocker}</div>) : <div className="text-emerald-300">No blockers.</div>}
                    </div>
                    {recoveryJob.integrityFindings.length > 0 && (
                      <div className="mt-3 rounded border border-rose-900/50 bg-rose-950/20 p-2 text-[11px] leading-5 text-rose-200">
                        <div className="font-semibold">Layout or payload integrity failed</div>
                        <div className="mt-1 space-y-1">
                          {recoveryJob.integrityFindings.map((finding) => <div key={finding}>{finding}</div>)}
                        </div>
                        <div className="mt-2 text-rose-200/80">
                          Next step: stop this job, return to the authoritative package, and verify the rawprogram/scatter file belongs to the exact model, board, SKU, storage type, and build. Re-import and regenerate provenance if the package changes. Do not edit partition addresses, storage regions, LUN numbers, or payload sizes merely to make the check pass.
                        </div>
                      </div>
                    )}
                    {!!recoveryJob.highRiskPartitions.length && (
                      <div className="mt-3 text-[11px] text-amber-200">
                        High-risk partitions: <span className="font-mono">{recoveryJob.highRiskPartitions.join(', ')}</span>
                      </div>
                    )}
                  </div>
                </div>

                <details className="mt-3 rounded border border-slate-800 bg-slate-950/50 p-3">
                  <summary className="cursor-pointer text-xs text-slate-300">Artifact/payload hashes and normalized partition operations</summary>
                  <div className="mt-3 space-y-2">
                    {recoveryJob.artifactDigests.map((artifact) => (
                      <div key={artifact.path} className="font-mono text-[10px] text-slate-500">
                        <div>{artifact.role}: {artifact.sha256}</div>
                        <div className="truncate" title={artifact.path}>{artifact.path}</div>
                      </div>
                    ))}
                    {recoveryJob.payloadDigests.map((payload) => (
                      <div key={'payload-' + payload.path} className="rounded border border-slate-800 bg-black/20 p-2 font-mono text-[10px] text-slate-500">
                        <div className="text-cyan-400">payload: {payload.sha256}</div>
                        <div className="mt-1">{formatBytes(payload.size)}</div>
                        <div className="truncate" title={payload.path}>{payload.path}</div>
                      </div>
                    ))}
                    <div className="mt-3 max-h-48 overflow-auto rounded border border-slate-800">
                      {recoveryJob.operations.map((operation, index) => (
                        <div key={`${operation.filename}-${index}`} className="border-b border-slate-800 px-3 py-2 text-[11px] last:border-b-0">
                          <span className="font-mono text-slate-200">{operation.partitionName || 'unnamed'}</span>
                          <span className="ml-2 text-slate-500">{operation.filename}</span>
                          {operation.length != null && <span className="ml-2 text-slate-600">{formatBytes(operation.length)}</span>}
                          {operation.sourceOffset != null && operation.sourceOffset > 0 && (
                            <span className="ml-2 text-amber-500">payload offset {formatBytes(operation.sourceOffset)}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </details>
              </div>
            )}

            <div className="mt-4 rounded border border-slate-800 bg-slate-950/40 p-3 text-xs leading-5 text-slate-500">
              BobFWTools accepts legitimate vendor recovery paths only. Auth bypasses, BootROM exploits, arbitrary unsigned loaders,
              FRP/security bypasses, and equivalent lock circumvention are not execution paths in this engine.
            </div>
          </section>
          </FeatureGate>

          <section id="package-manager" tabIndex={-1} className="mb-4 rounded-lg border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-white">ADB App Manager</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Manage third-party packages on the selected authorized device. Package actions are validated and allowlisted.
                </p>
              </div>
              <button
                type="button"
                disabled={transferBusy || !adbDevices.find((device) => device.serial === adbSelectedSerial)?.authorized}
                onClick={() => void refreshPackages()}
                className="rounded bg-slate-700 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40 hover:bg-slate-600"
              >
                Load apps
              </button>
            </div>

            {adbPackages.length > 0 && (
              <>
                <div className="mt-3">
                  <input
                    value={packageQuery}
                    onChange={(event) => setPackageQuery(event.target.value)}
                    placeholder="Search package names…"
                    className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-cyan-600"
                  />
                </div>
                <div className="mt-3 max-h-80 overflow-y-auto rounded border border-slate-800">
                  {filteredPackages.map((pkg) => (
                    <div key={pkg.packageName} className="flex flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-950/50 px-3 py-2 last:border-b-0">
                      <div className="min-w-0 flex-1 break-all font-mono text-xs text-slate-200">{pkg.packageName}</div>
                      <button
                        type="button"
                        disabled={!!packageBusy}
                        onClick={() => void packageAction(pkg.packageName, 'enable')}
                        className="rounded border border-slate-700 px-2 py-1 text-[11px] text-emerald-300 disabled:opacity-40 hover:bg-slate-800"
                      >
                        Enable
                      </button>
                      <button
                        type="button"
                        disabled={!!packageBusy}
                        onClick={() => void packageAction(pkg.packageName, 'disable-user')}
                        className="rounded border border-slate-700 px-2 py-1 text-[11px] text-amber-300 disabled:opacity-40 hover:bg-slate-800"
                      >
                        Disable
                      </button>
                      <button
                        type="button"
                        disabled={!!packageBusy}
                        onClick={() => void packageAction(pkg.packageName, 'clear-data')}
                        className="rounded border border-slate-700 px-2 py-1 text-[11px] text-orange-300 disabled:opacity-40 hover:bg-slate-800"
                      >
                        Clear data
                      </button>
                      <button
                        type="button"
                        disabled={!!packageBusy}
                        onClick={() => void packageAction(pkg.packageName, 'uninstall-user')}
                        className="rounded border border-red-900 px-2 py-1 text-[11px] text-red-300 disabled:opacity-40 hover:bg-red-950/40"
                      >
                        Uninstall user
                      </button>
                    </div>
                  ))}
                </div>
                <div className="mt-2 text-xs text-slate-600">
                  {filteredPackages.length} of {adbPackages.length} user-installed packages shown.
                </div>
              </>
            )}
          </section>

          <section id="audit-jobs" tabIndex={-1} className="mb-4 rounded-lg border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-white">Recent one-click jobs</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Audited workflow runs with truthful completion state and evidence.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void refreshJobs()}
                className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
              >
                Refresh jobs
              </button>
            </div>
            <div className="mt-3 space-y-2">
              {workflowJobs.length === 0 ? (
                <div className="rounded border border-slate-800 bg-slate-950/50 p-3 text-sm text-slate-500">
                  No audited one-click jobs have run in this app session yet.
                </div>
              ) : workflowJobs.slice(0, 8).map((job) => (
                <div key={job.id} className="rounded border border-slate-800 bg-slate-950/50 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs text-white">{job.workflowId}</span>
                      <span className="ml-2 font-mono text-[10px] text-slate-600">{job.id}</span>
                    </div>
                    <span className={
                      job.state === 'completed'
                        ? 'text-xs text-emerald-300'
                        : job.state === 'accepted'
                          ? 'text-xs text-cyan-300'
                          : job.state === 'failed'
                            ? 'text-xs text-red-300'
                            : 'text-xs text-amber-300'
                    }>
                      {job.state}{job.verified ? ' · verified' : ''}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-400">{job.summary}</div>
                  {job.retryOf && (
                    <div className="mt-1 font-mono text-[10px] text-slate-600">retry of {job.retryOf}</div>
                  )}
                  <div className="mt-2 flex items-center gap-2">
                    {job.state === 'failed' && (
                      <button
                        type="button"
                        disabled={transferBusy}
                        onClick={() => void retryJob(job.id)}
                        className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 disabled:opacity-40 hover:bg-slate-800"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                  {job.evidence.length > 0 && (
                    <div className="mt-2 break-all font-mono text-[10px] text-slate-600">{job.evidence.join(' · ')}</div>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section id="media-transfer" tabIndex={-1} className="rounded-lg border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-white">Media Transfer Protocol</h2>
                <p className="mt-1 max-w-2xl text-sm text-slate-400">
                  Real Android file access. USB debugging is not required. Unlock the phone and choose File transfer
                  or Android Auto when Android asks what the USB connection should do.
                </p>
              </div>
              <span className={`rounded px-2 py-1 text-xs font-medium ${
                mtpObservation === 'connected' ? 'bg-emerald-950 text-emerald-300' : 'bg-slate-800 text-slate-400'
              }`}>
                {describeMtpObservation(mtpObservation)}
              </span>
            </div>

            {mtpProbeError && <p role="alert" className="mt-3 text-sm text-red-300">{mtpProbeError}</p>}
            {!mtp || (mtpObservation !== 'connected' && mtpObservation !== 'scanning') ? (
              <div className="mt-5 rounded border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-400">
                File actions require a completed observation of an active MTP target. If your phone is connected, check its USB file-transfer setting and retry the scan.
              </div>
            ) : (
              <>
                {mtpObservation === 'scanning' && <p role="status" className="mt-3 text-xs text-slate-500">Showing the last observed target while checking the connection. File actions are locked until the refresh completes.</p>}
                <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
                    <div className="text-[11px] uppercase text-slate-600">Manufacturer</div>
                    <div className="mt-1 text-sm text-white">{mtp.manufacturer || 'Unavailable'}</div>
                  </div>
                  <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
                    <div className="text-[11px] uppercase text-slate-600">Model</div>
                    <div className="mt-1 text-sm text-white">{mtp.model || 'Unavailable'}</div>
                  </div>
                  <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
                    <div className="text-[11px] uppercase text-slate-600">Family</div>
                    <div className="mt-1 text-sm text-white">{mtp.deviceFamily}</div>
                  </div>
                  <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
                    <div className="text-[11px] uppercase text-slate-600">Evidence</div>
                    <div className="mt-1 break-all text-xs text-cyan-300">{mtp.evidenceSource}</div>
                  </div>
                </div>

                <div className="mt-5">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Storage</h3>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {mtp.storages.map((storage, index) => (
                      <button
                        type="button"
                        key={`${storage.description}-${index}`}
                        onClick={() => void openStorage(index)}
                        disabled={transferBusy || refreshing || !hasCommand('mtp_list_directory')}
                        className={`rounded border px-3 py-2 text-left text-sm disabled:opacity-50 ${
                          index === storageIndex
                            ? 'border-orange-500 bg-orange-950/20'
                            : 'border-slate-700 bg-slate-950 hover:border-slate-600'
                        }`}
                      >
                        <div className="font-medium text-white">{storage.description || `Storage ${index + 1}`}</div>
                        <div className="text-xs text-slate-500">{formatBytes(storage.freeSpaceBytes)} free</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-5 rounded border border-slate-800 bg-slate-950/40 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium text-white">Current Android folder</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1 text-xs">
                        <button
                          type="button"
                          disabled={transferBusy || refreshing || !hasCommand('mtp_list_directory')}
                          onClick={() => void openMtpFolder([])}
                          className="rounded px-1.5 py-0.5 text-cyan-300 hover:bg-slate-800 disabled:opacity-50"
                        >
                          root
                        </button>
                        {mtpPath.map((segment, index) => (
                          <span key={`${segment}-${index}`} className="flex items-center gap-1">
                            <span className="text-slate-600">/</span>
                            <button
                              type="button"
                              disabled={transferBusy || refreshing || !hasCommand('mtp_list_directory')}
                              onClick={() => void openMtpFolder(mtpPath.slice(0, index + 1))}
                              className="rounded px-1.5 py-0.5 text-cyan-300 hover:bg-slate-800 disabled:opacity-50"
                            >
                              {segment}
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void uploadFile()}
                      disabled={transferBusy || refreshing || mtpFolderState !== 'ready' || !hasCommand('mtp_upload_path')}
                      className="rounded bg-cyan-700 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50 hover:bg-cyan-600"
                    >
                      Upload Mac file here
                    </button>
                  </div>
                </div>

                <div className="mt-5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Folder contents
                    </h3>
                    <span className="text-xs text-slate-600">{mtpFolderState === 'ready' ? `${mtpObjects.length} objects` : 'Listing not verified'}</span>
                  </div>
                  <div className="mt-2 overflow-hidden rounded border border-slate-800">
                    {mtpFolderState !== 'ready' ? (
                      <div role="status" className="bg-slate-950/60 p-4 text-sm text-slate-500">
                        {mtpFolderState === 'loading' ? 'Reading folder contents…' : mtpFolderState === 'failed' ? 'Folder contents unverified: ' + (mtpFolderError || 'Listing failed.') : 'Folder listing unavailable.'}
                      </div>
                    ) : mtpObjects.length === 0 ? (
                      <div className="bg-slate-950/60 p-4 text-sm text-slate-500">
                        No visible objects in the last completed folder listing.
                      </div>
                    ) : (
                      <ul className="divide-y divide-slate-800 bg-slate-950/60">
                        {mtpObjects.map((object) => (
                          <li key={object.path.join('/')} className="flex items-center gap-3 px-3 py-2">
                            <span className="w-12 text-[11px] uppercase text-slate-600">
                              {object.isFolder ? 'Folder' : 'File'}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-sm text-slate-200">
                              {object.filename || 'Unnamed object'}
                            </span>
                            {!object.isFolder && (
                              <span className="text-[11px] text-slate-600">{formatBytes(object.sizeBytes)}</span>
                            )}
                            {object.isFolder ? (
                              <button
                                type="button"
                                disabled={transferBusy || refreshing || !hasCommand('mtp_list_directory')}
                                onClick={() => void openMtpFolder(object.path)}
                                className="rounded border border-slate-700 px-2 py-1 text-xs text-cyan-300 disabled:opacity-50 hover:bg-slate-800"
                              >
                                Open
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={transferBusy || refreshing || mtpFolderState !== 'ready' || !hasCommand('mtp_download_path')}
                                onClick={() => void downloadFile(object)}
                                className="rounded border border-slate-700 px-2 py-1 text-xs text-slate-300 disabled:opacity-50 hover:bg-slate-800"
                              >
                                Download to Mac
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="mt-5">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Negotiated MTP capabilities
                  </h3>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {mtp.capabilities.map((capability) => (
                      <span key={capability} className="rounded bg-slate-800 px-2 py-1 text-xs text-slate-300">
                        {capability}
                      </span>
                    ))}
                  </div>
                </div>
              </>
            )}
          </section>

          <section id="capability-matrix" tabIndex={-1} className="mt-4 rounded-lg border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-white">Live workflow capability matrix</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Every workflow is enabled from current transport evidence, not device-brand assumptions.
                </p>
              </div>
              {capabilities && (
                <span className="text-xs text-slate-500">
                  USB {capabilities.usbDevicesSeen} · ADB {capabilities.adbDevicesSeen} · MTP {capabilities.mtpConnected ? 'yes' : 'no'}
                </span>
              )}
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {(capabilities?.workflows ?? []).map((workflow) => (
                <div
                  key={workflow.id}
                  className={`rounded border p-3 ${
                    workflow.enabled
                      ? 'border-emerald-900 bg-emerald-950/20'
                      : 'border-slate-800 bg-slate-950/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-mono text-xs text-white">{workflow.id}</div>
                    <span className={workflow.enabled ? 'text-xs text-emerald-400' : 'text-xs text-slate-600'}>
                      {workflow.enabled ? 'enabled' : 'unavailable'}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-400">{workflow.reason}</div>
                  {workflow.evidence.length > 0 && (
                    <div className="mt-2 break-all text-[10px] text-slate-600">
                      {workflow.evidence.join(' · ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section id="authorized-workflows" tabIndex={-1} className="mt-4 rounded-lg border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-white">Authorized ADB workflows</h2>
                <p className="mt-1 text-sm text-slate-400">
                  These actions run against the selected real ADB device. Unauthorized and offline devices remain
                  visible but cannot execute workflows.
                </p>
              </div>
              <span className="text-xs text-slate-500">{adbDevices.length} ADB device(s)</span>
            </div>

            {adbDevices.length === 0 ? (
              <div className="mt-4 rounded border border-slate-800 bg-slate-950/50 p-3 text-sm text-slate-500">
                No ADB interface detected. File transfer can still work over MTP without USB debugging.
              </div>
            ) : (
              <>
                <div className="mt-4 flex flex-wrap gap-2">
                  {adbDevices.map((device) => (
                    <button
                      key={device.serial}
                      type="button"
                      onClick={() => setAdbSelectedSerial(device.serial)}
                      className={`rounded border px-3 py-2 text-left text-xs ${
                        adbSelectedSerial === device.serial
                          ? 'border-cyan-500 bg-cyan-950/20'
                          : 'border-slate-700 bg-slate-950'
                      }`}
                    >
                      <div className="font-mono text-slate-200">{device.serial}</div>
                      <div className={device.authorized ? 'text-emerald-400' : 'text-amber-300'}>
                        {device.state}
                      </div>
                    </button>
                  ))}
                </div>

                <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  <button
                    type="button"
                    disabled={transferBusy}
                    onClick={() => void runOneClickAdb()}
                    className="rounded bg-cyan-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-40 hover:bg-cyan-600"
                  >
                    Prepare ADB
                  </button>
                  <button
                    type="button"
                    disabled={transferBusy || !adbDevices.find((device) => device.serial === adbSelectedSerial)?.authorized}
                    onClick={() => void runAdbBattery()}
                    className="rounded bg-slate-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-40 hover:bg-slate-600"
                  >
                    Battery info
                  </button>
                  <button
                    type="button"
                    disabled={transferBusy || !adbDevices.find((device) => device.serial === adbSelectedSerial)?.authorized}
                    onClick={() => void runAdbDeviceInfo()}
                    className="rounded bg-slate-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-40 hover:bg-slate-600"
                  >
                    Read live device info
                  </button>
                  <button
                    type="button"
                    disabled={
                      transferBusy ||
                      !adbDevices.find((device) => device.serial === adbSelectedSerial)?.authorized
                    }
                    onClick={() => void runAdbLogcat()}
                    className="rounded bg-slate-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-40 hover:bg-slate-600"
                  >
                    Capture logcat
                  </button>
                  <button
                    type="button"
                    disabled={transferBusy || !adbDevices.find((device) => device.serial === adbSelectedSerial)?.authorized}
                    onClick={() => void runAdbScreenshot()}
                    className="rounded bg-violet-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-40 hover:bg-violet-600"
                  >
                    Save screenshot
                  </button>
                  <button
                    type="button"
                    disabled={transferBusy || !adbDevices.find((device) => device.serial === adbSelectedSerial)?.authorized}
                    onClick={() => void runSimpleAdbAction('network')}
                    className="rounded bg-slate-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-40 hover:bg-slate-600"
                  >
                    Network settings
                  </button>
                  <button
                    type="button"
                    disabled={transferBusy || !adbDevices.find((device) => device.serial === adbSelectedSerial)?.authorized}
                    onClick={() => void runSimpleAdbAction('factory-reset-settings')}
                    className="rounded bg-amber-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-40 hover:bg-amber-600"
                  >
                    Factory reset settings
                  </button>
                  <button
                    type="button"
                    disabled={transferBusy || !adbDevices.find((device) => device.serial === adbSelectedSerial)?.authorized}
                    onClick={() => void runSimpleAdbAction('install-apk')}
                    className="rounded bg-slate-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-40 hover:bg-slate-600"
                  >
                    Install APK
                  </button>
                  <button
                    type="button"
                    disabled={transferBusy || !adbDevices.find((device) => device.serial === adbSelectedSerial)?.authorized}
                    onClick={() => void runSimpleAdbAction('reboot-normal')}
                    className="rounded bg-slate-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-40 hover:bg-slate-600"
                  >
                    Reboot
                  </button>
                  <button
                    type="button"
                    disabled={transferBusy || !adbDevices.find((device) => device.serial === adbSelectedSerial)?.authorized}
                    onClick={() => void runSimpleAdbAction('reboot-recovery')}
                    className="rounded bg-slate-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-40 hover:bg-slate-600"
                  >
                    Reboot recovery
                  </button>
                  <button
                    type="button"
                    disabled={transferBusy || !adbDevices.find((device) => device.serial === adbSelectedSerial)?.authorized}
                    onClick={() => void runSimpleAdbAction('reboot-bootloader')}
                    className="rounded bg-slate-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-40 hover:bg-slate-600"
                  >
                    Reboot bootloader
                  </button>
                  <button
                    type="button"
                    disabled={transferBusy || !adbDevices.find((device) => device.serial === adbSelectedSerial)?.authorized}
                    onClick={() => void runSimpleAdbAction('reboot-download')}
                    className="rounded bg-slate-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-40 hover:bg-slate-600"
                  >
                    Samsung download mode
                  </button>
                </div>

                {adbOutput && (
                  <pre className="mt-4 max-h-72 overflow-auto whitespace-pre-wrap rounded border border-slate-800 bg-black p-3 text-xs text-slate-300">
                    {adbOutput}
                  </pre>
                )}
              </>
            )}
          </section>

          <section className="mt-4 rounded-lg border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="text-sm font-semibold text-white">Workflow execution policy</h2>
            <p className="mt-2 text-sm leading-6 text-slate-400">
              BobFWTools only enables a workflow when the required transport is actually present. USB descriptor data
              comes from the native Rust scanner. File operations execute through a real MTP session. Completed uploads
              are re-listed for verification; downloads are verified after the Mac file is written. Missing transports
              remain unavailable instead of returning simulated success.
            </p>
          </section>
          </fieldset>
        </main>

        <ConsoleLogPanel
          logs={studioLogs}
          onClearLogs={() => setStudioLogs([])}
          usbCount={usbDevices.length}
          adbCount={adbDevices.length}
          fastbootCount={fastbootModeDevices.length}
          mtpConnected={mtpObservation === 'connected'}
          linkGrade={studioLinkGrade}
          commandCount={registeredCommands ? registeredCommands.length : null}
        />
      </div>
    </div>
  );
}
