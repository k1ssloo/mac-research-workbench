import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BrowserWindow,
  Notification,
  app,
  dialog,
  ipcMain,
  nativeImage,
  shell,
} from 'electron';
import type { ActionResult, SystemTelemetrySnapshot, WorkbenchData } from '../src/shared/types';
import { ExperimentMonitorService } from './services/experimentMonitor';
import { PowerControlService } from './services/powerControl';
import { WorkbenchStore, generateMarkdownWeeklyReport } from './services/store';
import { TelemetryCollector } from './telemetry/collector';
import { WorkbenchTray } from './tray';

const isSmokeTest = process.env.WORKBENCH_SMOKE_TEST === '1';

let mainWindow: BrowserWindow | null = null;
let store: WorkbenchStore;
let powerControl: PowerControlService;
let collector: TelemetryCollector;
let experimentMonitor: ExperimentMonitorService;
let tray: WorkbenchTray | null = null;
let telemetryTimer: NodeJS.Timeout | null = null;
let isQuitting = false;

let lastLowBatteryAlertAt = 0;
let lastHighChargeAlertAt = 0;

function getAssetsDir(): string {
  const candidates = [
    path.join(app.getAppPath(), 'assets'),
    path.join(__dirname, '../assets'),
    path.resolve('assets'),
  ];
  return candidates.find((c) => fs.existsSync(c)) || candidates[0];
}

function sendNotification(title: string, body: string): void {
  if (isSmokeTest || !Notification.isSupported()) return;
  try {
    new Notification({ title, body, silent: false }).show();
  } catch {
    // Non-fatal
  }
}

