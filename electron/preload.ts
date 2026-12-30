import { contextBridge, ipcRenderer } from 'electron';
import type {
  ExperimentEventPayload,
  FocusTimerStatusPayload,
  SmcInstallProgress,
  SystemTelemetrySnapshot,
  WorkbenchAPI,
  WorkbenchData,
} from '../src/shared/types';

const api: WorkbenchAPI = {
  getData: () => ipcRenderer.invoke('store:get'),
  saveData: (data: WorkbenchData) => ipcRenderer.invoke('store:save', data),
  resetData: (mode) => ipcRenderer.invoke('store:reset', mode),
  exportDataJson: () => ipcRenderer.invoke('store:export-json'),
  importDataJson: () => ipcRenderer.invoke('store:import-json'),
  exportWeeklyReport: () => ipcRenderer.invoke('store:export-weekly-report'),
  exportNoteMarkdown: (title, content) => ipcRenderer.invoke('store:export-note-md', { title, content }),

  getTelemetry: () => ipcRenderer.invoke('telemetry:get'),
  onTelemetry: (cb: (snapshot: SystemTelemetrySnapshot) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, snapshot: SystemTelemetrySnapshot) => cb(snapshot);
    ipcRenderer.on('telemetry:update', handler);
    return () => ipcRenderer.removeListener('telemetry:update', handler);
  },
  scanDirectory: (targetPath) => ipcRenderer.invoke('fs:scan-dir', targetPath),
  selectDirectory: (title) => ipcRenderer.invoke('fs:select-dir', title),
  selectFile: (title) => ipcRenderer.invoke('fs:select-file', title),
  openPath: (targetPath) => ipcRenderer.invoke('fs:open-path', targetPath),
  revealInFinder: (targetPath) => ipcRenderer.invoke('fs:reveal-finder', targetPath),
  openInTerminal: (dirPath) => ipcRenderer.invoke('fs:open-terminal', dirPath),
  openExternalUrl: (url) => ipcRenderer.invoke('shell:open-url', url),
  listProcesses: () => ipcRenderer.invoke('process:list'),

  getExperimentState: () => ipcRenderer.invoke('exp:state'),
  onExperimentEvent: (cb: (payload: ExperimentEventPayload) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: ExperimentEventPayload) => cb(payload);
    ipcRenderer.on('exp:update', handler);
    return () => ipcRenderer.removeListener('exp:update', handler);
  },
  watchProcess: (input) => ipcRenderer.invoke('exp:watch', input),
  unwatchProcess: (id) => ipcRenderer.invoke('exp:unwatch', id),
  startManagedExperiment: (input) => ipcRenderer.invoke('exp:start-managed', input),
  stopManagedExperiment: (id) => ipcRenderer.invoke('exp:stop-managed', id),
  clearFinishedExperiments: () => ipcRenderer.invoke('exp:clear-finished'),

  syncFocusTimer: (status: FocusTimerStatusPayload) => ipcRenderer.send('focus:sync', status),
  notifyFocusComplete: (input) => ipcRenderer.send('focus:complete', input),

  setCaffeinate: (input) => ipcRenderer.invoke('power:caffeinate', input),
  setLowPowerMode: (enabled) => ipcRenderer.invoke('power:low-power-mode', enabled),
  getSmcStatus: () => ipcRenderer.invoke('power:smc-status'),
  setSmcChargeLimit: (limitPct) => ipcRenderer.invoke('power:smc-limit', limitPct),
  installSmcTool: () => ipcRenderer.invoke('power:smc-install'),
  onSmcInstallProgress: (cb: (progress: SmcInstallProgress) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: SmcInstallProgress) => cb(progress);
    ipcRenderer.on('power:smc-install-progress', handler);
    return () => ipcRenderer.removeListener('power:smc-install-progress', handler);
  },
  terminateProcess: (pid, force) => ipcRenderer.invoke('process:terminate', { pid, force }),

  getDefaultPaths: () => ipcRenderer.invoke('app:default-paths'),
  signalRendererReady: () => ipcRenderer.send('app:renderer-ready'),
};

contextBridge.exposeInMainWorld('workbench', api);
