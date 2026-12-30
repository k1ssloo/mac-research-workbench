import { describe, expect, it } from 'vitest';
import {
  parseApfsDisk,
  parseBatteryCliStatus,
  parseIoregBattery,
  parseNetstatBytes,
  parsePmsetBatt,
  parsePmsetStatus,
  parsePsProcesses,
  parseSigned64,
  parseSystemProfilerPower,
  parseVmStat,
} from '../electron/telemetry/parsers';

const M5_IOREG_FIXTURE = `
+-o AppleSmartBattery  <class AppleSmartBattery, id 0x10000038d, registered, matched, active, busy 0 (0 ms), retain 10>
  {
      "CurrentCapacity" = 89
      "TimeRemaining" = 426
      "Amperage" = 18446744073709551127
      "AppleRawCurrentCapacity" = 3498
      "AvgTimeToFull" = 65535
      "ExternalConnected" = No
      "BatteryData" = {"CellVoltage"=(4206,4211,4211),"DesignCapacity"=4629,"CycleCount"=116}
      "FullyCharged" = No
      "MaxCapacity" = 100
      "InstantAmperage" = 18446744073709551127
      "Temperature" = 2970
      "AvgTimeToEmpty" = 426
      "IsCharging" = No
      "DesignCapacity" = 4629
      "Voltage" = 12629
      "CycleCount" = 116
      "AppleRawMaxCapacity" = 4147
  }
`;

const M5_PROFILER_FIXTURE = `
Power:
    Battery Information:
      Health Information:
          Cycle Count: 116
          Condition: Normal
          Maximum Capacity: 96%
    System Power Settings:
      AC Power:
          Low Power Mode: No
      Battery Power:
          Low Power Mode: Yes
`;

const M5_VM_STAT_FIXTURE = `
Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                                6280.
Pages active:                            233430.
Pages inactive:                          232856.
Pages speculative:                         1884.
Pages wired down:                        210283.
Pages purgeable:                           3027.
File-backed pages:                       174062.
Anonymous pages:                         294108.
Pages occupied by compressor:            322515.
Swapouts:                               8547057.
`;

const M5_DF_FIXTURE = `
Filesystem     1024-blocks      Used Available Capacity iused      ifree %iused  Mounted on
/dev/disk3s1s1   482746452  16879228 266494680     6%  458116 2664946800    0%   /
/dev/disk3s5     482746452 171246092 266494680    40% 1839512 2664946800    0%   /System/Volumes/Data
`;

const M5_NETSTAT_FIXTURE = `
Name       Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll
lo0        16384 <Link#1>                        1000     0      10000     1000     0      10000     0
en0        1500  <Link#13>   8a:1d:71:24:c1:9f  1396760     0  946017367   704252     0  248179725     0
en0        1500  10.203.128/17 10.203.155.85    1396760     -  946017367   704252     -  248179725     -
`;

