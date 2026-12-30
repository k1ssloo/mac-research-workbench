import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  CpuTelemetry,
  DirectoryScanEntry,
  DirectoryScanResult,
  NetworkTelemetry,
  PowerControlState,
  ProcessInfo,
  SystemTelemetrySnapshot,
  TelemetryHistoryPoint,
} from '../../src/shared/types';
import {
  parseApfsDisk,
  parseIoregBattery,
  parseNetstatBytes,
  parsePmsetBatt,
  parsePmsetStatus,
  parsePsProcesses,
  parseSystemProfilerPower,
  parseVmStat,
  type ProfilerPowerInfo,
} from './parsers';

const execFileAsync = promisify(execFile);

async function runCmd(bin: string, args: string[], timeout = 4500): Promise<string> {
  try {
    const { stdout } = await execFileAsync(bin, args, {
      timeout,
      maxBuffer: 4 * 1024 * 1024,
    });
    return stdout || '';
  } catch {
    return '';
  }
}

interface CpuTick {
  user: number;
  sys: number;
  idle: number;
  nice: number;
}

export class TelemetryCollector {
  private prevCpuTicks: CpuTick[] = [];
  private prevNetSample: { rx: number; tx: number; time: number } | null = null;
  private profilerCache: ProfilerPowerInfo = {
    nominalHealthPct: null,
    condition: 'Normal',
    cycleCount: null,
    lowPowerModeAC: null,
    lowPowerModeBattery: null,
  };
  private profilerLastFetched = 0;
  private macosVersion = 'macOS';
  private cpuBrand = os.cpus()[0]?.model || 'Apple Silicon';
  private history: TelemetryHistoryPoint[] = [];
  private lastSnapshot: SystemTelemetrySnapshot | null = null;
  private initializedMeta = false;

  constructor(private readonly getPowerControlState: (lowPowerMode: boolean) => PowerControlState) {
    this.prevCpuTicks = this.readCpuTicks();
  }

  private readCpuTicks(): CpuTick[] {
    return os.cpus().map((c) => ({
      user: c.times.user,
      sys: c.times.sys,
      idle: c.times.idle,
      nice: c.times.nice,
    }));
  }

  private computeCpuTelemetry(): CpuTelemetry {
    const curr = this.readCpuTicks();
    const prev = this.prevCpuTicks.length === curr.length ? this.prevCpuTicks : curr;
    this.prevCpuTicks = curr;

    let totalUser = 0;
    let totalSys = 0;
    let totalIdle = 0;
    const perCorePct: number[] = [];

    for (let i = 0; i < curr.length; i++) {
      const du = curr[i].user - prev[i].user;
      const ds = curr[i].sys - prev[i].sys;
      const dn = curr[i].nice - prev[i].nice;
      const di = curr[i].idle - prev[i].idle;
      const sum = du + ds + dn + di;
      totalUser += du + dn;
      totalSys += ds;
      totalIdle += di;
      perCorePct.push(sum > 0 ? Math.round(((du + ds + dn) / sum) * 1000) / 10 : 0);
    }

    const total = totalUser + totalSys + totalIdle;
    const userPct = total > 0 ? Math.round((totalUser / total) * 1000) / 10 : 0;
    const sysPct = total > 0 ? Math.round((totalSys / total) * 1000) / 10 : 0;
    const totalPct = Math.min(100, Math.round((userPct + sysPct) * 10) / 10);
    const load = os.loadavg();

    return {
      brand: this.cpuBrand,
      coreCount: curr.length,
      totalPct,
      userPct,
      sysPct,
      perCorePct,
      loadAvg: [
        Math.round(load[0] * 100) / 100,
        Math.round(load[1] * 100) / 100,
        Math.round(load[2] * 100) / 100,
      ],
    };
  }

  private async ensureMetaAndProfiler(): Promise<void> {
    const now = Date.now();
    if (!this.initializedMeta) {
      this.initializedMeta = true;
      const [ver, brand] = await Promise.all([
        runCmd('/usr/bin/sw_vers', ['-productVersion']),
        runCmd('/usr/sbin/sysctl', ['-n', 'machdep.cpu.brand_string']),
      ]);
      if (ver.trim()) this.macosVersion = ver.trim();
      if (brand.trim()) this.cpuBrand = brand.trim();
    }

    if (now - this.profilerLastFetched > 5 * 60_000 || this.profilerCache.nominalHealthPct === null) {
      this.profilerLastFetched = now;
      const profOut = await runCmd('/usr/sbin/system_profiler', ['SPPowerDataType'], 7000);
      if (profOut) {
        this.profilerCache = parseSystemProfilerPower(profOut);
      }
    }
  }

