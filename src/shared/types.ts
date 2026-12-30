export type ResearchStage =
  | 'ideation'
  | 'literature'
  | 'experiment'
  | 'writing'
  | 'submission'
  | 'published';

export type TaskPriority = 'critical' | 'high' | 'medium' | 'low';

export interface ResearchProject {
  id: string;
  title: string;
  code: string;
  venue: string;
  color: string;
  status: 'active' | 'paused' | 'archived';
  deadline?: string;
  codePath?: string;
  paperPath?: string;
  externalUrl?: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface MilestoneItem {
  id: string;
  title: string;
  completed: boolean;
  completedAt?: string;
}

export interface ResearchTask {
  id: string;
  projectId: string;
  title: string;
  description: string;
  stage: ResearchStage;
  priority: TaskPriority;
  progress: number;
  milestones: MilestoneItem[];
  deadline?: string;
  tags: string[];
  estimatedHours?: number;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface WatchedProcess {
  id: string;
  pid: number;
  name: string;
  command: string;
  projectId?: string;
  taskId?: string;
  preventSleep: boolean;
  startedWatchingAt: string;
  finishedAt?: string;
  lastCpuPct: number;
  lastMemMb: number;
  lastElapsed: string;
  status: 'running' | 'exited';
}

export interface ManagedExperimentRun {
  id: string;
  title: string;
  command: string;
  cwd: string;
  projectId?: string;
  taskId?: string;
  pid?: number;
  preventSleep: boolean;
  status: 'running' | 'completed' | 'failed' | 'stopped';
  exitCode?: number | null;
  startedAt: string;
  finishedAt?: string;
  logs: string[];
}

export interface FocusSession {
  id: string;
  projectId?: string;
  taskId?: string;
  durationMinutes: number;
  completedMinutes: number;
  startedAt: string;
  endedAt: string;
  completed: boolean;
  note?: string;
}

export interface ExperimentNote {
  id: string;
  projectId?: string;
  taskId?: string;
  title: string;
  contentMarkdown: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLogEntry {
  date: string; // YYYY-MM-DD
  focusMinutes: number;
  tasksCompleted: number;
  milestonesCompleted: number;
  experimentsRun: number;
  notesWritten: number;
}

export interface PowerAlertSettings {
  lowBatteryThreshold: number;
  highChargeThreshold: number;
  alertsEnabled: boolean;
}

export interface WorkbenchData {
  version: 1;
  theme: 'dark' | 'light';
  projects: ResearchProject[];
  tasks: ResearchTask[];
  focusSessions: FocusSession[];
  notes: ExperimentNote[];
  activityLog: ActivityLogEntry[];
  experimentHistory: ManagedExperimentRun[];
  powerAlerts: PowerAlertSettings;
}

export interface CpuTelemetry {
  brand: string;
  coreCount: number;
  totalPct: number;
  userPct: number;
  sysPct: number;
  perCorePct: number[];
  loadAvg: [number, number, number];
}

export interface MemoryTelemetry {
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  appBytes: number;
  wiredBytes: number;
  compressedBytes: number;
  cachedBytes: number;
  usedPct: number;
  swapOuts: number;
  pressure: 'normal' | 'warn' | 'critical';
}

export interface DiskTelemetry {
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  systemBytes: number;
  userDataBytes: number;
  otherVolumesBytes: number;
  usedPct: number;
}

export interface NetworkTelemetry {
  primaryInterface: string;
  rxBytesPerSec: number;
  txBytesPerSec: number;
  totalRxBytes: number;
  totalTxBytes: number;
}

export interface BatteryTelemetry {
  hasBattery: boolean;
  percentage: number;
  isCharging: boolean;
  onACPower: boolean;
  fullyCharged: boolean;
  wattage: number; // positive = charging, negative = discharging
  voltageV: number;
  amperageMa: number; // signed mA
  cellVoltagesV: number[];
  temperatureC: number;
  cycleCount: number;
  nominalHealthPct: number; // system_profiler Maximum Capacity %
  rawCurrentMah: number;
  rawMaxMah: number;
  designMah: number;
  rawHealthPct: number; // rawMaxMah / designMah * 100
  condition: string;
  timeRemainingMinutes: number | null;
}

export interface ProcessInfo {
  pid: number;
  cpuPct: number;
  memPct: number;
  rssMb: number;
  elapsed: string;
  name: string;
  command: string;
}

export interface PowerControlState {
  caffeinateActive: boolean;
  caffeinateMode: 'system' | 'display' | null;
  caffeinateEndsAt: number | null;
  caffeinateWaitPid: number | null;
  lowPowerMode: boolean;
  smcToolInstalled: boolean;
  smcToolPath: string | null;
  smcChargeLimit: number | null;
  smcStatusText: string;
}

export interface DirectoryScanEntry {
  name: string;
  path: string;
  bytes: number;
  pct: number;
}

export interface DirectoryScanResult {
  rootPath: string;
  scannedAt: string;
  totalScannedBytes: number;
  entries: DirectoryScanEntry[];
}

export interface TelemetryHistoryPoint {
  timestamp: number;
  cpuPct: number;
  memPct: number;
  batteryWattage: number;
  batteryPct: number;
  netRxKbps: number;
  netTxKbps: number;
}

export interface SystemTelemetrySnapshot {
  timestamp: number;
  hostname: string;
  macosVersion: string;
  uptimeSeconds: number;
  cpu: CpuTelemetry;
  memory: MemoryTelemetry;
  disk: DiskTelemetry;
  network: NetworkTelemetry;
  battery: BatteryTelemetry;
  topProcesses: ProcessInfo[];
  powerControl: PowerControlState;
  history: TelemetryHistoryPoint[];
}

export interface ExperimentEventPayload {
  watchedProcesses: WatchedProcess[];
  managedRuns: ManagedExperimentRun[];
}

export interface SmcInstallProgress {
  line: string;
  done: boolean;
  success?: boolean;
}

export interface ActionResult {
  ok: boolean;
  message: string;
  cancelled?: boolean;
}

export interface FocusTimerStatusPayload {
  active: boolean;
  remainingSeconds: number;
  taskTitle?: string;
}

export interface WorkbenchAPI {
  // Data store
  getData: () => Promise<WorkbenchData>;
  saveData: (data: WorkbenchData) => Promise<WorkbenchData>;
  resetData: (mode: 'empty' | 'sample') => Promise<WorkbenchData>;
  exportDataJson: () => Promise<ActionResult>;
  importDataJson: () => Promise<{ ok: boolean; message: string; data?: WorkbenchData }>;
  exportWeeklyReport: () => Promise<ActionResult>;
  exportNoteMarkdown: (title: string, content: string) => Promise<ActionResult>;

