import React, { useEffect, useState } from 'react';
import {
  BatteryCharging,
  Bell,
  Coffee,
  Cpu,
  Download,
  FolderSearch,
  HardDrive,
  MemoryStick,
  Network,
  Power,
  ShieldAlert,
  Thermometer,
  Wifi,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DirectoryScanResult,
  PowerAlertSettings,
  SmcInstallProgress,
  SystemTelemetrySnapshot,
} from '../shared/types';
import { formatBytes, formatMinutesToHM, formatRate, formatUptime } from '../lib/format';

interface MacSystemPowerViewProps {
  telemetry: SystemTelemetrySnapshot | null;
  powerAlerts: PowerAlertSettings;
  onUpdatePowerAlerts: (next: PowerAlertSettings) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const MacSystemPowerView: React.FC<MacSystemPowerViewProps> = ({
  telemetry,
  powerAlerts,
  onUpdatePowerAlerts,
  onNotify,
}) => {
  const [scanResult, setScanResult] = useState<DirectoryScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [defaultPaths, setDefaultPaths] = useState<{ cacheDir: string; workspaceDir: string; homeDir: string } | null>(null);

  const [smcLimitDraft, setSmcLimitDraft] = useState(80);
  const [smcBusy, setSmcBusy] = useState(false);
  const [installLogs, setInstallLogs] = useState<string[]>([]);
  const [installingSmc, setInstallingSmc] = useState(false);

  const [procFilter, setProcFilter] = useState('');
  const [confirmKillPid, setConfirmKillPid] = useState<{ pid: number; name: string } | null>(null);
  const [lpmBusy, setLpmBusy] = useState(false);

  useEffect(() => {
    void window.workbench.getDefaultPaths().then((p) => {
      setDefaultPaths(p);
    });
    const unsub = window.workbench.onSmcInstallProgress((p: SmcInstallProgress) => {
      setInstallLogs((prev) => [...prev.slice(-80), p.line]);
      if (p.done) {
        setInstallingSmc(false);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (telemetry?.powerControl.smcChargeLimit) {
      setSmcLimitDraft(telemetry.powerControl.smcChargeLimit);
    }
  }, [telemetry?.powerControl.smcChargeLimit]);

  async function runScan(targetPath?: string) {
    setScanning(true);
    try {
      const res = await window.workbench.scanDirectory(targetPath);
      if (res.ok && res.result) {
        setScanResult(res.result);
      } else {
        onNotify(res.message || '目录扫描失败', true);
      }
    } finally {
      setScanning(false);
    }
  }

  async function chooseAndScan() {
    const dir = await window.workbench.selectDirectory('选择要分析磁盘空间占用的目录');
    if (dir) {
      await runScan(dir);
    }
  }

  async function handleCaffeinate(mode: 'system' | 'display', durationMinutes: number | null) {
    const res = await window.workbench.setCaffeinate({
      enabled: true,
      mode,
      durationMinutes,
    });
    onNotify(res.message, !res.ok);
  }

  async function handleStopCaffeinate() {
    const res = await window.workbench.setCaffeinate({ enabled: false });
    onNotify(res.message, !res.ok);
  }

  async function handleToggleLowPowerMode() {
    if (!telemetry) return;
    setLpmBusy(true);
    try {
      const next = !telemetry.powerControl.lowPowerMode;
      const res = await window.workbench.setLowPowerMode(next);
      onNotify(res.message, !res.ok && !res.cancelled);
    } finally {
      setLpmBusy(false);
    }
  }

  async function handleApplySmcLimit(pct: number) {
    setSmcBusy(true);
    try {
      const res = await window.workbench.setSmcChargeLimit(pct);
      onNotify(res.message, !res.ok && !res.cancelled);
      await window.workbench.getSmcStatus();
    } finally {
      setSmcBusy(false);
    }
  }

  async function handleInstallSmc() {
    setInstallLogs([]);
    setInstallingSmc(true);
    const res = await window.workbench.installSmcTool();
    setInstallingSmc(false);
    onNotify(res.message, !res.ok);
    await window.workbench.getSmcStatus();
  }

  async function handleConfirmKill() {
    if (!confirmKillPid) return;
    const res = await window.workbench.terminateProcess(confirmKillPid.pid, false);
    onNotify(res.message, !res.ok);
    setConfirmKillPid(null);
  }

  if (!telemetry) {
    return (
      <div className="flex h-64 items-center justify-center text-sm opacity-60">
        正在采集 Apple Silicon 硬件与电池遥测数据...
      </div>
    );
  }

  const { cpu, memory, disk, network, battery, powerControl } = telemetry;

  const historyData = telemetry.history.map((h) => ({
    time: new Date(h.timestamp).toLocaleTimeString('zh-CN', { minute: '2-digit', second: '2-digit' }),
    cpu: h.cpuPct,
    mem: h.memPct,
    watt: h.batteryWattage,
    rx: h.netRxKbps,
    tx: h.netTxKbps,
  }));

  const memTotal = Math.max(1, memory.totalBytes);
  const memSegments = [
    { label: 'App 内存', bytes: memory.appBytes, color: '#38bdf8' },
    { label: '联动 Wired', bytes: memory.wiredBytes, color: '#f59e0b' },
    { label: '压缩内存', bytes: memory.compressedBytes, color: '#a78bfa' },
    { label: '缓存 Cached', bytes: memory.cachedBytes, color: '#10b981' },
  ];

  const diskTotal = Math.max(1, disk.totalBytes);
  const diskSegments = [
    { label: '用户数据', bytes: disk.userDataBytes, color: '#38bdf8' },
    { label: '系统快照', bytes: disk.systemBytes, color: '#818cf8' },
    { label: '其他卷', bytes: disk.otherVolumesBytes, color: '#f59e0b' },
  ];

  const filteredProcs = telemetry.topProcesses.filter((p) => {
    const q = procFilter.trim().toLowerCase();
    if (!q) return true;
    return `${p.pid} ${p.name} ${p.command}`.toLowerCase().includes(q);
  });

  const caffRemainSec =
    powerControl.caffeinateActive && powerControl.caffeinateEndsAt
      ? Math.max(0, Math.round((powerControl.caffeinateEndsAt - Date.now()) / 1000))
      : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Mac 状态全景与电量控制中心</h1>
          <p className="mt-0.5 text-xs opacity-65">
            {telemetry.hostname} · {cpu.brand} ({cpu.coreCount} 核) · macOS {telemetry.macosVersion} · 已运行 {formatUptime(telemetry.uptimeSeconds)}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-lg border border-slate-700/30 bg-slate-800/40 px-2.5 py-1 font-mono">
            Load Avg: {cpu.loadAvg.join(' / ')}
          </span>
        </div>
      </div>

      {/* Hardware Panorama Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* CPU Card */}
        <div className="glass-panel rounded-2xl p-4 lg:col-span-7">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-sky-400" />
              <h2 className="text-sm font-semibold">CPU 实时算力曲线</h2>
            </div>
            <div className="flex items-center gap-3 font-mono text-xs">
              <span className="text-sky-400">User {cpu.userPct.toFixed(1)}%</span>
              <span className="text-rose-400">Sys {cpu.sysPct.toFixed(1)}%</span>
              <span className="font-bold">总计 {cpu.totalPct.toFixed(1)}%</span>
            </div>
          </div>

          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={historyData} margin={{ top: 6, right: 6, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="cpuGradSys" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#38bdf8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" vertical={false} />
                <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} minTickGap={22} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', border: '1px solid rgba(148,163,184,0.2)', borderRadius: 10, fontSize: 12 }} />
                <Area type="monotone" dataKey="cpu" name="CPU %" stroke="#38bdf8" strokeWidth={2} fill="url(#cpuGradSys)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* Per-core bars */}
          <div className="mt-3">
            <div className="mb-1.5 text-[11px] opacity-60">{cpu.coreCount} 核心实时负载分布</div>
            <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
              {cpu.perCorePct.map((pct, i) => (
                <div key={i} className="glass-sub flex flex-col items-center rounded-lg p-1.5">
                  <div className="flex h-10 w-2.5 items-end overflow-hidden rounded-full bg-slate-700/40">
                    <div
                      className="w-full rounded-full transition-all duration-300"
                      style={{
                        height: `${Math.max(4, pct)}%`,
                        backgroundColor: pct > 75 ? '#f43f5e' : pct > 45 ? '#f59e0b' : '#38bdf8',
                      }}
                    />
                  </div>
                  <span className="mt-1 font-mono text-[9px] opacity-65">C{i}</span>
                  <span className="font-mono text-[9px] font-semibold">{Math.round(pct)}%</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Memory Card */}
        <div className="glass-panel rounded-2xl p-4 lg:col-span-5">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MemoryStick className="h-4 w-4 text-indigo-400" />
              <h2 className="text-sm font-semibold">统一内存占用透视</h2>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                memory.pressure === 'critical'
                  ? 'bg-rose-500/20 text-rose-300'
                  : memory.pressure === 'warn'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              {memory.pressure === 'critical' ? '高压力' : memory.pressure === 'warn' ? '中等压力' : '健康充裕'}
            </span>
          </div>

          <div className="mt-2 flex items-baseline justify-between">
            <div>
              <span className="font-mono text-2xl font-bold">{formatBytes(memory.usedBytes)}</span>
              <span className="ml-1.5 text-xs opacity-60">/ {formatBytes(memory.totalBytes)}</span>
            </div>
            <span className="font-mono text-sm font-semibold text-indigo-400">
              {memory.usedPct.toFixed(1)}%
            </span>
          </div>

          {/* Segmented Memory Bar */}
          <div className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-slate-700/35">
            {memSegments.map((seg) => (
              <div
                key={seg.label}
                style={{ width: `${(seg.bytes / memTotal) * 100}%`, backgroundColor: seg.color }}
                title={`${seg.label}: ${formatBytes(seg.bytes)}`}
              />
            ))}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            {memSegments.map((seg) => (
              <div key={seg.label} className="glass-sub flex items-center justify-between rounded-lg px-2.5 py-2">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: seg.color }} />
                  <span className="opacity-75">{seg.label}</span>
                </div>
                <span className="font-mono font-semibold">{formatBytes(seg.bytes)}</span>
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-slate-700/20 pt-2.5 text-[11px] opacity-65">
            <span>可用内存：{formatBytes(memory.availableBytes)}</span>
            <span>Swap 换出累计：{memory.swapOuts.toLocaleString()}</span>
          </div>
        </div>
      </div>

      {/* Disk + Space Analyzer + Network */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* APFS Disk & Directory Space Analyzer */}
        <div className="glass-panel rounded-2xl p-4 lg:col-span-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-semibold">APFS 磁盘空间与目录占用分析</h2>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {defaultPaths && (
                <button
                  disabled={scanning}
                  onClick={() => runScan(defaultPaths.cacheDir)}
                  className="rounded-lg border border-slate-700/35 px-2.5 py-1 hover:border-sky-400/50 disabled:opacity-40"
                >
                  扫描 ~/.cache
                </button>
              )}
              <button
                disabled={scanning}
                onClick={chooseAndScan}
                className="flex items-center gap-1 rounded-lg bg-sky-500/20 px-2.5 py-1 font-medium text-sky-400 hover:bg-sky-500/30 disabled:opacity-40"
              >
                <FolderSearch className="h-3.5 w-3.5" />
                <span>{scanning ? '正在扫描...' : '选择目录扫描空间占比'}</span>
              </button>
            </div>
          </div>

          {/* APFS Container Bar */}
          <div className="flex items-baseline justify-between text-xs">
            <span>
              已用 <strong className="font-mono">{formatBytes(disk.usedBytes)}</strong> / 总计{' '}
              <span className="font-mono">{formatBytes(disk.totalBytes)}</span>
            </span>
            <span className="font-mono font-semibold text-emerald-400">
              剩余可用 {formatBytes(disk.availableBytes)}（已用 {disk.usedPct.toFixed(1)}%）
            </span>
          </div>
          <div className="mt-2 flex h-3.5 w-full overflow-hidden rounded-full bg-slate-700/35">
            {diskSegments.map((s) => (
              <div
                key={s.label}
                style={{ width: `${(s.bytes / diskTotal) * 100}%`, backgroundColor: s.color }}
                title={`${s.label}: ${formatBytes(s.bytes)}`}
              />
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-4 text-[11px] opacity-75">
            {diskSegments.map((s) => (
              <div key={s.label} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
                <span>{s.label}：{formatBytes(s.bytes)}</span>
              </div>
            ))}
          </div>

          {/* Directory Scan Bars */}
          <div className="mt-4 border-t border-slate-700/20 pt-3">
            {scanResult ? (
              <div>
                <div className="mb-2 flex items-center justify-between text-[11px] opacity-65">
                  <span className="truncate font-mono">{scanResult.rootPath}</span>
                  <span>合计 {formatBytes(scanResult.totalScannedBytes)}</span>
                </div>
                <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                  {scanResult.entries.map((entry) => (
                    <div
                      key={entry.path}
                      className="glass-sub group flex items-center gap-3 rounded-lg px-2.5 py-1.5 text-xs"
                    >
                      <span className="w-36 shrink-0 truncate font-medium">{entry.name}</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-700/35">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-sky-400 to-indigo-400"
                          style={{ width: `${Math.max(2, entry.pct)}%` }}
                        />
                      </div>
                      <span className="w-16 shrink-0 text-right font-mono text-[11px]">
                        {formatBytes(entry.bytes)}
                      </span>
                      <span className="w-10 shrink-0 text-right font-mono text-[10px] opacity-60">
                        {entry.pct}%
                      </span>
                      <button
                        onClick={() => void window.workbench.revealInFinder(entry.path)}
                        className="rounded px-1.5 py-0.5 text-[10px] text-sky-400 opacity-70 hover:bg-sky-500/20 hover:opacity-100"
                      >
                        定位
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="glass-sub rounded-xl py-5 text-center text-xs opacity-55">
                避免触发未经授权的系统隐私弹窗：点击上方「扫描 ~/.cache」或「选择目录扫描空间占比」可视化子目录体积。
              </div>
            )}
          </div>
        </div>

        {/* Network Card */}
        <div className="glass-panel rounded-2xl p-4 lg:col-span-4">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Network className="h-4 w-4 text-sky-400" />
              <h2 className="text-sm font-semibold">网络吞吐监控</h2>
            </div>
            <span className="flex items-center gap-1 rounded bg-slate-800/50 px-2 py-0.5 font-mono text-[10px] opacity-75">
              <Wifi className="h-3 w-3 text-emerald-400" />
              {network.primaryInterface}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="glass-sub rounded-lg p-2.5">
              <div className="text-[10px] opacity-60">↓ 实时下行</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-emerald-400">
                {formatRate(network.rxBytesPerSec)}
              </div>
            </div>
            <div className="glass-sub rounded-lg p-2.5">
              <div className="text-[10px] opacity-60">↑ 实时上行</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-sky-400">
                {formatRate(network.txBytesPerSec)}
              </div>
            </div>
          </div>

          <div className="mt-3 h-36 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={historyData} margin={{ top: 6, right: 4, left: -24, bottom: 0 }}>
                <XAxis dataKey="time" hide />
                <YAxis tick={{ fontSize: 9, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', border: '1px solid rgba(148,163,184,0.2)', borderRadius: 10, fontSize: 11 }} />
                <Area type="monotone" dataKey="rx" name="下行 KB/s" stroke="#10b981" fill="rgba(16,185,129,0.2)" isAnimationActive={false} />
                <Area type="monotone" dataKey="tx" name="上行 KB/s" stroke="#38bdf8" fill="rgba(56,189,248,0.18)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-2 flex justify-between text-[10px] opacity-60">
            <span>累计接收：{formatBytes(network.totalRxBytes)}</span>
            <span>累计发送：{formatBytes(network.totalTxBytes)}</span>
          </div>
        </div>
      </div>

      {/* Battery Deep Telemetry */}
      {battery.hasBattery && (
        <div className="glass-panel rounded-2xl p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BatteryCharging className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-semibold">电池深度健康与实时功率透视 (AppleSmartBattery)</h2>
            </div>
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
              {battery.onACPower ? (battery.isCharging ? 'AC 充电中' : 'AC 供电待机') : '电池放电供电'} · {battery.condition}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:col-span-7">
              <div className="glass-sub rounded-xl p-3">
                <div className="text-[10px] opacity-60">当前电量 / 预计续航</div>
                <div className="mt-1 font-mono text-2xl font-bold text-emerald-400">
                  {battery.percentage}%
                </div>
                <div className="mt-0.5 text-[10px] opacity-65">
                  {battery.timeRemainingMinutes ? `剩余 ${formatMinutesToHM(battery.timeRemainingMinutes)}` : battery.onACPower ? '已连接电源' : '估算中...'}
                </div>
              </div>

              <div className="glass-sub rounded-xl p-3">
                <div className="flex items-center gap-1 text-[10px] opacity-60">
                  <Zap className="h-3 w-3 text-amber-400" />
                  <span>实时充放电功率</span>
                </div>
                <div
                  className={`mt-1 font-mono text-2xl font-bold ${
                    battery.wattage > 0 ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {battery.wattage > 0 ? '+' : ''}
                  {battery.wattage.toFixed(2)} W
                </div>
                <div className="mt-0.5 font-mono text-[10px] opacity-65">
                  {battery.voltageV.toFixed(3)} V · {battery.amperageMa} mA
                </div>
              </div>

              <div className="glass-sub rounded-xl p-3">
                <div className="text-[10px] opacity-60">系统校准健康度</div>
                <div className="mt-1 font-mono text-2xl font-bold text-sky-400">
                  {battery.nominalHealthPct}%
                </div>
                <div className="mt-0.5 font-mono text-[10px] opacity-65">
                  原始比例 {battery.rawHealthPct.toFixed(1)}%
                </div>
              </div>

              <div className="glass-sub rounded-xl p-3">
                <div className="text-[10px] opacity-60">原始容量 (mAh)</div>
                <div className="mt-1 font-mono text-sm font-bold">
                  {battery.rawMaxMah} / {battery.designMah}
                </div>
                <div className="mt-0.5 text-[10px] opacity-65">当前储电 {battery.rawCurrentMah} mAh</div>
              </div>

              <div className="glass-sub rounded-xl p-3">
                <div className="flex items-center gap-1 text-[10px] opacity-60">
                  <Thermometer className="h-3 w-3 text-rose-400" />
                  <span>电池温度 / 循环</span>
                </div>
                <div className="mt-1 font-mono text-sm font-bold">
                  {battery.temperatureC.toFixed(1)} °C · {battery.cycleCount} 次
                </div>
                <div className="mt-0.5 text-[10px] opacity-65">芯片温度传感器 bq40z651</div>
              </div>

              <div className="glass-sub rounded-xl p-3">
                <div className="text-[10px] opacity-60">三电芯电压均衡 (V)</div>
                <div className="mt-1.5 flex items-center gap-1 font-mono text-[11px] font-semibold text-indigo-300">
                  {battery.cellVoltagesV.length > 0
                    ? battery.cellVoltagesV.map((v, i) => (
                        <span key={i} className="rounded bg-indigo-500/15 px-1.5 py-0.5">
                          {v.toFixed(2)}
                        </span>
                      ))
                    : '--'}
                </div>
                <div className="mt-1 text-[10px] opacity-60">
                  压差{' '}
                  {battery.cellVoltagesV.length > 1
                    ? `${Math.round((Math.max(...battery.cellVoltagesV) - Math.min(...battery.cellVoltagesV)) * 1000)} mV`
                    : '--'}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="mb-1 text-[11px] opacity-65">实时功率趋势 (W，负值为放电)</div>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={historyData} margin={{ top: 6, right: 4, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" vertical={false} />
                    <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} minTickGap={22} />
                    <YAxis tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ backgroundColor: '#0f172a', border: '1px solid rgba(148,163,184,0.2)', borderRadius: 10, fontSize: 12 }} />
                    <Area type="monotone" dataKey="watt" name="功率 (W)" stroke="#f59e0b" fill="rgba(245,158,11,0.22)" strokeWidth={2} isAnimationActive={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4-Part Power & Battery Control Suite */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* 1. Caffeinate Anti-Sleep */}
        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Coffee className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-semibold">科研防休眠控制 (caffeinate)</h3>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                powerControl.caffeinateActive
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-slate-700/40 opacity-65'
              }`}
            >
              {powerControl.caffeinateActive
                ? caffRemainSec !== null
                  ? `倒计时 ${Math.ceil(caffRemainSec / 60)} 分钟`
                  : '持续防休眠中'
                : '未开启'}
            </span>
          </div>
          <p className="mt-1 text-[11px] opacity-60">
            运行夜间训练脚本或下载大数据集时防止 Mac 睡眠中断。
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
            {[
              { label: '30 分钟', min: 30, mode: 'system' as const },
              { label: '1 小时', min: 60, mode: 'system' as const },
              { label: '2 小时', min: 120, mode: 'system' as const },
              { label: '4 小时', min: 240, mode: 'system' as const },
              { label: '8 小时', min: 480, mode: 'system' as const },
              { label: '持续开启', min: null, mode: 'system' as const },
              { label: '屏幕常亮 1h', min: 60, mode: 'display' as const },
            ].map((preset) => (
              <button
                key={preset.label}
                onClick={() => handleCaffeinate(preset.mode, preset.min)}
                className="rounded-lg border border-slate-700/35 bg-slate-800/40 px-2.5 py-1.5 transition hover:border-emerald-400/50 hover:text-emerald-300"
              >
                {preset.label}
              </button>
            ))}
            {powerControl.caffeinateActive && (
              <button
                onClick={handleStopCaffeinate}
                className="rounded-lg bg-rose-500/20 px-2.5 py-1.5 text-rose-300 hover:bg-rose-500/30"
              >
                立即关闭
              </button>
            )}
          </div>
        </div>

        {/* 2. Low Power Mode */}
        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Power className="h-4 w-4 text-amber-400" />
              <h3 className="text-sm font-semibold">低电量模式 (pmset)</h3>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                powerControl.lowPowerMode
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-slate-700/40 opacity-65'
              }`}
            >
              {powerControl.lowPowerMode ? '已开启' : '未开启'}
            </span>
          </div>
          <p className="mt-1 text-[11px] opacity-60">
            一键切换系统级省电模式以延长移动科研续航（切换时弹出 macOS 管理员授权）。
          </p>
          <button
            disabled={lpmBusy}
            onClick={handleToggleLowPowerMode}
            className={`mt-4 w-full rounded-xl py-2 text-xs font-semibold transition disabled:opacity-50 ${
              powerControl.lowPowerMode
                ? 'border border-amber-400/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                : 'bg-gradient-to-r from-amber-500 to-orange-500 text-white hover:brightness-110'
            }`}
          >
            {lpmBusy
              ? '等待管理员授权...'
              : powerControl.lowPowerMode
                ? '关闭低电量模式（恢复全性能）'
                : '开启低电量模式（极致续航）'}
          </button>
        </div>

        {/* 3. Threshold Alerts */}
        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-sky-400" />
              <h3 className="text-sm font-semibold">智能电量阈值提醒</h3>
            </div>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={powerAlerts.alertsEnabled}
                onChange={(e) =>
                  onUpdatePowerAlerts({ ...powerAlerts, alertsEnabled: e.target.checked })
                }
                className="accent-sky-400"
              />
              <span>启用通知</span>
            </label>
          </div>
          <div className="mt-3 space-y-3 text-xs">
            <div>
              <div className="mb-1 flex justify-between">
                <span className="opacity-70">低电量告警阈值</span>
                <span className="font-mono font-semibold text-rose-400">
                  {powerAlerts.lowBatteryThreshold}%
                </span>
              </div>
              <input
                type="range"
                min={5}
                max={40}
                value={powerAlerts.lowBatteryThreshold}
                onChange={(e) =>
                  onUpdatePowerAlerts({
                    ...powerAlerts,
                    lowBatteryThreshold: Number(e.target.value),
                  })
                }
                className="w-full accent-rose-400"
              />
            </div>
            <div>
              <div className="mb-1 flex justify-between">
                <span className="opacity-70">满电/拔电保护提醒阈值</span>
                <span className="font-mono font-semibold text-emerald-400">
                  {powerAlerts.highChargeThreshold}%
                </span>
              </div>
              <input
                type="range"
                min={70}
                max={100}
                value={powerAlerts.highChargeThreshold}
                onChange={(e) =>
                  onUpdatePowerAlerts({
                    ...powerAlerts,
                    highChargeThreshold: Number(e.target.value),
                  })
                }
                className="w-full accent-emerald-400"
              />
            </div>
          </div>
        </div>

        {/* 4. SMC Charge Limit Controller */}
        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-indigo-400" />
              <h3 className="text-sm font-semibold">硬件级充电上限控制 (SMC)</h3>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                powerControl.smcToolInstalled
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {powerControl.smcToolInstalled ? 'SMC 就绪' : '未安装驱动'}
            </span>
          </div>
          <p className="mt-1 text-[11px] opacity-60">{powerControl.smcStatusText}</p>

          {powerControl.smcToolInstalled ? (
            <div className="mt-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="opacity-75">目标充电上限</span>
                <span className="font-mono text-sm font-bold text-indigo-400">
                  {smcLimitDraft >= 100 ? '100%（不限制）' : `${smcLimitDraft}%`}
                </span>
              </div>
              <div className="flex gap-1.5">
                {[60, 70, 80, 90, 100].map((v) => (
                  <button
                    key={v}
                    onClick={() => setSmcLimitDraft(v)}
                    className={`flex-1 rounded-lg py-1 font-mono text-xs transition ${
                      smcLimitDraft === v
                        ? 'bg-indigo-500/25 text-indigo-300 ring-1 ring-indigo-400/40'
                        : 'bg-slate-800/40 opacity-75 hover:opacity-100'
                    }`}
                  >
                    {v}%
                  </button>
                ))}
              </div>
              <button
                disabled={smcBusy}
                onClick={() => handleApplySmcLimit(smcLimitDraft)}
                className="w-full rounded-xl bg-indigo-500 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
              >
                {smcBusy ? '正在写入 SMC...' : `应用充电上限 ${smcLimitDraft}%`}
              </button>
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              <button
                disabled={installingSmc}
                onClick={handleInstallSmc}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-sky-500 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{installingSmc ? '正在通过 Homebrew 安装...' : '一键安装开源 battery SMC 工具'}</span>
              </button>
              {installLogs.length > 0 && (
                <pre className="max-h-24 overflow-y-auto rounded-lg bg-slate-950/80 p-2 font-mono text-[10px] text-sky-200">
                  {installLogs.join('\n')}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>

      {/* High-Power Process Table */}
      <div className="glass-panel rounded-2xl p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">高占用 / 高耗电进程排行</h2>
          <input
            value={procFilter}
            onChange={(e) => setProcFilter(e.target.value)}
            placeholder="过滤进程名或 PID..."
            className="rounded-lg border border-slate-700/35 bg-slate-900/50 px-3 py-1 text-xs outline-none focus:border-sky-400"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-700/25 text-[11px] opacity-60">
                <th className="py-2 pr-3">PID</th>
                <th className="py-2 pr-3">进程名称</th>
                <th className="py-2 pr-3">CPU %</th>
                <th className="py-2 pr-3">内存占用</th>
                <th className="py-2 pr-3">运行时长</th>
                <th className="py-2 pr-3">命令摘要</th>
                <th className="py-2 text-right">控制</th>
              </tr>
            </thead>
            <tbody>
              {filteredProcs.map((p) => (
                <tr key={p.pid} className="border-b border-slate-700/15 hover:bg-slate-800/30">
                  <td className="py-2 pr-3 font-mono opacity-75">{p.pid}</td>
                  <td className="py-2 pr-3 font-semibold">{p.name}</td>
                  <td
                    className={`py-2 pr-3 font-mono font-semibold ${
                      p.cpuPct >= 40 ? 'text-rose-400' : p.cpuPct >= 15 ? 'text-amber-400' : 'text-sky-400'
                    }`}
                  >
                    {p.cpuPct.toFixed(1)}%
                  </td>
                  <td className="py-2 pr-3 font-mono">{p.rssMb.toFixed(0)} MB</td>
                  <td className="py-2 pr-3 font-mono opacity-70">{p.elapsed}</td>
                  <td className="max-w-xs truncate py-2 pr-3 font-mono text-[10px] opacity-55">
                    {p.command}
                  </td>
                  <td className="py-2 text-right">
                    <button
                      disabled={p.pid <= 100}
                      onClick={() => setConfirmKillPid({ pid: p.pid, name: p.name })}
                      className="rounded px-2 py-0.5 text-[11px] text-rose-400 hover:bg-rose-500/15 disabled:opacity-30"
                    >
                      结束
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Kill Process Confirm Modal */}
      {confirmKillPid && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="glass-panel w-full max-w-sm rounded-2xl p-5 text-xs">
            <div className="flex items-center gap-2 text-rose-400">
              <XCircle className="h-5 w-5" />
              <h3 className="text-sm font-semibold">确认结束进程？</h3>
            </div>
            <p className="mt-2 leading-relaxed opacity-80">
              将向进程 <strong>{confirmKillPid.name}</strong> (PID {confirmKillPid.pid}) 发送 SIGTERM 优雅退出信号。
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setConfirmKillPid(null)}
                className="rounded-lg border border-slate-700/40 px-3 py-1.5"
              >
                取消
              </button>
              <button
                onClick={handleConfirmKill}
                className="rounded-lg bg-rose-500 px-3 py-1.5 font-medium text-white hover:bg-rose-400"
              >
                确认结束
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