  async collect(): Promise<SystemTelemetrySnapshot> {
    await this.ensureMetaAndProfiler();

    const [ioregOut, vmOut, dfOut, netOut, pmsetOut, pmsetBattOut, psOut] = await Promise.all([
      runCmd('/usr/sbin/ioreg', ['-rn', 'AppleSmartBattery']),
      runCmd('/usr/bin/vm_stat', []),
      runCmd('/bin/df', ['-k', '/', '/System/Volumes/Data']),
      runCmd('/usr/sbin/netstat', ['-ib']),
      runCmd('/usr/bin/pmset', ['-g']),
      runCmd('/usr/bin/pmset', ['-g', 'batt']),
      runCmd('/bin/ps', ['-axo', 'pid,pcpu,pmem,rss,etime,command', '-r']),
    ]);

    const cpu = this.computeCpuTelemetry();
    const memory = parseVmStat(vmOut, os.totalmem());
    const disk = parseApfsDisk(dfOut);

    const netRaw = parseNetstatBytes(netOut);
    const now = Date.now();
    let rxBytesPerSec = 0;
    let txBytesPerSec = 0;
    if (this.prevNetSample) {
      const dtSec = Math.max(0.5, (now - this.prevNetSample.time) / 1000);
      rxBytesPerSec = Math.max(0, Math.round((netRaw.rxBytes - this.prevNetSample.rx) / dtSec));
      txBytesPerSec = Math.max(0, Math.round((netRaw.txBytes - this.prevNetSample.tx) / dtSec));
    }
    this.prevNetSample = { rx: netRaw.rxBytes, tx: netRaw.txBytes, time: now };

    const network: NetworkTelemetry = {
      primaryInterface: netRaw.primaryInterface,
      rxBytesPerSec,
      txBytesPerSec,
      totalRxBytes: netRaw.rxBytes,
      totalTxBytes: netRaw.txBytes,
    };

    const battery = parseIoregBattery(ioregOut, this.profilerCache);
    const pmBatt = parsePmsetBatt(pmsetBattOut);
    if (battery.hasBattery && battery.timeRemainingMinutes === null && pmBatt.timeRemainingMinutes !== null) {
      battery.timeRemainingMinutes = pmBatt.timeRemainingMinutes;
    }

    const { lowPowerMode } = parsePmsetStatus(pmsetOut);
    const topProcesses = parsePsProcesses(psOut, 18);

    const point: TelemetryHistoryPoint = {
      timestamp: now,
      cpuPct: cpu.totalPct,
      memPct: memory.usedPct,
      batteryWattage: battery.wattage,
      batteryPct: battery.percentage,
      netRxKbps: Math.round((rxBytesPerSec / 1024) * 10) / 10,
      netTxKbps: Math.round((txBytesPerSec / 1024) * 10) / 10,
    };

    this.history.push(point);
    if (this.history.length > 60) {
      this.history = this.history.slice(this.history.length - 60);
    }

    const snapshot: SystemTelemetrySnapshot = {
      timestamp: now,
      hostname: os.hostname(),
      macosVersion: this.macosVersion,
      uptimeSeconds: os.uptime(),
      cpu,
      memory,
      disk,
      network,
      battery,
      topProcesses,
      powerControl: this.getPowerControlState(lowPowerMode),
      history: [...this.history],
    };

    this.lastSnapshot = snapshot;
    return snapshot;
  }

  getLastSnapshot(): SystemTelemetrySnapshot | null {
    return this.lastSnapshot;
  }

  async listProcesses(): Promise<ProcessInfo[]> {
    const out = await runCmd('/bin/ps', ['-axo', 'pid,pcpu,pmem,rss,etime,command', '-r'], 5000);
    return parsePsProcesses(out, 200);
  }

  async scanDirectorySizes(targetDir: string): Promise<DirectoryScanResult> {
    const resolved = path.resolve(targetDir);
    const stat = await fs.stat(resolved);
    if (!stat.isDirectory()) {
      throw new Error('所选路径不是有效目录');
    }

    const dirents = await fs.readdir(resolved, { withFileTypes: true });
    const items = dirents.filter((d) => d.name !== '.' && d.name !== '..').slice(0, 60);

    const results: DirectoryScanEntry[] = [];
    const concurrency = 6;
    let cursor = 0;

    async function worker() {
      while (cursor < items.length) {
        const currentIdx = cursor++;
        const dirent = items[currentIdx];
        const fullPath = path.join(resolved, dirent.name);
        try {
          if (dirent.isSymbolicLink()) continue;
          if (dirent.isFile()) {
            const st = await fs.lstat(fullPath);
            results.push({ name: dirent.name, path: fullPath, bytes: st.size, pct: 0 });
          } else if (dirent.isDirectory()) {
            const out = await runCmd('/usr/bin/du', ['-sk', fullPath], 8000);
            const kbMatch = out.trim().match(/^(\d+)/);
            const bytes = kbMatch ? Number(kbMatch[1]) * 1024 : 0;
            results.push({ name: dirent.name, path: fullPath, bytes, pct: 0 });
          }
        } catch {
          // Ignore permission-denied entries cleanly
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));

    results.sort((a, b) => b.bytes - a.bytes);
    const top = results.slice(0, 16);
    const totalScannedBytes = results.reduce((sum, e) => sum + e.bytes, 0);

    return {
      rootPath: resolved,
      scannedAt: new Date().toISOString(),
      totalScannedBytes,
      entries: top.map((e) => ({
        ...e,
        pct: totalScannedBytes > 0 ? Math.round((e.bytes / totalScannedBytes) * 1000) / 10 : 0,
      })),
    };
  }
}
