import fs from 'node:fs';
import path from 'node:path';
import { Menu, Tray, nativeImage } from 'electron';
import type { FocusTimerStatusPayload, SystemTelemetrySnapshot } from '../src/shared/types';

export interface TrayHandlers {
  onOpenWindow: () => void;
  onSetCaffeinate: (enabled: boolean, mode?: 'system' | 'display', durationMinutes?: number | null) => void;
  onQuit: () => void;
}

function formatDurationMMSS(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export class WorkbenchTray {
  private tray: Tray | null = null;
  private lastSnapshot: SystemTelemetrySnapshot | null = null;
  private activeExperimentsCount = 0;
  private focusTimer: FocusTimerStatusPayload = { active: false, remainingSeconds: 0 };

  constructor(
    private readonly assetsDir: string,
    private readonly handlers: TrayHandlers
  ) {}

  create(): void {
    if (this.tray) return;

    const iconPath = path.join(this.assetsDir, 'trayTemplate.png');
    let image = fs.existsSync(iconPath)
      ? nativeImage.createFromPath(iconPath)
      : nativeImage.createEmpty();

    if (!image.isEmpty()) {
      image = image.resize({ width: 18, height: 18 });
      image.setTemplateImage(true);
    }

    this.tray = new Tray(image);
    this.tray.setToolTip('科研任务工作台 · Mac 状态与电量控制');
    this.tray.on('click', () => {
      this.handlers.onOpenWindow();
    });
    this.render();
  }

  updateTelemetry(snapshot: SystemTelemetrySnapshot, activeExperiments: number): void {
    this.lastSnapshot = snapshot;
    this.activeExperimentsCount = activeExperiments;
    this.render();
  }

  updateFocusTimer(status: FocusTimerStatusPayload): void {
    this.focusTimer = status;
    this.render();
  }

  private render(): void {
    if (!this.tray) return;
    const snap = this.lastSnapshot;

    // Live menu bar title
    const parts: string[] = [];
    if (this.focusTimer.active && this.focusTimer.remainingSeconds > 0) {
      parts.push(`专注 ${formatDurationMMSS(this.focusTimer.remainingSeconds)}`);
    }
    if (snap?.battery.hasBattery) {
      const sign = snap.battery.wattage > 0 ? '+' : '';
      parts.push(`${snap.battery.percentage}% ${sign}${snap.battery.wattage.toFixed(1)}W`);
    } else if (snap) {
      parts.push(`CPU ${Math.round(snap.cpu.totalPct)}%`);
    }
    this.tray.setTitle(parts.length > 0 ? ` ${parts.join(' · ')}` : '');

    const caffActive = snap?.powerControl.caffeinateActive ?? false;
    const menu = Menu.buildFromTemplate([
      {
        label: '打开科研任务工作台',
        click: () => this.handlers.onOpenWindow(),
      },
      { type: 'separator' },
      {
        label: snap
          ? `CPU: ${snap.cpu.totalPct.toFixed(1)}%  |  内存: ${snap.memory.usedPct.toFixed(1)}%`
          : '正在采集系统状态...',
        enabled: false,
      },
      {
        label: snap
          ? `磁盘可用: ${(snap.disk.availableBytes / 1073741824).toFixed(1)} GB  |  运行实验: ${this.activeExperimentsCount}`
          : '磁盘状态读取中...',
        enabled: false,
      },
      ...(snap?.battery.hasBattery
        ? [
            {
              label: `电池: ${snap.battery.percentage}% · ${snap.battery.wattage.toFixed(2)}W · 健康度 ${snap.battery.nominalHealthPct}%`,
              enabled: false,
            },
          ]
        : []),
      { type: 'separator' },
      {
        label: caffActive ? '✓ 防休眠运行中（点击关闭）' : '开启系统防休眠（持续）',
        click: () => this.handlers.onSetCaffeinate(!caffActive, 'system', null),
      },
      {
        label: '防休眠 2 小时（跑实验）',
        click: () => this.handlers.onSetCaffeinate(true, 'system', 120),
      },
      {
        label: '屏幕常亮 1 小时（文献阅读）',
        click: () => this.handlers.onSetCaffeinate(true, 'display', 60),
      },
      { type: 'separator' },
      {
        label: '退出科研任务工作台',
        click: () => this.handlers.onQuit(),
      },
    ]);

    this.tray.setContextMenu(menu);
  }

  destroy(): void {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }
}
