import type {
  BatteryTelemetry,
  DiskTelemetry,
  MemoryTelemetry,
  ProcessInfo,
} from '../../src/shared/types';

/**
 * Parses an unsigned 64-bit decimal string or number emitted by macOS `ioreg`
 * into a signed JS integer (handling negative discharge currents like 18446744073709551127 -> -489).
 */
export function parseSigned64(raw: string | number | undefined): number {
  if (raw === undefined || raw === null) return 0;
  const str = String(raw).trim();
  if (!str || !/^-?\d+$/.test(str)) return 0;
  const val = BigInt(str);
  const signBit = 1n << 63n;
  const wrap = 1n << 64n;
  const signed = val >= signBit ? val - wrap : val;
  return Number(signed);
}

function matchTopLevelKey(output: string, key: string): string | undefined {
  // Match indented top-level AppleSmartBattery property lines, ignoring nested dict keys.
  const regex = new RegExp(`^\\s{4,8}"${key}"\\s*=\\s*(.+)$`, 'm');
  const m = output.match(regex);
  return m ? m[1].trim() : undefined;
}

function matchAnyKey(output: string, key: string): string | undefined {
  const regex = new RegExp(`"${key}"\\s*=\\s*([^,\\}\\n]+)`);
  const m = output.match(regex);
  return m ? m[1].trim() : undefined;
}

export interface ProfilerPowerInfo {
  nominalHealthPct: number | null;
  condition: string | null;
  cycleCount: number | null;
  lowPowerModeBattery: boolean | null;
  lowPowerModeAC: boolean | null;
}

export function parseSystemProfilerPower(output: string): ProfilerPowerInfo {
  const maxCapMatch = output.match(/Maximum Capacity:\s*(\d+)%/i);
  const condMatch = output.match(/Condition:\s*([^\n]+)/i);
  const cycleMatch = output.match(/Cycle Count:\s*(\d+)/i);

  let lowPowerModeAC: boolean | null = null;
  let lowPowerModeBattery: boolean | null = null;

  const acSection = output.match(/AC Power:([\s\S]*?)(?=Battery Power:|$)/i);
  if (acSection) {
    const m = acSection[1].match(/Low Power Mode:\s*(Yes|No)/i);
    if (m) lowPowerModeAC = m[1].toLowerCase() === 'yes';
  }
  const battSection = output.match(/Battery Power:([\s\S]*?)$/i);
  if (battSection) {
    const m = battSection[1].match(/Low Power Mode:\s*(Yes|No)/i);
    if (m) lowPowerModeBattery = m[1].toLowerCase() === 'yes';
  }

  return {
    nominalHealthPct: maxCapMatch ? Number(maxCapMatch[1]) : null,
    condition: condMatch ? condMatch[1].trim() : null,
    cycleCount: cycleMatch ? Number(cycleMatch[1]) : null,
    lowPowerModeAC,
    lowPowerModeBattery,
  };
}