function checkBatteryAlerts(snapshot: SystemTelemetrySnapshot): void {
  if (!snapshot.battery.hasBattery) return;
  const settings = store.load().powerAlerts;
  if (!settings.alertsEnabled) return;

  const now = Date.now();
  const cooldown = 15 * 60_000;

  if (
    !snapshot.battery.isCharging &&
    !snapshot.battery.onACPower &&
    snapshot.battery.percentage <= settings.lowBatteryThreshold &&
    now - lastLowBatteryAlertAt > cooldown
  ) {
    lastLowBatteryAlertAt = now;
    sendNotification(
      '科研工作台 · 低电量提醒',
      `当前电量仅 ${snapshot.battery.percentage}%，建议连接电源以保障实验任务稳定运行。`
    );
  }

  if (
    snapshot.battery.isCharging &&
    snapshot.battery.percentage >= settings.highChargeThreshold &&
    now - lastHighChargeAlertAt > cooldown
  ) {
    lastHighChargeAlertAt = now;
    sendNotification(
      '科研工作台 · 充电保护提醒',
      `当前电量已充至 ${snapshot.battery.percentage}%（阈值 ${settings.highChargeThreshold}%），可考虑拔电或开启 80% SMC 充电上限。`
    );
  }
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createWindow(): void {
  const assetsDir = getAssetsDir();
  const iconPath = path.join(assetsDir, 'icon.png');
  const icon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : undefined;

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1080,
    minHeight: 700,
    show: !isSmokeTest,
    title: '科研任务工作台',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 16 },
    backgroundColor: '#070B14',
    icon,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (process.platform === 'darwin' && icon && !icon.isEmpty() && !isSmokeTest) {
    app.dock?.setIcon(icon);
  }

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist-renderer/index.html'));
  }

  mainWindow.on('close', (event) => {
    if (!isQuitting && !isSmokeTest && process.platform === 'darwin') {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function broadcastTelemetry(): Promise<SystemTelemetrySnapshot> {
  const snapshot = await collector.collect();
  checkBatteryAlerts(snapshot);
  const expState = experimentMonitor.getState();
  const activeCount =
    expState.watchedProcesses.filter((w) => w.status === 'running').length +
    expState.managedRuns.filter((r) => r.status === 'running').length;

  tray?.updateTelemetry(snapshot, activeCount);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('telemetry:update', snapshot);
  }
  return snapshot;
}

function registerIpcHandlers(): void {
  // Store
  ipcMain.handle('store:get', () => store.load());
  ipcMain.handle('store:save', (_e, data: WorkbenchData) => store.save(data));
  ipcMain.handle('store:reset', (_e, mode: 'empty' | 'sample') => store.reset(mode));

  ipcMain.handle('store:export-json', async (): Promise<ActionResult> => {
    const res = await dialog.showSaveDialog({
      title: '导出科研工作台数据备份',
      defaultPath: `research-workbench-backup-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) {
      return { ok: false, cancelled: true, message: '已取消导出' };
    }
    fs.writeFileSync(res.filePath, JSON.stringify(store.load(), null, 2), 'utf-8');
    return { ok: true, message: `已导出备份至 ${res.filePath}` };
  });

  ipcMain.handle('store:import-json', async () => {
    const res = await dialog.showOpenDialog({
      title: '导入科研工作台数据备份',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (res.canceled || res.filePaths.length === 0) {
      return { ok: false, message: '已取消导入' };
    }
    try {
      const raw = fs.readFileSync(res.filePaths[0], 'utf-8');
      const parsed = JSON.parse(raw) as WorkbenchData;
      const saved = store.save(parsed);
      return { ok: true, message: '备份数据导入成功', data: saved };
    } catch (err) {
      return { ok: false, message: `导入失败: ${(err as Error).message}` };
    }
  });

  ipcMain.handle('store:export-weekly-report', async (): Promise<ActionResult> => {
    const res = await dialog.showSaveDialog({
      title: '导出 Markdown 科研周报',
      defaultPath: `科研周报-${new Date().toISOString().slice(0, 10)}.md`,
      filters: [{ name: 'Markdown', extensions: ['md'] }],
    });
    if (res.canceled || !res.filePath) {
      return { ok: false, cancelled: true, message: '已取消导出' };
    }
    const md = generateMarkdownWeeklyReport(store.load(), collector.getLastSnapshot());
    fs.writeFileSync(res.filePath, md, 'utf-8');
    return { ok: true, message: `周报已保存至 ${res.filePath}` };
  });

  ipcMain.handle(
    'store:export-note-md',
    async (_e, payload: { title: string; content: string }): Promise<ActionResult> => {
      const safeName = (payload.title || 'note').replace(/[\\/:*?"<>|]/g, '_');
      const res = await dialog.showSaveDialog({
        title: '导出实验笔记',
        defaultPath: `${safeName}.md`,
        filters: [{ name: 'Markdown', extensions: ['md'] }],
      });
      if (res.canceled || !res.filePath) {
        return { ok: false, cancelled: true, message: '已取消导出' };
      }
      fs.writeFileSync(res.filePath, payload.content, 'utf-8');
      return { ok: true, message: `笔记已导出至 ${res.filePath}` };
    }
  );

  // Telemetry & filesystem
  ipcMain.handle('telemetry:get', async () => {
    const cached = collector.getLastSnapshot();
    if (cached && Date.now() - cached.timestamp < 1500) return cached;
    return collector.collect();
  });

  ipcMain.handle('fs:scan-dir', async (_e, targetPath?: string) => {
    try {
      const dir = targetPath || path.join(os.homedir(), '.cache');
      const result = await collector.scanDirectorySizes(dir);
      return { ok: true, result };
    } catch (err) {
      return { ok: false, message: `扫描目录失败: ${(err as Error).message}` };
    }
  });

  ipcMain.handle('fs:select-dir', async (_e, title?: string) => {
    const res = await dialog.showOpenDialog({
      title: title || '选择本地目录',
      properties: ['openDirectory'],
    });
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0];
  });

  ipcMain.handle('fs:select-file', async (_e, title?: string) => {
    const res = await dialog.showOpenDialog({
      title: title || '选择论文或文件',
      properties: ['openFile'],
    });
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0];
  });

  ipcMain.handle('fs:open-path', async (_e, targetPath: string): Promise<ActionResult> => {
    if (!targetPath) return { ok: false, message: '路径为空' };
    const errStr = await shell.openPath(targetPath);
    return errStr ? { ok: false, message: errStr } : { ok: true, message: '已打开' };
  });

  ipcMain.handle('fs:reveal-finder', (_e, targetPath: string): ActionResult => {
    if (!targetPath) return { ok: false, message: '路径为空' };
    shell.showItemInFolder(targetPath);
    return { ok: true, message: '已在 Finder 中显示' };
  });

  ipcMain.handle('fs:open-terminal', async (_e, dirPath: string): Promise<ActionResult> => {
    if (!dirPath) return { ok: false, message: '未配置代码目录' };
    return new Promise((resolve) => {
      execFile('/usr/bin/open', ['-a', 'Terminal', dirPath], (err) => {
        if (err) resolve({ ok: false, message: err.message });
        else resolve({ ok: true, message: '已在终端中打开目录' });
      });
    });
  });

  ipcMain.handle('shell:open-url', async (_e, url: string): Promise<ActionResult> => {
    if (!url || !/^https?:\/\//i.test(url)) {
      return { ok: false, message: '仅支持打开 http/https 链接' };
    }
    await shell.openExternal(url);
    return { ok: true, message: '已在浏览器中打开' };
  });

  ipcMain.handle('process:list', () => collector.listProcesses());

  // Experiments
  ipcMain.handle('exp:state', () => experimentMonitor.getState());
  ipcMain.handle('exp:watch', (_e, input) => experimentMonitor.watchProcess(input));
  ipcMain.handle('exp:unwatch', (_e, id: string) => experimentMonitor.unwatchProcess(id));
  ipcMain.handle('exp:start-managed', (_e, input) => {
    store.recordDailyActivity({ experimentsRun: 1 });
    return experimentMonitor.startManagedExperiment(input);
  });
  ipcMain.handle('exp:stop-managed', (_e, id: string) => experimentMonitor.stopManagedExperiment(id));
  ipcMain.handle('exp:clear-finished', () => experimentMonitor.clearFinished());

  // Focus timer
  ipcMain.on('focus:sync', (_e, status) => {
    tray?.updateFocusTimer(status);
  });
  ipcMain.on('focus:complete', (_e, input: { taskTitle?: string; minutes: number }) => {
    sendNotification(
      '科研专注已完成 🎉',
      `${input.taskTitle ? `任务「${input.taskTitle}」` : '本次专注'}已完成 ${input.minutes} 分钟！`
    );
  });

  // Power controls
  ipcMain.handle('power:caffeinate', async (_e, input) => {
    const res = powerControl.setCaffeinate(input);
    void broadcastTelemetry();
    return res;
  });

  ipcMain.handle('power:low-power-mode', async (_e, enabled: boolean) => {
    const res = await powerControl.setLowPowerMode(enabled);
    void broadcastTelemetry();
    return res;
  });

  ipcMain.handle('power:smc-status', async () => {
    const last = collector.getLastSnapshot();
    return powerControl.refreshSmcStatus(last?.powerControl.lowPowerMode ?? false);
  });

  ipcMain.handle('power:smc-limit', async (_e, limitPct: number) => {
    const res = await powerControl.setSmcChargeLimit(limitPct);
    void broadcastTelemetry();
    return res;
  });

  ipcMain.handle('power:smc-install', async () => {
    return powerControl.installSmcBatteryTool((progress) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('power:smc-install-progress', progress);
      }
    });
  });

  ipcMain.handle('process:terminate', (_e, payload: { pid: number; force?: boolean }) => {
    return powerControl.terminateProcess(payload.pid, payload.force);
  });

  ipcMain.handle('app:default-paths', () => ({
    homeDir: os.homedir(),
    cacheDir: path.join(os.homedir(), '.cache'),
    workspaceDir: app.isPackaged ? os.homedir() : process.cwd(),
    appVersion: app.getVersion(),
  }));

  ipcMain.on('app:renderer-ready', () => {
    if (isSmokeTest) {
      void runSmokeVerification();
    }
  });
}

let smokeStarted = false;
async function runSmokeVerification(): Promise<void> {
  if (smokeStarted) return;
  smokeStarted = true;
  try {
    const snap = await collector.collect();
    const domCheck = await mainWindow?.webContents.executeJavaScript(
      `({ title: document.title, rootLen: document.getElementById('root')?.innerHTML?.length || 0, hasWorkbenchApi: typeof window.workbench === 'object' })`
    );

    const summary = {
      macosVersion: snap.macosVersion,
      cpuBrand: snap.cpu.brand,
      cores: snap.cpu.coreCount,
      cpuPct: snap.cpu.totalPct,
      memUsedPct: snap.memory.usedPct,
      diskTotalGb: Math.round((snap.disk.totalBytes / 1073741824) * 10) / 10,
      diskAvailableGb: Math.round((snap.disk.availableBytes / 1073741824) * 10) / 10,
      hasBattery: snap.battery.hasBattery,
      batteryPct: snap.battery.percentage,
      batteryWattage: snap.battery.wattage,
      batteryHealthPct: snap.battery.nominalHealthPct,
      batteryTempC: snap.battery.temperatureC,
      domCheck,
    };

    if (!domCheck?.hasWorkbenchApi || (domCheck?.rootLen ?? 0) < 100) {
      console.error('SMOKE_TEST_FAIL renderer DOM not mounted properly', JSON.stringify(summary));
      app.exit(1);
      return;
    }

    if (snap.cpu.coreCount <= 0 || snap.memory.totalBytes <= 0 || snap.disk.totalBytes <= 0) {
      console.error('SMOKE_TEST_FAIL invalid telemetry snapshot', JSON.stringify(summary));
      app.exit(1);
      return;
    }

    console.log('SMOKE_TEST_OK', JSON.stringify(summary));
    app.exit(0);
  } catch (err) {
    console.error('SMOKE_TEST_FAIL', (err as Error).message);
    app.exit(1);
  }
}

app.whenReady().then(async () => {
  store = new WorkbenchStore(app.getPath('userData'));
  powerControl = new PowerControlService();
  collector = new TelemetryCollector((lowPowerMode) => powerControl.getState(lowPowerMode));
  experimentMonitor = new ExperimentMonitorService({
    onChange: (payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('exp:update', payload);
      }
      const last = collector.getLastSnapshot();
      if (last) {
        const activeCount =
          payload.watchedProcesses.filter((w) => w.status === 'running').length +
          payload.managedRuns.filter((r) => r.status === 'running').length;
        tray?.updateTelemetry(last, activeCount);
      }
    },
    onExperimentFinished: (info) => {
      sendNotification(
        `实验监控通知 · ${info.status}`,
        `「${info.title}」${info.durationText ? `（耗时 ${info.durationText}）` : ''}已${info.status}。`
      );
    },
  });

  registerIpcHandlers();
  createWindow();

  if (!isSmokeTest) {
    tray = new WorkbenchTray(getAssetsDir(), {
      onOpenWindow: () => showMainWindow(),
      onSetCaffeinate: (enabled, mode, durationMinutes) => {
        powerControl.setCaffeinate({ enabled, mode, durationMinutes });
        void broadcastTelemetry();
      },
      onQuit: () => {
        isQuitting = true;
        app.quit();
      },
    });
    tray.create();
    experimentMonitor.start();
    void powerControl.refreshSmcStatus();
    void broadcastTelemetry();
    telemetryTimer = setInterval(() => {
      void broadcastTelemetry();
    }, 2500);
  } else {
    // Safety timeout in smoke test mode
    setTimeout(() => {
      if (!smokeStarted) {
        console.error('SMOKE_TEST_TIMEOUT waiting for renderer-ready signal');
        app.exit(1);
      }
    }, 20_000);
  }

  app.on('activate', () => {
    showMainWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  if (telemetryTimer) {
    clearInterval(telemetryTimer);
    telemetryTimer = null;
  }
  experimentMonitor?.stop();
  powerControl?.cleanup();
  tray?.destroy();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' || isSmokeTest) {
    app.quit();
  }
});