describe('macOS telemetry parsers', () => {
  it('converts unsigned 64-bit discharging amperage to signed integer', () => {
    expect(parseSigned64('18446744073709551127')).toBe(-489);
    expect(parseSigned64('1850')).toBe(1850);
    expect(parseSigned64('0')).toBe(0);
    expect(parseSigned64(undefined)).toBe(0);
  });

  it('parses Apple M5 AppleSmartBattery with calibrated system_profiler health', () => {
    const profiler = parseSystemProfilerPower(M5_PROFILER_FIXTURE);
    expect(profiler.nominalHealthPct).toBe(96);
    expect(profiler.condition).toBe('Normal');
    expect(profiler.lowPowerModeBattery).toBe(true);
    expect(profiler.lowPowerModeAC).toBe(false);

    const batt = parseIoregBattery(M5_IOREG_FIXTURE, profiler);
    expect(batt.hasBattery).toBe(true);
    expect(batt.percentage).toBe(89);
    expect(batt.amperageMa).toBe(-489);
    expect(batt.voltageV).toBeCloseTo(12.629, 3);
    expect(batt.wattage).toBeCloseTo(-6.18, 2);
    expect(batt.temperatureC).toBeCloseTo(23.9, 1);
    expect(batt.cycleCount).toBe(116);
    expect(batt.nominalHealthPct).toBe(96);
    expect(batt.rawMaxMah).toBe(4147);
    expect(batt.designMah).toBe(4629);
    expect(batt.rawHealthPct).toBeCloseTo(89.6, 1);
    expect(batt.cellVoltagesV).toEqual([4.206, 4.211, 4.211]);
    expect(batt.timeRemainingMinutes).toBe(426);
    expect(batt.isCharging).toBe(false);
    expect(batt.onACPower).toBe(false);
  });

  it('parses 16KB page vm_stat on Apple Silicon accurately', () => {
    const total16Gb = 17179869184;
    const mem = parseVmStat(M5_VM_STAT_FIXTURE, total16Gb);
    expect(mem.appBytes).toBe((294108 - 3027) * 16384);
    expect(mem.wiredBytes).toBe(210283 * 16384);
    expect(mem.compressedBytes).toBe(322515 * 16384);
    expect(mem.cachedBytes).toBe((174062 + 3027) * 16384);
    expect(mem.usedBytes).toBe(mem.appBytes + mem.wiredBytes + mem.compressedBytes);
    expect(mem.availableBytes).toBe(total16Gb - mem.usedBytes);
    expect(mem.swapOuts).toBe(8547057);
    expect(mem.usedPct).toBeGreaterThan(70);
    expect(mem.usedPct).toBeLessThan(88);
  });

  it('parses dual-volume APFS df -k output', () => {
    const disk = parseApfsDisk(M5_DF_FIXTURE);
    expect(disk.totalBytes).toBe(482746452 * 1024);
    expect(disk.availableBytes).toBe(266494680 * 1024);
    expect(disk.systemBytes).toBe(16879228 * 1024);
    expect(disk.userDataBytes).toBe(171246092 * 1024);
    expect(disk.usedBytes).toBe(disk.totalBytes - disk.availableBytes);
    expect(disk.otherVolumesBytes).toBe(disk.usedBytes - disk.systemBytes - disk.userDataBytes);
    expect(disk.usedPct).toBeCloseTo(44.8, 1);
  });

  it('parses netstat link-level traffic and pmset flags', () => {
    const net = parseNetstatBytes(M5_NETSTAT_FIXTURE);
    expect(net).toEqual({
      primaryInterface: 'en0',
      rxBytes: 946017367,
      txBytes: 248179725,
    });

    expect(parsePmsetStatus(' lowpowermode         1\n sleep 1')).toEqual({ lowPowerMode: true });
    expect(parsePmsetStatus(' lowpowermode         0\n')).toEqual({ lowPowerMode: false });

    const batt = parsePmsetBatt(
      "Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1) 89%; discharging; 7:06 remaining present: true"
    );
    expect(batt.timeRemainingMinutes).toBe(426);
    expect(batt.onACPower).toBe(false);
    expect(batt.isCharging).toBe(false);
  });

  it('parses ps process list and battery CLI output', () => {
    const procs = parsePsProcesses(
      '  PID  %CPU %MEM    RSS     ELAPSED COMMAND\n 1234  45.2  8.5 1423360    01:23:45 /opt/homebrew/bin/python3 train.py --epochs 100\n'
    );
    expect(procs).toHaveLength(1);
    expect(procs[0].pid).toBe(1234);
    expect(procs[0].cpuPct).toBe(45.2);
    expect(procs[0].name).toBe('python3');
    expect(procs[0].rssMb).toBe(1390);

    const smc = parseBatteryCliStatus('Battery is currently maintaining at 80%');
    expect(smc.chargeLimit).toBe(80);
  });
});