  // Telemetry & filesystem
  getTelemetry: () => Promise<SystemTelemetrySnapshot>;
  onTelemetry: (cb: (snapshot: SystemTelemetrySnapshot) => void) => () => void;
  scanDirectory: (targetPath?: string) => Promise<{ ok: boolean; result?: DirectoryScanResult; message?: string }>;
  selectDirectory: (title?: string) => Promise<string | null>;
  selectFile: (title?: string) => Promise<string | null>;
  openPath: (targetPath: string) => Promise<ActionResult>;
  revealInFinder: (targetPath: string) => Promise<ActionResult>;
  openInTerminal: (dirPath: string) => Promise<ActionResult>;
  openExternalUrl: (url: string) => Promise<ActionResult>;
  listProcesses: () => Promise<ProcessInfo[]>;

  // Experiment monitoring
  getExperimentState: () => Promise<ExperimentEventPayload>;
  onExperimentEvent: (cb: (payload: ExperimentEventPayload) => void) => () => void;
  watchProcess: (input: {
    pid: number;
    name: string;
    command: string;
    projectId?: string;
    taskId?: string;
    preventSleep: boolean;
  }) => Promise<ExperimentEventPayload>;
  unwatchProcess: (id: string) => Promise<ExperimentEventPayload>;
  startManagedExperiment: (input: {
    title: string;
    command: string;
    cwd: string;
    projectId?: string;
    taskId?: string;
    preventSleep: boolean;
  }) => Promise<{ ok: boolean; message: string; state?: ExperimentEventPayload }>;
  stopManagedExperiment: (id: string) => Promise<ExperimentEventPayload>;
  clearFinishedExperiments: () => Promise<ExperimentEventPayload>;

  // Focus timer sync
  syncFocusTimer: (status: FocusTimerStatusPayload) => void;
  notifyFocusComplete: (input: { taskTitle?: string; minutes: number }) => void;

  // Power & process control
  setCaffeinate: (input: {
    enabled: boolean;
    mode?: 'system' | 'display';
    durationMinutes?: number | null;
    waitPid?: number | null;
  }) => Promise<ActionResult>;
  setLowPowerMode: (enabled: boolean) => Promise<ActionResult>;
  getSmcStatus: () => Promise<PowerControlState>;
  setSmcChargeLimit: (limitPct: number) => Promise<ActionResult>;
  installSmcTool: () => Promise<ActionResult>;
  onSmcInstallProgress: (cb: (progress: SmcInstallProgress) => void) => () => void;
  terminateProcess: (pid: number, force?: boolean) => Promise<ActionResult>;

  // Lifecycle & meta
  getDefaultPaths: () => Promise<{ homeDir: string; cacheDir: string; workspaceDir: string; appVersion: string }>;
  signalRendererReady: () => void;
}

declare global {
  interface Window {
    workbench: WorkbenchAPI;
  }
}

export const RESEARCH_STAGES: { id: ResearchStage; label: string; shortLabel: string; color: string }[] = [
  { id: 'ideation', label: '立项构思', shortLabel: '立项', color: '#a78bfa' },
  { id: 'literature', label: '文献调研', shortLabel: '调研', color: '#38bdf8' },
  { id: 'experiment', label: '实验代码', shortLabel: '实验', color: '#f59e0b' },
  { id: 'writing', label: '论文撰写', shortLabel: '撰写', color: '#ec4899' },
  { id: 'submission', label: '投稿返修', shortLabel: '投稿', color: '#6366f1' },
  { id: 'published', label: '已发表/归档', shortLabel: '归档', color: '#10b981' },
];

export const PRIORITY_META: Record<TaskPriority, { label: string; color: string; bg: string }> = {
  critical: { label: '紧急', color: '#f43f5e', bg: 'rgba(244,63,94,0.16)' },
  high: { label: '高优', color: '#f59e0b', bg: 'rgba(245,158,11,0.16)' },
  medium: { label: '中优', color: '#38bdf8', bg: 'rgba(56,189,248,0.16)' },
  low: { label: '低优', color: '#94a3b8', bg: 'rgba(148,163,184,0.16)' },
};
