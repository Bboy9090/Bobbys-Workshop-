import { FirmwareInventory } from './components/FirmwareInventory';
import { WorkflowStudio } from './components/WorkflowStudio';
import { searchFirmwareSources, FIRMWARE_SOURCE_LIBRARY } from './lib/firmware-library';
import { DeviceHeader } from './components/DeviceHeader';
import { JobHistory } from './components/JobHistory';
import { isRetryTargetOnline } from './state/device-session';
import { ConnectionMatrix } from './components/ConnectionMatrix';
import { SamsungDownloadStatus } from './components/SamsungDownloadStatus';
import { listen } from '@tauri-apps/api/event';
import { identifyConnectedTargets, qualifyCscChange, classifyServicePlatform } from './lib/repair-intelligence';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  chooseFirmwareArtifact,
  inspectFirmwareArtifact,
  searchDeviceFirmware,
  enterAppleRecovery,
  inspectAppleRecovery,
  openAppleRestoreAssistant,
  type AppleRecoveryInspection,
  type FirmwareCatalogResult,
  type FirmwareInspection,
  getWorkflowCapabilities,
  isTauriRuntime,
  saveAdbScreenshot,
  scanAdbDevices,
  listMtpDirectory,
  downloadMtpPath,
  uploadMtpPath,
  listAdbUserPackages,
  runUsbCableDoctor,
  scanRecoveryCandidates,
  autodiscoverRecoveryArtifacts,
  buildRecoveryPlan,
  prepareRecoveryJob,
  revalidateRecoveryJob,
  listWorkflowJobs,
  exportWorkflowReceipt,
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
} from './lib/desktop';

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