export function parseIoregBattery(
  output: string,
  profilerInfo?: Partial<ProfilerPowerInfo>
): BatteryTelemetry {
  if (!output || (!output.includes('CurrentCapacity') && !output.includes('AppleSmartBattery'))) {
    return {
      hasBattery: false,
      percentage: 100,
      isCharging: false,
      onACPower: true,
      fullyCharged: true,
      wattage: 0,
      voltageV: 0,
      amperageMa: 0,
      cellVoltagesV: [],
      temperatureC: 0,
      cycleCount: 0,
      nominalHealthPct: 100,
      rawCurrentMah: 0,
      rawMaxMah: 0,
      designMah: 0,
      rawHealthPct: 100,
      condition: 'N/A',
      timeRemainingMinutes: null,
    };
  }

  const pct = Number(matchTopLevelKey(output, 'CurrentCapacity') ?? 0);
  const rawCurrentMah = Number(matchTopLevelKey(output, 'AppleRawCurrentCapacity') ?? 0);
  const rawMaxMah = Number(matchTopLevelKey(output, 'AppleRawMaxCapacity') ?? 0);
  const designMah = Number(matchTopLevelKey(output, 'DesignCapacity') ?? matchAnyKey(output, 'DesignCapacity') ?? 0);
  const cycleCount =
    Number(matchTopLevelKey(output, 'CycleCount') ?? profilerInfo?.cycleCount ?? 0);

  const voltageMv = Number(matchTopLevelKey(output, 'Voltage') ?? 0);
  const instantAmpRaw =
    matchTopLevelKey(output, 'InstantAmperage') ?? matchTopLevelKey(output, 'Amperage') ?? '0';
  const amperageMa = parseSigned64(instantAmpRaw);

  const voltageV = Math.round((voltageMv / 1000) * 1000) / 1000;
  const wattage = Math.round(((voltageMv / 1000) * (amperageMa / 1000)) * 100) / 100;

  const tempRaw = Number(matchTopLevelKey(output, 'Temperature') ?? 0);
  // AppleSmartBattery top-level Temperature is reported in 0.1 Kelvin (e.g. 2970 -> 23.85 °C)
  const temperatureC =
    tempRaw > 2000
      ? Math.round((tempRaw / 10 - 273.15) * 10) / 10
      : tempRaw > 100
        ? Math.round((tempRaw / 100) * 10) / 10
        : Math.round(tempRaw * 10) / 10;

  const isCharging = (matchTopLevelKey(output, 'IsCharging') ?? '').toLowerCase() === 'yes';
  const onACPower = (matchTopLevelKey(output, 'ExternalConnected') ?? '').toLowerCase() === 'yes';
  const fullyCharged = (matchTopLevelKey(output, 'FullyCharged') ?? '').toLowerCase() === 'yes';

  const cellMatch = output.match(/"CellVoltage"\s*=\s*\(([^)]+)\)/);
  const cellVoltagesV = cellMatch
    ? cellMatch[1]
        .split(',')
        .map((v) => Number(v.trim()))
        .filter((v) => Number.isFinite(v) && v > 0)
        .map((mv) => Math.round((mv / 1000) * 1000) / 1000)
    : [];

  const timeRemRaw = Number(matchTopLevelKey(output, 'TimeRemaining') ?? 65535);
  const timeRemainingMinutes =
    Number.isFinite(timeRemRaw) && timeRemRaw > 0 && timeRemRaw < 65000 ? timeRemRaw : null;

  const rawHealthPct =
    designMah > 0 && rawMaxMah > 0
      ? Math.round((rawMaxMah / designMah) * 1000) / 10
      : 100;

  const nominalHealthPct =
    profilerInfo?.nominalHealthPct !== undefined && profilerInfo.nominalHealthPct !== null
      ? profilerInfo.nominalHealthPct
      : Math.min(100, Math.round(rawHealthPct));

  return {
    hasBattery: true,
    percentage: Math.max(0, Math.min(100, pct)),
    isCharging,
    onACPower,
    fullyCharged,
    wattage,
    voltageV,
    amperageMa,
    cellVoltagesV,
    temperatureC,
    cycleCount,
    nominalHealthPct,
    rawCurrentMah,
    rawMaxMah,
    designMah,
    rawHealthPct,
    condition: profilerInfo?.condition || 'Normal',
    timeRemainingMinutes,
  };
}

export function parseVmStat(output: string, totalMemoryBytes: number): MemoryTelemetry {
  const pageSizeMatch = output.match(/page size of (\d+) bytes/i);
  const pageSize = pageSizeMatch ? Number(pageSizeMatch[1]) : 16384;

  const getPages = (label: string): number => {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = output.match(new RegExp(`^${escaped}:\\s*(\\d+)`, 'mi'));
    return m ? Number(m[1]) : 0;
  };

  const wiredPages = getPages('Pages wired down');
  const purgeablePages = getPages('Pages purgeable');
  const fileBackedPages = getPages('File-backed pages');
  const anonymousPages = getPages('Anonymous pages');
  const compressorOccupiedPages = getPages('Pages occupied by compressor');
  const swapOuts = getPages('Swapouts');

  const appBytes = Math.max(0, anonymousPages - purgeablePages) * pageSize;
  const wiredBytes = wiredPages * pageSize;
  const compressedBytes = compressorOccupiedPages * pageSize;
  const cachedBytes = (fileBackedPages + purgeablePages) * pageSize;

  const usedBytes = Math.min(totalMemoryBytes, appBytes + wiredBytes + compressedBytes);
  const availableBytes = Math.max(0, totalMemoryBytes - usedBytes);
  const usedPct = totalMemoryBytes > 0 ? Math.round((usedBytes / totalMemoryBytes) * 1000) / 10 : 0;

  let pressure: 'normal' | 'warn' | 'critical' = 'normal';
  if (usedPct >= 88 || compressedBytes / Math.max(1, totalMemoryBytes) >= 0.42) {
    pressure = 'critical';
  } else if (usedPct >= 72 || compressedBytes / Math.max(1, totalMemoryBytes) >= 0.28) {
    pressure = 'warn';
  }

  return {
    totalBytes: totalMemoryBytes,
    usedBytes,
    availableBytes,
    appBytes,
    wiredBytes,
    compressedBytes,
    cachedBytes,
    usedPct,
    swapOuts,
    pressure,
  };
}

