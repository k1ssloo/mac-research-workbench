import React, { useState } from 'react';
import {
  Activity,
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  Coffee,
  Cpu,
  Download,
  FileText,
  FlaskConical,
  Moon,
  RotateCcw,
  Sun,
  Timer,
  Upload,
} from 'lucide-react';
import type { SystemTelemetrySnapshot } from '../shared/types';
import { formatCountdownMMSS } from '../lib/format';

interface TopBarProps {
  telemetry: SystemTelemetrySnapshot | null;
  theme: 'dark' | 'light';
  activeExperiments: number;
  focusRemainingSeconds: number;
  focusActive: boolean;
  onToggleTheme: () => void;
  onToggleCaffeinate: () => void;
  onNavigate: (tab: string) => void;
  onExportJson: () => void;
  onImportJson: () => void;
  onExportWeeklyReport: () => void;
  onResetSample: () => void;
  onResetEmpty: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  telemetry,
  theme,
  activeExperiments,
  focusRemainingSeconds,
  focusActive,
  onToggleTheme,
  onToggleCaffeinate,
  onNavigate,
  onExportJson,
  onImportJson,
  onExportWeeklyReport,
  onResetSample,
  onResetEmpty,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);

  const batt = telemetry?.battery;
  const caffActive = telemetry?.powerControl.caffeinateActive ?? false;

  const BatteryIcon = !batt?.hasBattery
    ? BatteryFull
    : batt.isCharging
      ? BatteryCharging
      : batt.percentage <= 20
        ? BatteryLow
        : batt.percentage <= 60
          ? BatteryMedium
          : BatteryFull;

  const wattText = batt?.hasBattery
    ? `${batt.wattage > 0 ? '+' : ''}${batt.wattage.toFixed(1)}W`
    : '--';

  return (
    <header className="app-drag flex h-12 shrink-0 items-center justify-between border-b border-slate-700/20 px-4 pl-20 backdrop-blur-md">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-indigo-500 text-white shadow-sm">
            <FlaskConical className="h-3.5 w-3.5" />
          </div>
          <span className="text-sm font-semibold tracking-tight">科研任务工作台</span>
        </div>
        {telemetry && (
          <span className="hidden rounded-md border border-slate-700/25 bg-slate-800/30 px-2 py-0.5 text-[11px] font-medium opacity-75 lg:inline-block">
            {telemetry.cpu.brand} · macOS {telemetry.macosVersion}
          </span>
        )}
      </div>

      <div className="app-no-drag flex items-center gap-2">
        {focusActive && (
          <button
            onClick={() => onNavigate('experiments')}
            className="flex items-center gap-1.5 rounded-full border border-indigo-400/40 bg-indigo-500/15 px-2.5 py-1 text-xs font-medium text-indigo-300 transition hover:bg-indigo-500/25"
          >
            <Timer className="h-3.5 w-3.5 animate-pulse" />
            <span>专注 {formatCountdownMMSS(focusRemainingSeconds)}</span>
          </button>
        )}

        {activeExperiments > 0 && (
          <button
            onClick={() => onNavigate('experiments')}
            className="flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-300 transition hover:bg-amber-500/25"
          >
            <Activity className="h-3.5 w-3.5 animate-pulse" />
            <span>{activeExperiments} 实验运行中</span>
          </button>
        )}

        <button
          onClick={() => onNavigate('system')}
          title="查看 CPU 与内存全景监控"
          className="hidden items-center gap-2 rounded-full border border-slate-700/30 bg-slate-800/35 px-2.5 py-1 text-xs font-medium transition hover:border-sky-400/40 sm:flex"
        >
          <Cpu className="h-3.5 w-3.5 text-sky-400" />
          <span>{telemetry ? `${telemetry.cpu.totalPct.toFixed(0)}%` : '--'}</span>
          <span className="opacity-30">|</span>
          <span className="text-indigo-400">
            RAM {telemetry ? `${telemetry.memory.usedPct.toFixed(0)}%` : '--'}
          </span>
        </button>

        {batt?.hasBattery && (
          <button
            onClick={() => onNavigate('system')}
            title="查看电池健康与实时功率"
            className="flex items-center gap-1.5 rounded-full border border-slate-700/30 bg-slate-800/35 px-2.5 py-1 text-xs font-medium transition hover:border-emerald-400/40"
          >
            <BatteryIcon
              className={`h-3.5 w-3.5 ${
                batt.isCharging
                  ? 'text-emerald-400'
                  : batt.percentage <= 20
                    ? 'text-rose-400'
                    : 'text-emerald-400'
              }`}
            />
            <span>{batt.percentage}%</span>
            <span
              className={`text-[11px] font-mono ${
                batt.wattage > 0 ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {wattText}
            </span>
          </button>
        )}

        <button
          onClick={onToggleCaffeinate}
          title={caffActive ? '点击关闭防休眠' : '点击快速开启防休眠'}
          className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
            caffActive
              ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
              : 'border-slate-700/30 bg-slate-800/35 opacity-75 hover:opacity-100'
          }`}
        >
          <Coffee className="h-3.5 w-3.5" />
          <span className="hidden md:inline">{caffActive ? '防休眠中' : '防休眠'}</span>
        </button>

        <button
          onClick={onToggleTheme}
          title="切换深色 / 浅色外观"
          className="rounded-lg border border-slate-700/30 bg-slate-800/35 p-1.5 opacity-80 transition hover:opacity-100"
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5 text-amber-300" /> : <Moon className="h-3.5 w-3.5 text-indigo-500" />}
        </button>

        <div className="relative">
          <button
            onClick={() => setMenuOpen((o) => !o)}
            className="flex items-center gap-1 rounded-lg border border-slate-700/30 bg-slate-800/35 px-2.5 py-1.5 text-xs font-medium opacity-85 transition hover:opacity-100"
          >
            <Download className="h-3.5 w-3.5" />
            <span>数据</span>
          </button>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} />
              <div className="glass-panel absolute right-0 top-9 z-40 w-48 rounded-xl p-1.5 text-xs shadow-2xl">
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    onExportWeeklyReport();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-sky-500/15"
                >
                  <FileText className="h-3.5 w-3.5 text-sky-400" />
                  <span>导出 Markdown 周报</span>
                </button>
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    onExportJson();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-sky-500/15"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-400" />
                  <span>导出 JSON 数据备份</span>
                </button>
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    onImportJson();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-sky-500/15"
                >
                  <Upload className="h-3.5 w-3.5 text-indigo-400" />
                  <span>导入 JSON 数据备份</span>
                </button>
                <div className="my-1 border-t border-slate-700/25" />
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    onResetSample();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left opacity-80 hover:bg-amber-500/15 hover:text-amber-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>重置为示例科研数据</span>
                </button>
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    onResetEmpty();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-rose-400 hover:bg-rose-500/15"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>清空为全新工作台</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