export default function App() {
  const [usbDevices, setUsbDevices] = useState<UsbDeviceRecord[]>([]);
  const [mtp, setMtp] = useState<MtpStatus | null>(null);
  const [adbDevices, setAdbDevices] = useState<AdbDeviceRecord[]>([]);
  const [capabilities, setCapabilities] = useState<DeviceCapabilityMatrix | null>(null);
  const [adbSelectedSerial, setAdbSelectedSerial] = useState<string | null>(null);
  const [adbOutput, setAdbOutput] = useState<string | null>(null);
  const [storageIndex, setStorageIndex] = useState(0);
  const [mtpPath, setMtpPath] = useState<string[]>([]);
  const [mtpObjects, setMtpObjects] = useState<MtpBrowserObject[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const scanInFlight = useRef(false);
  const rescanQueued = useRef(false);
  const [transferBusy, setTransferBusy] = useState(false);
  const [nativeError, setNativeError] = useState<string | null>(null);
  const [dismissedConnectionKey, setDismissedConnectionKey] = useState<string | null>(null);
  const [handshake, setHandshake] = useState<FrontendBackendHandshake | null>(null);
  const [lastTransfer, setLastTransfer] = useState<MtpTransferResult | null>(null);
  const [diagnostic, setDiagnostic] = useState<PhoneDiagnosticReport | null>(null);
  const [diagnosing, setDiagnosing] = useState(false);
  const [diagnosedAt, setDiagnosedAt] = useState<string | null>(null);
  const [scannedAt, setScannedAt] = useState<string | null>(null);
  const [rouletteBusy, setRouletteBusy] = useState(false);
  const [appleRecoveryBusy, setAppleRecoveryBusy] = useState(false);
  const [appleRecoveryInspection, setAppleRecoveryInspection] = useState<AppleRecoveryInspection | null>(null);
  const [appleRecoveryStatus, setAppleRecoveryStatus] = useState<string | null>(null);
  const [firmwareMatches, setFirmwareMatches] = useState<FirmwareCatalogResult[]>([]);
  const [firmwareLibraryQuery, setFirmwareLibraryQuery] = useState('');
  const [firmwareLibraryOpen, setFirmwareLibraryOpen] = useState(false);
  const [firmwareSearchBusy, setFirmwareSearchBusy] = useState(false);
  const [firmwareSearchError, setFirmwareSearchError] = useState<string | null>(null);
  const [rouletteReport, setRouletteReport] = useState<{time:string;devices:string[];stages:{stage:number;carrier:string;result:string}[];firmware:FirmwareInspection|null}|null>(null);
  const [spinStages, setSpinStages] = useState(['T-Mobile', 'Verizon', 'T-Mobile']);
  const [cscFrom, setCscFrom] = useState('TMB');
  const [cscTo, setCscTo] = useState('ATT');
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
  const androidUsbDevices = usbDevices.filter((device) => device.platformHint.startsWith('android-'));
  const appleUsbDevices = usbDevices.filter((device) => device.vendorId === 0x05ac);
  const connectedTargets = useMemo(() => identifyConnectedTargets(usbDevices, adbDevices), [usbDevices, adbDevices]);
  const selectedAdb = adbDevices.find((item) => item.serial === adbSelectedSerial);
  const adbConnectionState = selectedAdb?.authorized ? 'authorized' : selectedAdb
    ? selectedAdb.state === 'unauthorized' ? 'unauthorized' : 'offline'
    : usbDevices.some((item) => /android|motorola|samsung|pixel|xiaomi|mediatek|qualcomm|oppo|oneplus/i.test(
        [item.platformHint, item.manufacturer, item.productName].join(' '))) ? 'usb-only' : 'missing';
  const connectionStatusKey = adbConnectionState + ':' + (adbSelectedSerial ?? '') + ':' + androidUsbDevices.map(device => device.deviceUid).join(',');
  const adbInstructions = adbConnectionState === 'authorized'
    ? 'ADB authorization verified. Safe diagnostics are available.'
    : adbConnectionState === 'unauthorized'
      ? 'Unlock the phone and approve the USB debugging RSA fingerprint prompt. If no prompt appears, revoke USB debugging authorizations in Developer options, reconnect, then approve.'
      : adbConnectionState === 'offline'
        ? 'Unlock the phone, reconnect the data cable, and approve any USB debugging prompt. Wait for Android to finish connecting.'
        : adbConnectionState === 'usb-only'
          ? 'USB hardware is visible but ADB is unavailable. On the unlocked phone, open Settings → About phone → tap Build number seven times (if required), then enable USB debugging in Developer options. Choose File Transfer if offered.'
          : 'Connect the phone with a data-capable USB cable, unlock it, and select File Transfer if offered. A charging-only cable cannot provide ADB.';
  const nativeRuntime = useMemo(() => isTauriRuntime(), []);
  const filteredPackages = useMemo(() => {
    const q = packageQuery.trim().toLowerCase();
    return q ? adbPackages.filter((pkg) => pkg.packageName.toLowerCase().includes(q)) : adbPackages;
  }, [adbPackages, packageQuery]);

  const refreshJobs = useCallback(async () => {
    if (!nativeRuntime) return;
    try {
      setWorkflowJobs(await listWorkflowJobs());
    } catch {
      // The job ledger should never make core transport refresh fail.
    }
  }, [nativeRuntime]);

  const refresh = useCallback(async () => {
    if (transferBusy || scanInFlight.current) { rescanQueued.current = true; return; }
    scanInFlight.current = true;
    setRefreshing(true);
    setDiagnostic(null); // Never present old diagnosis as live after a connection refresh.
    setDiagnosedAt(null);
    setCapabilities(null);
    setScannedAt(null);
    setRouletteReport(null);
    setNativeError(null);

    try {
      const hello = await frontendBackendHandshake();
      setHandshake(hello);
      const devices = await getNativeUsbDevices();
      setUsbDevices(devices);

      try {
        const recovery = await scanRecoveryCandidates();
        setRecoveryCandidates(recovery);
        if (!selectedRecoveryUid && recovery.length) {
          setSelectedRecoveryUid(recovery[0].deviceUid);
          setRecoveryKind(recovery[0].workflow);
        } else if (selectedRecoveryUid && !recovery.some((candidate) => candidate.deviceUid === selectedRecoveryUid)) {
          setSelectedRecoveryUid(recovery[0]?.deviceUid ?? null);
          if (recovery[0]) setRecoveryKind(recovery[0].workflow);
        }
      } catch {
        setRecoveryCandidates([]);
      }

      const adb = await scanAdbDevices();
      setAdbDevices(adb);
      if (!adbSelectedSerial && adb.length) {
        setAdbSelectedSerial(adb[0].serial);
      } else if (adbSelectedSerial && !adb.some((device) => device.serial === adbSelectedSerial)) {
        setAdbSelectedSerial(adb[0]?.serial ?? null);
      }

      const mtpStatus = await getMtpStatus();
      setMtp(mtpStatus);

      const matrix = await getWorkflowCapabilities();
      setCapabilities(matrix);
      setScannedAt(new Date().toLocaleTimeString());
      await refreshJobs();

      // MTP folder enumeration can block on USB. Only enumerate on explicit folder navigation.
      // The initial storage root is available from the user-selected MTP browser action.
      if (!mtpStatus?.storages.length) {
        setMtpObjects([]);
        setMtpPath([]);
      }
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      scanInFlight.current = false;
      setRefreshing(false);
      if (rescanQueued.current) {
        rescanQueued.current = false;
        // Schedule one final current-state scan after an event interrupted an earlier scan.
        setTimeout(() => void refresh(), 100);
      }
    }
  }, [storageIndex, mtpPath, transferBusy, adbSelectedSerial, selectedRecoveryUid, refreshJobs]);

  const retryJob = async (id: string) => {
    const target = workflowJobs.find(job => job.id === id);
    if (!target || !isRetryTargetOnline(target, adbDevices) || transferBusy) {
      setNativeError('Retry blocked: original target serial is not connected with authorized ADB. Reconnect the original phone and scan again.');
      return;
    }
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
      setDiagnosedAt(new Date().toLocaleTimeString());
      // A diagnostic report represents one evidence snapshot; the separate
      // capability matrix from an earlier connection is no longer presented.
      setCapabilities(null);
      setScannedAt(null);
      setRouletteReport(null);
      if (report.selectedAdbSerial) setAdbSelectedSerial(report.selectedAdbSerial);
      // diagnosePhone already probes USB, ADB, MTP and capabilities.
      // Avoid an immediate second heavy scan while the result is being displayed.
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setDiagnosing(false);
    }
  };

  const runCableDoctor = async () => {
    if (transferBusy || diagnosing || cableDoctorBusy) return;
    setCableDoctorBusy(true);
    setNativeError(null);
    try {
      setCableDoctor(await runUsbCableDoctor());
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setCableDoctorBusy(false);
    }
  };

  const openStorage = async (index: number) => {
    if (transferBusy) return;
    setStorageIndex(index);
    setMtpPath([]);
    setNativeError(null);
    try {
      setMtpObjects(await listMtpDirectory(index, []));
    } catch (error) {
      setMtpObjects([]);
      setNativeError(error instanceof Error ? error.message : String(error));
    }
  };

  const openMtpFolder = async (path: string[]) => {
    if (transferBusy) return;
    setNativeError(null);
    try {
      setMtpObjects(await listMtpDirectory(storageIndex, path));
      setMtpPath(path);
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    }
  };

  const uploadFile = async () => {
    if (!mtp || transferBusy) return;
    const source = await chooseUploadSource();
    if (!source) return;

    setTransferBusy(true);
    setNativeError(null);
    setLastTransfer(null);
    try {
      const result = await uploadMtpPath(storageIndex, mtpPath, source);
      setLastTransfer(result);
      setMtpObjects(await listMtpDirectory(storageIndex, mtpPath));
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setTransferBusy(false);
    }
  };

  const downloadFile = async (object: MtpBrowserObject) => {
    if (object.isFolder || transferBusy) return;
    const destination = await chooseDownloadDestination(object.filename || 'android-file');
    if (!destination) return;

    setTransferBusy(true);
    setNativeError(null);
    setLastTransfer(null);
    try {
      const result = await downloadMtpPath(storageIndex, object.path, destination);
      setLastTransfer(result);
    } catch (error) {
      setNativeError(error instanceof Error ? error.message : String(error));
    } finally {
      setTransferBusy(false);
    }
  };

  const runOneClickAdb = async () => {
    if (transferBusy) return;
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

  const runSimpleAdbAction = async (
    action: 'network' | 'factory-reset-settings' | 'install-apk' | 'reboot-normal' | 'reboot-recovery' | 'reboot-bootloader' | 'reboot-download',
  ) => {
    if (!adbSelectedSerial || transferBusy) return;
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
    if (!adbSelectedSerial || transferBusy) return;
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
    if (!adbSelectedSerial || transferBusy || packageBusy) return;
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
    if (!adbSelectedSerial || transferBusy) return;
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

  // Heavy hardware probes are never polled while the user is browsing or operating the app.
  // Manual Scan and Diagnose trigger fresh probes; this avoids overlapping MTP/USB requests.
  // Native USB hot-plug events trigger a single coordinated refresh, not repeated scans.
  // Filter non-Android peripherals and debounce connect/disconnect bursts caused by mode changes.
  const hotplugRefresh = useRef(refresh);
  hotplugRefresh.current = refresh;
  useEffect(() => {
    if (!nativeRuntime) return;
    let disposed = false;
    let pending: ReturnType<typeof setTimeout> | undefined;
    let unlisten: (() => void) | undefined;
    void listen<{event: {platform_hint: string; event_type: string; device_uid: string}}>('device-events', ({ payload }) => {
      if (disposed || !payload?.event?.platform_hint?.startsWith('android-')) return;
      // Drop unplugged targets immediately, even if a previous slow scan is still running.
      // The debounced fresh scan reconciles other transports and potential mode changes.
      if (payload.event.event_type === 'disconnected') {
        setUsbDevices((current) => current.filter((device) => device.deviceUid !== payload.event.device_uid));
        setRecoveryCandidates((current) => current.filter((device) => device.deviceUid !== payload.event.device_uid));
        setSelectedRecoveryUid((selected) => selected === payload.event.device_uid ? null : selected);
      }
      // Immediately invalidate stale transport/repair evidence on a hardware transition.
      setCapabilities(null);
      setDiagnostic(null);
      setDiagnosedAt(null);
      setScannedAt(null);
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => void hotplugRefresh.current(), 900);
    }).then((stop) => {
      if (disposed) stop();
      else unlisten = stop;
    }).catch((error) => setNativeError(String(error)));
    return () => {
      disposed = true;
      if (pending) clearTimeout(pending);
      unlisten?.();
    };
  }, [nativeRuntime]);

  const initialScanStarted = useRef(false);
  useEffect(() => {
    if (initialScanStarted.current) return;
    initialScanStarted.current = true;
    void refresh();
  }, [refresh]);

  const autoDiscoverRecoveryArtifacts = async () => {
    if (recoveryBusy || !nativeRuntime) return;
    setRecoveryBusy(true);
    setNativeError(null);
    try {
      const paths = await autodiscoverRecoveryArtifacts(recoveryKind);
      if (!paths.length) {
        throw new Error(`No safe ${recoveryKind === 'qualcomm-edl' ? 'Qualcomm EDL' : 'MediaTek Download'} artifacts were found in Downloads, Documents, Desktop, Projects, or repair-artifacts.`);
      }
      setRecoveryArtifacts(paths);
      setRecoveryPlan(null);
      setRecoveryJob(null);
      const plan = await buildRecoveryPlan(recoveryKind, paths);
      setRecoveryPlan(plan);
      const candidate = recoveryCandidates.find((item) => item.workflow === recoveryKind);
      if (candidate) {
        const job = await prepareRecoveryJob(candidate, paths);
        setSelectedRecoveryUid(candidate.deviceUid);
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
      const plan = await buildRecoveryPlan(recoveryKind, recoveryArtifacts);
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

  return (
    <div className="bob-shell flex h-screen flex-col text-slate-200">
      <header className="bob-topbar flex shrink-0 items-center justify-between gap-4 px-5 py-4">
        <div>
          <div className="bob-eyebrow mb-1">The borough-built repair lab · macOS</div>
          <h1 className="bob-logo bob-gradient-text text-3xl">BOB<span className="text-white">FW</span>TOOLS<span className="text-base not-italic">.</span></h1>
          <p className="mt-1 text-xs font-semibold tracking-[0.12em] text-slate-300">BOB’S FANTASTIC WORLD TOOLS</p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`text-xs ${nativeRuntime ? 'text-emerald-400' : 'text-amber-300'}`}>
            {nativeRuntime ? 'Native desktop core' : 'Browser preview'}
          </span>
          <span className={`text-xs ${handshake?.status === 'ready' ? 'text-emerald-300' : 'text-amber-300'}`}>
            {handshake?.status === 'ready' ? `Handshake · ${handshake.correlation_id}` : 'Handshake pending'}
          </span>
          {transferBusy && <span className="text-xs text-cyan-300">Transfer running…</span>}

        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="bob-rail bob-scroller w-72 shrink-0 overflow-y-auto p-4">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Connected repair devices
          </h2>

          {connectedTargets.length === 0 ? (
            <div className="rounded border border-slate-800 bg-slate-950/60 p-3 text-sm text-slate-500">
              No phone or tablet currently detected. Connect a device and use AUTO SCAN to refresh.
            </div>
          ) : (
            <ul className="space-y-2">
              {connectedTargets.map((target) => (
                <li key={target.key} className="rounded border border-slate-700 bg-slate-950/60 p-3">
                  <div className="font-medium text-white">{target.label}</div>
                  <div className="mt-1 text-xs text-cyan-300">{target.manufacturer ?? 'Manufacturer unknown'}</div>
                  <div className="mt-1 font-mono text-[11px] text-slate-400">{target.serial ?? 'Serial unavailable'}</div>
                  <div className="mt-1 text-[11px] text-slate-500">{target.transports.join(' + ')} · {target.modes.join(' / ')}</div>
                  <div className="mt-1 text-[11px] text-slate-500">{target.authorized ? 'ADB authorized' : 'No authorized ADB transport verified'}</div>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <main className="bob-scroller min-w-0 flex-1 overflow-y-auto p-5">
          <DeviceHeader scanning={diagnosing} blocked={transferBusy} nativeRuntime={nativeRuntime}
            adbReady={adbDevices.filter((item) => item.authorized).length}
            androidUsbCount={androidUsbDevices.length} readiness={diagnostic ? diagnostic.connectionGrade : 'Awaiting checkup'}
            onScan={() => void runDiagnosis()} />

          {nativeError && (
            <div className="mb-4 rounded border border-red-900 bg-red-950/30 p-3 text-sm text-red-200">
              {nativeError}
            </div>
          )}

          {adbConnectionState !== 'authorized' && dismissedConnectionKey !== connectionStatusKey && <section className="mb-4 flex items-start justify-between gap-3 rounded border border-amber-800 bg-amber-950/20 p-3" role="status" aria-label="Connection help">
            <div><div className="text-xs font-semibold text-amber-200">Connection needs attention · {adbConnectionState}</div>
              <p className="mt-1 text-xs text-slate-300">{adbInstructions}</p></div>
            <button type="button" onClick={() => setDismissedConnectionKey(connectionStatusKey)} className="rounded border border-amber-900 px-2 py-1 text-xs text-amber-200">Dismiss</button>
          </section>}
          <ConnectionMatrix usb={usbDevices} adb={adbDevices} mtpConnected={Boolean(mtp?.connected)} />
          <div className="mb-5">
            <SamsungDownloadStatus receipt={usbDevices.some(device => device.vendorId === 0x04e8 && device.productName === 'Gadget Serial') ? {
              schema: 'bobfwtools.samsung.detect.v1',
              transport: 'Samsung USB Gadget Serial (USB-only observation)',
              detected: true, protocolSessionVerified: false, pitDownloaded: false,
              modelIdentityVerified: false, flashAuthorized: false, frpStateChanged: false, exitCode: 0
            } : null} />
          </div>
          <section className="bob-glass mb-5 rounded-xl border p-4" aria-label="One-click repair center">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="text-base font-bold text-white">One-Click Repair Center</h2>
              <p className="mt-1 text-xs text-slate-400">Select the detected device, then run available native operations. USB-only and setup-screen devices remain visible even when ADB is unavailable.</p></div>
              <span className="text-xs text-cyan-300">{connectedTargets.length} detected · {adbDevices.filter(device => device.authorized).length} ADB ready</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {adbDevices.map(device => <button key={device.serial} type="button" onClick={() => setAdbSelectedSerial(device.serial)}
                className={`rounded border px-3 py-2 text-xs ${adbSelectedSerial === device.serial ? 'border-cyan-500 text-cyan-200' : 'border-slate-600 text-slate-300'}`}>
                {device.serial} · {device.state}
              </button>)}
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <button type="button" disabled={!nativeRuntime || diagnosing || transferBusy} onClick={() => void runDiagnosis()}
                className="rounded bg-cyan-800 px-3 py-3 text-xs font-semibold text-white disabled:opacity-40">Identify phone</button>
              <button type="button" disabled={!selectedAdb?.authorized || transferBusy} onClick={() => void runAdbDeviceInfo()}
                className="rounded bg-slate-800 px-3 py-3 text-xs font-semibold text-white disabled:opacity-40">Read firmware / build</button>
              <button type="button" disabled={!selectedAdb?.authorized || transferBusy} onClick={() => void runAdbBattery()}
                className="rounded bg-slate-800 px-3 py-3 text-xs font-semibold text-white disabled:opacity-40">Battery diagnostics</button>
              <button type="button" disabled={!selectedAdb?.authorized || transferBusy} onClick={() => void runSimpleAdbAction('reboot-normal')}
                className="rounded bg-slate-800 px-3 py-3 text-xs font-semibold text-white disabled:opacity-40">Reboot normally</button>
              <button type="button" disabled={!selectedAdb?.authorized || transferBusy} onClick={() => void runSimpleAdbAction('reboot-recovery')}
                className="rounded bg-slate-800 px-3 py-3 text-xs font-semibold text-white disabled:opacity-40">Reboot recovery</button>
              <button type="button" disabled={!selectedAdb?.authorized || transferBusy} onClick={() => void runSimpleAdbAction('reboot-bootloader')}
                className="rounded bg-slate-800 px-3 py-3 text-xs font-semibold text-white disabled:opacity-40">Reboot bootloader</button>
              <button type="button" disabled={!selectedAdb?.authorized || transferBusy} onClick={() => void runSimpleAdbAction('reboot-download')}
                className="rounded bg-slate-800 px-3 py-3 text-xs font-semibold text-white disabled:opacity-40">Samsung download mode</button>
              <button type="button" disabled={!selectedAdb?.authorized || transferBusy} onClick={() => void refreshPackages()}
                className="rounded bg-slate-800 px-3 py-3 text-xs font-semibold text-white disabled:opacity-40">Inspect installed apps</button>
            </div>
            <p className="mt-2 text-xs text-slate-500">ADB actions require an authorized ADB connection; USB and service-mode inspection do not. No FRP or account-verification bypass is provided.</p>
          </section>

          <section className="bob-glass mb-5 rounded-xl border p-4" aria-label="Apple iPhone service center">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="text-base font-bold text-white">Apple iPhone / iPad Service Center</h2>
              <p className="mt-1 text-xs text-slate-400">USB discovery works without an unlocked phone. Recovery and DFU are displayed only when supported USB evidence is present.</p></div>
              <span className="text-xs text-cyan-300">{appleUsbDevices.length} Apple USB device(s)</span>
            </div>
            {appleUsbDevices.length === 0 ? <p className="mt-3 rounded border border-slate-700 p-3 text-xs text-slate-400">Connect an iPhone or iPad by data-capable USB cable, including Recovery or DFU mode, then run AUTO SCAN.</p> :
              <div className="mt-3 grid gap-2 sm:grid-cols-2">{appleUsbDevices.map(device => {
                const mode = device.productId === 0x1227 ? 'DFU (USB product ID)' : device.productId === 0x1281 ? 'Recovery (USB product ID)' : device.mode || 'Apple USB device';
                return <div className="rounded border border-slate-700 p-3 text-xs" key={device.deviceUid}>
                  <div className="font-semibold text-white">{device.productName || device.manufacturer || 'Apple device'}</div>
                  <div className="mt-1 text-cyan-300">{mode}</div>
                  <div className="mt-1 font-mono text-slate-400">VID 05AC · PID {device.productId.toString(16).padStart(4,'0').toUpperCase()}</div>
                  <div className="mt-1 break-all text-slate-500">Serial: {device.serialNumber || 'Not disclosed in current mode'}</div>
                  <div className="mt-1 text-slate-500">Evidence: {device.evidenceSource}</div>
                </div>;
              })}</div>}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button type="button" disabled={!nativeRuntime || appleRecoveryBusy || appleUsbDevices.length !== 1}
                onClick={async () => {
                  setAppleRecoveryBusy(true); setAppleRecoveryStatus(null);
                  try {
                    const result = await enterAppleRecovery();
                    setAppleRecoveryStatus(result.message);
                    await refresh();
                  } catch (error) { setAppleRecoveryStatus(String(error)); }
                  finally { setAppleRecoveryBusy(false); }
                }}
                className="rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
                {appleRecoveryBusy ? 'Requesting Recovery…' : 'Enter iPhone Recovery Mode'}
              </button>
              <span className="text-xs text-slate-400">Requires a single accessible, trusted iPhone; may disconnect USB briefly.</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={!nativeRuntime || appleRecoveryBusy || appleUsbDevices.length !== 1} className="rounded border border-blue-600 px-3 py-2 text-xs text-white disabled:opacity-40" onClick={async () => {
                setAppleRecoveryBusy(true); setAppleRecoveryStatus(null); setAppleRecoveryInspection(null);
                try { setAppleRecoveryInspection(await inspectAppleRecovery()); }
                catch(error) { setAppleRecoveryStatus(String(error)); }
                finally { setAppleRecoveryBusy(false); }
              }}>Inspect Recovery / DFU</button>
              <button type="button" disabled={!nativeRuntime || appleRecoveryBusy || appleUsbDevices.length !== 1} className="rounded bg-blue-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-40" onClick={async () => {
                setAppleRecoveryBusy(true); setAppleRecoveryStatus(null);
                try { setAppleRecoveryStatus(await openAppleRestoreAssistant()); }
                catch(error) { setAppleRecoveryStatus(String(error)); }
                finally { setAppleRecoveryBusy(false); }
              }}>Open Finder Update / Restore</button>
            </div>
            {appleRecoveryInspection && <div className="mt-2 rounded border border-slate-700 p-3 text-xs text-slate-300">
              <div className="font-semibold text-white">{appleRecoveryInspection.mode}</div>
              {appleRecoveryInspection.identity.map((item,index) => <div key={index} className="break-all">{item}</div>)}
              <p className="mt-2 text-amber-200">{appleRecoveryInspection.message}</p>
            </div>}
            {appleRecoveryStatus && <p className="mt-2 text-xs text-cyan-200">{appleRecoveryStatus}</p>}
            <p className="mt-3 text-xs text-slate-400">Supported next steps: identify service mode, locate model-appropriate signed IPSW, use Apple Devices/Finder for Update or Restore, and recheck device status. Model, iOS version, activation status, and IPSW compatibility may be unavailable in Recovery or DFU mode.</p>
            <p className="mt-2 text-xs text-amber-200">Activation Lock remains enforced. Account recovery and ownership-based removal use Apple's official process; no bypass or modified ramdisk is executed.</p>
          </section>

          <section className="bob-glass mb-5 rounded-xl border p-4" aria-label="Device-first quick actions">
            <h2 className="text-base font-bold text-white">What are we fixing today?</h2>
            <p className="mt-1 text-xs text-slate-400">Only current, actionable steps are buttons. Other workflows appear as guidance until their required transport and safety gates are verified.</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              <div className="rounded-lg border border-slate-700 bg-slate-950/30 p-3">
                <div className="text-sm font-bold text-white">AutoPilot report</div>
                <div className="mt-1 text-xs text-slate-400">{diagnostic ? 'Report available below — rescan with AUTO SCAN above only when necessary.' : 'Run AUTO SCAN above once to populate the device report.'}</div>
              </div>
              <div className="rounded-lg border border-slate-700 bg-slate-950/30 p-3">
                <div className="text-sm font-bold text-white">USB / ADB connection</div>
                <div className="mt-1 text-xs text-slate-400">See the connection status banner above or use the ADB connection guide below.</div>
              </div>
              <div className="rounded-lg border border-slate-700 bg-slate-950/30 p-3">
                <div className="text-sm font-bold text-white">USB stability</div>
                <div className="mt-1 text-xs text-slate-400">Use the Cable Doctor below only when the connection drops or transfers fail.</div>
              </div>
            </div>
          </section>

          <details className="mb-4 rounded-lg border border-cyan-900/60 bg-cyan-950/10 p-4">
            <summary className="cursor-pointer text-sm font-semibold text-white">ADB connection guide and diagnostics</summary>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="sr-only">ADB Deep Connection Doctor</h2>
                <p className="mt-1 text-xs text-slate-400">Detect → explain blocker → guide user authorization → recheck. Never bypass screen locks or device policy.</p>
              </div>
              <span className={adbConnectionState === 'authorized' ? 'text-xs font-semibold text-emerald-300' : 'text-xs font-semibold text-amber-300'}>
                {adbConnectionState === 'authorized' ? 'Authorized and ready' : adbConnectionState === 'unauthorized' ? 'Approval required on phone' : adbConnectionState === 'offline' ? 'ADB offline' : adbConnectionState === 'usb-only' ? 'USB detected; ADB unavailable' : 'No Android connection'}
              </span>
            </div>
            <p className="mt-3 text-sm text-slate-400">Connection status is displayed in the banner above. Run a recheck after authorizing this device.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => void runOneClickAdb()} disabled={!nativeRuntime || transferBusy || refreshing} className="rounded bg-cyan-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">
                {transferBusy ? 'Rechecking…' : 'Prepare ADB and recheck'}
              </button>

            </div>
            <p className="mt-2 text-xs text-slate-500">Samsung, Motorola, Pixel and other Android menu paths vary. Managed, locked, or reset-protected devices may require the owner or administrator to authorize debugging.</p>
          </details>

          {(adbDevices.length > 0 || androidUsbDevices.length > 0) && (
            <section className="mb-4 rounded-lg border border-emerald-900/70 bg-emerald-950/10 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-white">1. Choose the detected phone</h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Select a phone below. BobFWTools will show only actions supported by its current connection and authorization.
                  </p>
                </div>
                <span className="rounded bg-slate-900 px-2 py-1 text-xs text-slate-400">
                  {androidUsbDevices.length} Android USB connection{androidUsbDevices.length === 1 ? '' : 's'} · {adbDevices.length} ADB transport{adbDevices.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {adbDevices.map((device) => {
                  const selected = adbSelectedSerial === device.serial;
                  return (
                    <button
                      key={`adb-${device.serial}`}
                      type="button"
                      onClick={() => setAdbSelectedSerial(device.serial)}
                      className={`rounded border p-4 text-left transition ${selected ? 'border-cyan-500 bg-cyan-950/30' : 'border-slate-800 bg-slate-950/60 hover:border-slate-600'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-white">Android phone</span>
                        <span className={device.authorized ? 'text-xs text-emerald-300' : 'text-xs text-amber-300'}>
                          {device.authorized ? 'Authorized' : 'Needs authorization'}
                        </span>
                      </div>
                      <div className="mt-2 font-mono text-xs text-cyan-300">{device.serial}</div>
                      <div className="mt-1 text-xs text-slate-400">{device.state} · ADB connection</div>
                      {selected && <div className="mt-3 text-xs font-medium text-cyan-200">Selected — actions below use this phone</div>}
                    </button>
                  );
                })}
                {androidUsbDevices.filter((device) => !adbDevices.some((adb) => adb.serial === device.serialNumber)).map((device) => (
                  <div key={`usb-${device.deviceUid}`} className="rounded border border-slate-800 bg-slate-950/60 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-white">{device.productName || device.manufacturer || 'Detected USB phone/device'}</span>
                      <span className="text-xs text-cyan-300">Detected</span>
                    </div>
                    <div className="mt-2 text-xs text-slate-300">{device.platformHint} · {device.mode}</div>
                    <div className="mt-1 text-xs text-slate-500">USB identity observation only. Match an authorized service transport before any recovery action.</div>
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

          <section className="mb-4 rounded-lg border border-cyan-900/70 bg-cyan-950/10 p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-white">2. Check this phone and show its safe options</h2>
                <p className="mt-1 max-w-2xl text-sm text-slate-400">
                  Latest diagnostic {diagnosedAt ? `at ${diagnosedAt}` : 'not yet run'}. This check examines physical USB, MTP, ADB authorization, Fastboot, verified device properties,
                  battery state, and the workflows BobFWTools can actually run right now.
                </p>
              </div>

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
                    <div className="mt-1 text-sm text-white">{diagnostic.availableWorkflows.length} transport prerequisites present</div>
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
                      <div key={`${usb.vendorId}-${usb.productId}-${usb.busNumber}-${usb.deviceAddress}-${index}`} className="rounded border border-slate-800 bg-slate-950/70 p-3">
                        <div className="text-sm font-medium text-white">{usb.productName || usb.manufacturer || usb.platformHint}</div>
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
                </div>

                <div className="mt-4 grid gap-4 xl:grid-cols-2">
                  <div className="rounded border border-slate-800 bg-slate-950/50 p-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Verified device profile</h3>
                    <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                      <span className="text-slate-500">Device</span>
                      <span className="text-white">{[diagnostic.device.manufacturer, diagnostic.device.model].filter(Boolean).join(' ') || 'Unavailable'}</span>
                      {([
                        ['Marketing name', diagnostic.device.marketingName, 'marketingName'],
                        ['Product codename', diagnostic.device.productCodename, 'productCodename'],
                        ['Hardware SKU', diagnostic.device.hardwareSku, 'hardwareSku'],
                        ['Firmware / build', diagnostic.device.firmwareBuild, 'firmwareBuild'],
                        ['Build ID', diagnostic.device.buildId, 'buildId'],
                        ['Build fingerprint', diagnostic.device.buildFingerprint, 'buildFingerprint'],
                        ['CSC / carrier code', diagnostic.device.carrierCode, 'carrierCode'],
                        ['Active system slot', diagnostic.device.activeSlot, 'activeSlot'],
                        ['Boot lock state (raw)', diagnostic.device.bootLockState, 'bootLockState'],
                      ] as const).map(([label, value, key]) => <div key={key} className="col-span-2 grid grid-cols-2 gap-x-4">
                        <span className="text-slate-500">{label}</span>
                        <span className="min-w-0 break-all text-xs text-white">{value || 'Unverified'}<span className="block text-[10px] text-slate-500">{diagnostic.device.fieldEvidence?.[key] || 'not disclosed by connected device'}</span></span>
                      </div>)}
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

                <div className="mt-4 text-xs text-slate-400">
                  Available actions are shown as interactive controls in their respective sections.
                  A transport capability alone is not proof that a workflow can execute now.
                  Unsupported, disconnected, or incomplete actions are not advertised as ready.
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

          <section className="mb-4 rounded-lg border border-orange-900/60 bg-orange-950/10 p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-white">3. Choose a safe repair workflow</h2>
                <p className="mt-1 max-w-3xl text-sm text-slate-400">
                  Hardware-bound recovery planning for Samsung Download Mode, Qualcomm EDL, and MediaTek Download/Preloader.
                  Every destructive job is inspected, hashed, mapped, and tied to the exact USB identity before an executor can qualify.
                </p>
              </div>
              <span className="rounded border border-orange-900 bg-orange-950/50 px-2 py-1 text-xs text-orange-300">
                guarded recovery
              </span>
            </div>

            <section className="mt-4 rounded border border-violet-800 bg-slate-950/60 p-4" aria-label="Bob's Spin Roulette Reset">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-white">Bob’s Spin Roulette</h3>
                  <p className="mt-1 text-xs text-slate-400">Choose your carrier route, then run a live device and package trial. No manual checklist.</p>
                </div>
                <span className="rounded border border-violet-700 px-2 py-1 text-xs text-violet-200">Experimental · gated writes</span>
              </div>
              <WorkflowStudio stages={spinStages} authorized={Boolean(selectedAdb?.authorized)} model={diagnostic?.device?.model ?? null}
                onChange={(next) => {setSpinStages(next); setRouletteReport(null);}} />
              <div className="mt-3 rounded border border-cyan-900 bg-slate-950 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-white">Firmware Matchmaker · Connected device</h4>
                    <p className="mt-1 text-xs text-slate-400">Read the device model, contact the supported firmware catalog, and show model-specific sources. Firmware writing stays disabled.</p>
                  </div>
                  <button type="button" disabled={!nativeRuntime || firmwareSearchBusy || rouletteBusy}
                    onClick={async () => {
                      setFirmwareSearchBusy(true); setFirmwareMatches([]); setFirmwareSearchError(null);
                      try {
                        const report = await diagnosePhone();
                        setDiagnostic(report); setDiagnosedAt(new Date().toLocaleTimeString());
                        const model = report.device?.model?.trim();
                        const maker = report.device?.manufacturer?.trim();
                        if (!model || !maker || (!report.selectedAdbSerial && !report.mtpConnected)) {
                          setFirmwareSearchError('Cannot confirm an exact model from a connected device. Unlock the phone and authorize ADB or a readable MTP connection, then retry. A USB vendor ID alone is insufficient.');
                        } else {
                          setFirmwareMatches(await searchDeviceFirmware(model, maker));
                        }
                      } catch(e) { setFirmwareSearchError(String(e)); }
                      finally { setFirmwareSearchBusy(false); }
                    }} className="rounded bg-cyan-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">{firmwareSearchBusy ? 'Checking device and catalogs…' : 'Find firmware for connected device'}</button>
                </div>
                <div className="mt-3 rounded border border-slate-700 p-3">
                  <button type="button" onClick={() => setFirmwareLibraryOpen(value => !value)}
                    className="text-left text-sm font-semibold text-cyan-300">
                    {firmwareLibraryOpen ? 'Hide' : 'Browse'} firmware source library ({FIRMWARE_SOURCE_LIBRARY.length} entries)
                  </button>
                  <p className="mt-1 text-xs text-amber-200">Source directory only — packages, signatures and device compatibility are not verified. No automatic downloading or flashing.</p>
                  {firmwareLibraryOpen && <>
                    <input aria-label="Search firmware brands and sources" value={firmwareLibraryQuery}
                      onChange={e => setFirmwareLibraryQuery(e.target.value)}
                      placeholder="Search brand or source…" className="mt-2 w-full rounded border border-slate-600 bg-slate-900 p-2 text-sm text-white" />
                    <div className="mt-2 max-h-80 space-y-2 overflow-auto">
                      {searchFirmwareSources(firmwareLibraryQuery).map((entry, index) =>
                        <div key={entry.brand + entry.source + index} className="rounded border border-slate-700 p-2 text-xs">
                          <div className="font-semibold text-white">{entry.brand} · {entry.source}</div>
                          <div className="text-slate-400">{entry.access}</div>
                          <p className="text-slate-300">{entry.notes}</p>
                          {entry.url && <a href={entry.url} target="_blank" rel="noopener noreferrer"
                            className="text-cyan-300 underline">Open source website</a>}
                        </div>
                      )}
                    </div>
                  </>}
                </div>
                <FirmwareInventory />
                {firmwareSearchError && <p className="mt-2 text-xs text-amber-300">{firmwareSearchError}</p>}
                {firmwareMatches.map((match, index) => <div key={index} className="mt-2 rounded border border-slate-700 p-3 text-xs">
                  <div className="font-semibold text-white">{match.provider} · {match.model}</div>
                  <div className="mt-1 text-slate-300">{match.status} · {match.matchedModel ? 'Model catalog found' : 'No verified model listing'}</div>
                  <p className="mt-1 text-amber-200">{match.message}</p>
                  {match.url && <a href={match.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-cyan-300 underline">Review device-specific catalog</a>}
                </div>)}
              </div>
              <p className="mt-3 text-xs text-slate-300">{spinStages.join(' → ')}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={!nativeRuntime || rouletteBusy} onClick={async () => {
                  setRouletteBusy(true); setRouletteReport(null); setNativeError(null);
                  try {
                    const usb = await getNativeUsbDevices();
                    const adb = await scanAdbDevices();
                    setUsbDevices(usb); setAdbDevices(adb);
                    const targets = identifyConnectedTargets(usb, adb);
                    const examined = targets.filter(t => t.transports.includes('usb'));
                    setFirmwareMatches([]);
                    setFirmwareSearchError(null);
                    const report = await diagnosePhone();
                    setDiagnostic(report);
                    setDiagnosedAt(new Date().toLocaleTimeString());
                    const model = report.device?.model?.trim();
                    const maker = report.device?.manufacturer?.trim();
                    let catalogStatus = 'Exact connected-device model not available in the current mode';
                    if (model && maker && (report.selectedAdbSerial || report.mtpConnected)) {
                      try {
                        const matches = await searchDeviceFirmware(model, maker);
                        setFirmwareMatches(matches);
                        catalogStatus = matches.some(item => item.matchedModel)
                          ? 'Model-specific catalog found; firmware compatibility is not yet approved'
                          : 'No verified firmware catalog match';
                      } catch (error) {
                        catalogStatus = 'Firmware catalog lookup failed: ' + String(error);
                        setFirmwareSearchError(catalogStatus);
                      }
                    }
                    const stages = spinStages.map((carrier, index) => ({
                      stage: index + 1, carrier, result: catalogStatus + '; no authorized firmware transition available'
                    }));
                    setRouletteReport({time:new Date().toLocaleString(), devices:examined.map(t => t.label + ' / ' + (t.serial ?? 'serial unknown')), stages, firmware: null});
                  } catch(e) {setNativeError(String(e));}
                  finally {setRouletteBusy(false);}
                }} className="rounded bg-violet-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">
                  {rouletteBusy ? 'Scanning device and catalogs…' : 'Run one-click recovery preflight'}
                </button>
                <button type="button" disabled={!nativeRuntime || rouletteBusy} onClick={async () => {
                  setRouletteBusy(true); setNativeError(null);
                  try {
                    const path = await chooseFirmwareArtifact();
                    if (path) {
                      const artifact = await inspectFirmwareArtifact(path);
                      setRouletteReport(old => ({
                        time: old?.time ?? new Date().toLocaleString(),
                        devices: old?.devices ?? [],
                        stages: old?.stages ?? spinStages.map((carrier,index) => ({stage:index+1, carrier, result:'Hardware and OEM firmware transition not qualified'})),
                        firmware: artifact,
                      }));
                    }
                  } catch(e) {setNativeError(String(e));}
                  finally {setRouletteBusy(false);}
                }} className="rounded border border-slate-600 px-3 py-2 text-xs font-semibold text-slate-200 disabled:opacity-40">Add firmware to trial (optional)</button>
              </div>
              {rouletteReport && <div className="mt-3 rounded border border-slate-700 bg-slate-950 p-3 text-xs">
                <div className="font-semibold text-violet-200">Trial result · {rouletteReport.time}</div>
                <div className="mt-2 text-slate-300">Connected USB targets: {rouletteReport.devices.length ? rouletteReport.devices.join(', ') : 'none detected'}</div>
                <div className="mt-2 space-y-1">{rouletteReport.stages.map(item => <div key={item.stage} className="text-amber-200">Stage {item.stage}: {item.carrier} — {item.result}</div>)}</div>
                {rouletteReport.firmware && <div className="mt-2 text-slate-300">Firmware: {rouletteReport.firmware.filename} · {rouletteReport.firmware.detectedFormat} · SHA-256 {rouletteReport.firmware.sha256.slice(0,16)}… · OEM signature not verified</div>}
                <p className="mt-2 text-amber-300">The live trial inspected real connection evidence. It did not modify the phone. Carrier transitions require exact device, signed package, rollback and recovery qualification before hardware execution can be enabled.</p>
              </div>}
            </section>

            <section className="mt-4 rounded border border-cyan-800 bg-slate-950/60 p-4" aria-label="Samsung CSC planning">
              <h3 className="text-sm font-bold text-white">Samsung CSC Change Studio — Independent Module</h3>
              <p className="mt-1 text-xs text-slate-400">Separate from Spin Roulette. Compare service-provider configuration codes and eligibility without flashing or modifying activation settings.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {([['Current / source CSC', cscFrom, setCscFrom], ['Requested / target CSC', cscTo, setCscTo]] as const).map(([label, value, setter]) => <label key={label} className="text-xs text-slate-300">{label}
                  <select value={value} disabled={!selectedAdb?.authorized || !/^SM-[A-Z0-9-]+$/i.test(diagnostic?.device?.model ?? "")} title="Requires an authorized Samsung ADB connection with a verified SM-model" onChange={(event) => setter(event.target.value)} className="mt-2 block w-full rounded border border-slate-600 bg-slate-950 px-2 py-2 text-sm text-white disabled:cursor-not-allowed disabled:opacity-40">
                    {[['TMB', 'T-Mobile (TMB)'], ['ATT', 'AT&T (ATT)'], ['VZW', 'Verizon (VZW)'], ['XAA', 'US unlocked (XAA)'], ['USC', 'US Cellular (USC)'], ['CCT', 'Xfinity (CCT)'], ['Other', 'Other / verify exact code']].map(([code, title]) => <option key={code} value={code}>{title}</option>)}
                  </select>
                </label>)}
              </div>
              <div className="mt-3 rounded border border-amber-900 p-3 text-xs text-amber-200">
                Requested comparison: {cscFrom} → {cscTo}. Not executable until all conditions are proven:
                <ul className="mt-2 list-disc pl-5 space-y-1">{qualifyCscChange(cscFrom, cscTo, diagnostic?.device?.model ?? null, null).findings.map((item) => <li key={item}>{item}</li>)}</ul>
              </div>
              <div className="mt-2 space-y-1 text-xs text-slate-400">{connectedTargets.map(target => <div key={target.key}>{target.label}: {classifyServicePlatform(target).platform} · write not qualified</div>)}</div>
              <p className="mt-2 text-xs text-slate-400">Status: read-only planning. This device is not qualified for automated CSC writing. A target carrier appearing in the menu is not a compatibility result.</p>
            </section>

            <details className="mt-4 rounded border border-slate-700 bg-slate-950/60 p-4 text-sm text-slate-300">
              <summary className="cursor-pointer font-semibold text-white">Step-by-step recovery modes · what to press · what errors mean</summary>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <div className="rounded border border-slate-700 p-3"><strong className="text-cyan-300">Normal Android / ADB</strong>
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs"><li>Phone state: powered on, unlocked, Android home/settings screen accessible.</li><li>Connect a data-capable USB cable; choose File transfer if offered.</li><li>On phone: Settings → About phone → tap Build number 7 times if needed, then Settings → Developer options → USB debugging. Samsung, Motorola and Pixel menu names may differ.</li><li>Accept the RSA computer authorization on the phone; return to Auto Scan.</li><li>If unauthorized: unlock and accept prompt. If offline: reconnect cable. If no USB: try a direct port/cable.</li></ol>
                </div>
                <div className="rounded border border-slate-700 p-3"><strong className="text-cyan-300">Fastboot / bootloader (supported Android)</strong>
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs"><li>Phone state: powered off before using OEM bootloader entry.</li><li>For many Motorola and Pixel models, hold Volume Down + Power until the bootloader screen appears; verify the exact model procedure first. Samsung generally uses Download Mode instead.</li><li>Connect USB and confirm Fastboot detects the exact serial. Do not unlock bootloader to perform basic diagnostics.</li><li>If no device appears: inspect cable/port and OS transport; if bootloader is locked, firmware writes may be restricted.</li></ol>
                </div>
                <div className="rounded border border-slate-700 p-3"><strong className="text-cyan-300">Samsung Download Mode</strong>
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs"><li>Phone state: powered off, USB disconnected; exact button sequence varies by Galaxy model.</li><li>On many modern Samsung phones, connect USB to the computer while holding both Volume Up + Volume Down. Read the warning screen and use its on-device instructions to enter Download Mode.</li><li>Check model number and bootloader binary revision before selecting any signed package. An Odin-compatible or authorized transport is required.</li><li>If no Download Mode: do not force an unrelated combo; use model-specific OEM instructions. Never assume an ADB connection qualifies Samsung flashing.</li></ol>
                </div>
                <div className="rounded border border-slate-700 p-3"><strong className="text-cyan-300">Qualcomm EDL (9008)</strong>
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs"><li>Phone state: an OEM-authorized emergency download state; there is no universal safe button combination.</li><li>Use the manufacturer's supported service/recovery procedure for this exact model; some devices do not allow public EDL flashing.</li><li>On Mac, confirm a Qualcomm 9008 USB descriptor, then check authorized OEM programmer, matching firmware and partition manifest.</li><li>If 9008 absent: this is not an EDL session. If programmer/auth fails: stop; do not substitute a mismatched Firehose loader.</li></ol>
                </div>
                <div className="rounded border border-slate-700 p-3"><strong className="text-cyan-300">MediaTek VCOM / Preloader / BROM</strong>
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs"><li>Phone state: powered off before manufacturer-documented preloader entry; exact key/USB timing varies by phone.</li><li>Follow the exact OEM procedure. Some MediaTek devices briefly enumerate when plugged in while off, sometimes with a documented volume-key hold.</li><li>Verify the detected USB interface and legitimate download-agent authorization; inspect firmware SKU and partition layout.</li><li>If the device disappears quickly: that may be normal preloader timing, not an app crash. If authorization is denied, stop and follow OEM service guidance.</li></ol>
                </div>
                <div className="rounded border border-slate-700 p-3"><strong className="text-cyan-300">Recovery / OTA installation</strong>
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs"><li>Phone state: OEM recovery menu, not normal Android or Fastboot.</li><li>Use the manufacturer's model-specific recovery button procedure. Menu navigation is usually through volume keys and Power, but varies.</li><li>Only apply an exact model-compatible officially signed full OTA using an OEM-supported method.</li><li>If signature verification or version checks fail: stop; never force an update or wipe data to hide a mismatch.</li></ol>
                </div>
              </div>
              <p className="mt-3 text-amber-300">A mode being detected is not the same as a qualified flash. For exact button combinations, first confirm the model because the wrong combination can boot an unrelated mode. Security-protected or managed devices require owner/admin authorization.</p>
            </details>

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
                          setRecoveryPlan(null);
                          setRecoveryJob(null);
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
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRecoveryKind('qualcomm-edl');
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
                    <div className="mt-1 text-xs text-slate-500">
                      {recoveryJob.operations.length} normalized partition operation(s) · {recoveryJob.artifactDigests.length} hashed artifact(s)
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
                    <span className={recoveryJob.executorQualified ? 'rounded bg-emerald-950 px-2 py-1 text-xs text-emerald-300' : 'rounded bg-amber-950 px-2 py-1 text-xs text-amber-300'}>
                      {recoveryJob.executorQualified ? 'executor qualified' : 'executor not yet physically qualified'}
                    </span>
                  </div>
                </div>

                <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
                  {[
                    ['Artifacts hashed', recoveryJob.artifactDigests.length > 0],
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
                  </div>
                </div>

                <details className="mt-3 rounded border border-slate-800 bg-slate-950/50 p-3">
                  <summary className="cursor-pointer text-xs text-slate-300">Artifact hashes and normalized partition operations</summary>
                  <div className="mt-3 space-y-2">
                    {recoveryJob.artifactDigests.map((artifact) => (
                      <div key={artifact.path} className="font-mono text-[10px] text-slate-500">
                        <div>{artifact.role}: {artifact.sha256}</div>
                        <div className="truncate" title={artifact.path}>{artifact.path}</div>
                      </div>
                    ))}
                    <div className="mt-3 max-h-48 overflow-auto rounded border border-slate-800">
                      {recoveryJob.operations.map((operation, index) => (
                        <div key={`${operation.filename}-${index}`} className="border-b border-slate-800 px-3 py-2 text-[11px] last:border-b-0">
                          <span className="font-mono text-slate-200">{operation.partitionName || 'unnamed'}</span>
                          <span className="ml-2 text-slate-500">{operation.filename}</span>
                          {operation.length != null && <span className="ml-2 text-slate-600">{formatBytes(operation.length)}</span>}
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

          <section className="mb-4 rounded-lg border border-slate-800 bg-slate-900/60 p-5">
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

          <JobHistory jobs={workflowJobs} adb={adbDevices} busy={transferBusy} nativeRuntime={nativeRuntime}
            onRefresh={() => void refreshJobs()} onRetry={(id) => void retryJob(id)}
            onExport={(id) => void (async () => { try { const path = await exportWorkflowReceipt(id); if (path) setAdbOutput(`Repair receipt saved: ${path}`); } catch (error) { setNativeError(String(error)); } })()} />

          <section className="rounded-lg border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-white">Media Transfer Protocol</h2>
                <p className="mt-1 max-w-2xl text-sm text-slate-400">
                  Real Android file access. USB debugging is not required. Unlock the phone and choose File transfer
                  or Android Auto when Android asks what the USB connection should do.
                </p>
              </div>
              <span className={`rounded px-2 py-1 text-xs font-medium ${
                mtp ? 'bg-emerald-950 text-emerald-300' : 'bg-slate-800 text-slate-400'
              }`}>
                {mtp ? 'MTP connected' : 'No MTP session'}
              </span>
            </div>

            {!mtp ? (
              <div className="mt-5 rounded border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-400">
                BobFWTools sees MTP independently from ADB. If the phone is physically visible at left but no
                MTP session appears, unlock the phone and switch its USB preference to File transfer.
              </div>
            ) : (
              <>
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
                        disabled={transferBusy}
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
                          disabled={transferBusy}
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
                              disabled={transferBusy}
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
                      disabled={transferBusy}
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
                    <span className="text-xs text-slate-600">{mtpObjects.length} objects</span>
                  </div>
                  <div className="mt-2 overflow-hidden rounded border border-slate-800">
                    {mtpObjects.length === 0 ? (
                      <div className="bg-slate-950/60 p-4 text-sm text-slate-500">
                        This folder is empty or returned no visible objects.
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
                                disabled={transferBusy}
                                onClick={() => void openMtpFolder(object.path)}
                                className="rounded border border-slate-700 px-2 py-1 text-xs text-cyan-300 disabled:opacity-50 hover:bg-slate-800"
                              >
                                Open
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={transferBusy}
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

          <section className="mt-4 rounded-lg border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-white">Live workflow capability matrix</h2>
                <p className="mt-1 text-sm text-slate-400">
                  These are connection prerequisites, not successful execution tests. A supported transport does not confirm an action completed.
                </p>
              </div>
              {capabilities && (
                <span className="text-xs text-slate-500">
                  Scanned {scannedAt} · USB {capabilities.usbDevicesSeen} · ADB {capabilities.adbDevicesSeen} · MTP {capabilities.mtpConnected ? 'yes' : 'no'}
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
                      {workflow.enabled ? 'transport ready · untested' : 'transport unavailable'}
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

          <section className="mt-4 rounded-lg border border-slate-800 bg-slate-900/60 p-5">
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
        </main>
      </div>
    </div>
  );
}