export function parseApfsDisk(output: string): DiskTelemetry {
  const lines = output
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  let totalBytes = 0;
  let availableBytes = 0;
  let systemBytes = 0;
  let userDataBytes = 0;

  for (const line of lines) {
    if (line.startsWith('Filesystem')) continue;
    const cols = line.split(/\s+/);
    if (cols.length < 9) continue;
    const blocks = Number(cols[1]);
    const used = Number(cols[2]);
    const avail = Number(cols[3]);
    const mount = cols.slice(8).join(' ');

    if (!Number.isFinite(blocks) || !Number.isFinite(used) || !Number.isFinite(avail)) continue;

    if (mount === '/') {
      totalBytes = blocks * 1024;
      availableBytes = avail * 1024;
      systemBytes = used * 1024;
    } else if (mount === '/System/Volumes/Data') {
      totalBytes = blocks * 1024;
      availableBytes = avail * 1024;
      userDataBytes = used * 1024;
    }
  }

  const usedBytes = Math.max(0, totalBytes - availableBytes);
  const otherVolumesBytes = Math.max(0, usedBytes - systemBytes - userDataBytes);
  const usedPct = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 1000) / 10 : 0;

  return {
    totalBytes,
    usedBytes,
    availableBytes,
    systemBytes,
    userDataBytes,
    otherVolumesBytes,
    usedPct,
  };
}

export function parseNetstatBytes(output: string): {
  primaryInterface: string;
  rxBytes: number;
  txBytes: number;
} {
  const lines = output.split('\n').slice(1);
  const totals = new Map<string, { rx: number; tx: number }>();

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const cols = line.split(/\s+/);
    if (cols.length < 10) continue;
    const name = cols[0];
    const network = cols[2];
    if (!network.startsWith('<Link#')) continue;
    if (name.startsWith('lo') || name.startsWith('gif') || name.startsWith('stf') || name.startsWith('awdl') || name.startsWith('llw')) {
      continue;
    }
    const rx = Number(cols[6]);
    const tx = Number(cols[9]);
    if (!Number.isFinite(rx) || !Number.isFinite(tx)) continue;
    totals.set(name, { rx, tx });
  }

  // Prefer en0 when present with traffic; otherwise choose busiest interface.
  const en0 = totals.get('en0');
  if (en0 && en0.rx + en0.tx > 0) {
    return { primaryInterface: 'en0', rxBytes: en0.rx, txBytes: en0.tx };
  }

  let bestName = 'en0';
  let best = { rx: 0, tx: 0 };
  for (const [name, val] of totals.entries()) {
    if (val.rx + val.tx > best.rx + best.tx) {
      bestName = name;
      best = val;
    }
  }
  return { primaryInterface: bestName, rxBytes: best.rx, txBytes: best.tx };
}

export function parsePsProcesses(output: string, limit = 100): ProcessInfo[] {
  const lines = output.split('\n');
  const results: ProcessInfo[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('PID')) continue;
    const m = line.match(/^(\d+)\s+([\d.]+)\s+([\d.]+)\s+(\d+)\s+(\S+)\s+(.+)$/);
    if (!m) continue;
    const pid = Number(m[1]);
    const cpuPct = Number(m[2]);
    const memPct = Number(m[3]);
    const rssKb = Number(m[4]);
    const elapsed = m[5];
    const command = m[6].trim();

    const firstToken = command.split(/\s+/)[0] || command;
    const segments = firstToken.split('/');
    const name = segments[segments.length - 1] || firstToken;

    results.push({
      pid,
      cpuPct: Math.round(cpuPct * 10) / 10,
      memPct: Math.round(memPct * 10) / 10,
      rssMb: Math.round((rssKb / 1024) * 10) / 10,
      elapsed,
      name,
      command,
    });
  }

  return results.slice(0, limit);
}

export function parsePmsetStatus(output: string): { lowPowerMode: boolean } {
  const m = output.match(/^\s*lowpowermode\s+(\d+)/mi);
  return {
    lowPowerMode: m ? m[1] === '1' : false,
  };
}

export function parsePmsetBatt(output: string): {
  timeRemainingMinutes: number | null;
  onACPower: boolean;
  isCharging: boolean;
} {
  const onACPower = /AC Power/i.test(output);
  const isCharging = /;\s*charging;/i.test(output);
  const timeMatch = output.match(/(\d+):(\d+)\s+remaining/i);
  const timeRemainingMinutes = timeMatch
    ? Number(timeMatch[1]) * 60 + Number(timeMatch[2])
    : null;
  return { timeRemainingMinutes, onACPower, isCharging };
}

export function parseBatteryCliStatus(output: string): {
  chargeLimit: number | null;
  statusText: string;
} {
  const clean = output.replace(/\x1b\[[0-9;]*m/g, '').trim();
  if (!clean) return { chargeLimit: null, statusText: '已就绪' };

  const maintainMatch =
    clean.match(/maintaining(?:\s+at|\s+battery\s+at)?\s+(\d{2,3})\s*%/i) ||
    clean.match(/limit[^\d]*(\d{2,3})\s*%/i) ||
    clean.match(/(\d{2,3})%\s*(?:limit|maintain)/i);

  return {
    chargeLimit: maintainMatch ? Number(maintainMatch[1]) : null,
    statusText: clean.split('\n').filter(Boolean).slice(0, 2).join(' · '),
  };
}
