import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { ActionResult, PowerControlState, SmcInstallProgress } from '../../src/shared/types';
import { parseBatteryCliStatus } from '../telemetry/parsers';

const execFileAsync = promisify(execFile);

const BATTERY_CANDIDATE_PATHS = [
  '/opt/homebrew/bin/battery',
  '/usr/local/bin/battery',
  path.join(os.homedir(), '.battery', 'battery'),
];

const BREW_CANDIDATE_PATHS = ['/opt/homebrew/bin/brew', '/usr/local/bin/brew'];

export class PowerControlService {
  private caffeinateProc: ChildProcess | null = null;
  private caffeinateMode: 'system' | 'display' | null = null;
  private caffeinateEndsAt: number | null = null;
  private caffeinateWaitPid: number | null = null;
  private caffeinateTimer: NodeJS.Timeout | null = null;

  private smcToolPath: string | null = null;
  private smcChargeLimit: number | null = null;
  private smcStatusText = '未检测到 battery SMC 工具';
  private installingSmc = false;

  constructor() {
    this.detectSmcToolSync();
  }

  private detectSmcToolSync(): string | null {
    for (const candidate of BATTERY_CANDIDATE_PATHS) {
      if (fs.existsSync(candidate)) {
        this.smcToolPath = candidate;
        return candidate;
      }
    }
    this.smcToolPath = null;
    return null;
  }

  private detectBrewPath(): string | null {
    for (const candidate of BREW_CANDIDATE_PATHS) {
      if (fs.existsSync(candidate)) return candidate;
    }
    return null;
  }

  getState(lowPowerMode: boolean): PowerControlState {
    this.detectSmcToolSync();
    return {
      caffeinateActive: this.caffeinateProc !== null && !this.caffeinateProc.killed,
      caffeinateMode: this.caffeinateMode,
      caffeinateEndsAt: this.caffeinateEndsAt,
      caffeinateWaitPid: this.caffeinateWaitPid,
      lowPowerMode,
      smcToolInstalled: this.smcToolPath !== null,
      smcToolPath: this.smcToolPath,
      smcChargeLimit: this.smcChargeLimit,
      smcStatusText: this.smcToolPath ? this.smcStatusText : '未安装开源 battery CLI（可一键通过 Homebrew 安装）',
    };
  }

  stopCaffeinate(): void {
    if (this.caffeinateTimer) {
      clearTimeout(this.caffeinateTimer);
      this.caffeinateTimer = null;
    }
    if (this.caffeinateProc && !this.caffeinateProc.killed) {
      try {
        this.caffeinateProc.kill('SIGTERM');
      } catch {
        // Ignore
      }
    }
    this.caffeinateProc = null;
    this.caffeinateMode = null;
    this.caffeinateEndsAt = null;
    this.caffeinateWaitPid = null;
  }

  setCaffeinate(input: {
    enabled: boolean;
    mode?: 'system' | 'display';
    durationMinutes?: number | null;
    waitPid?: number | null;
  }): ActionResult {
    this.stopCaffeinate();
    if (!input.enabled) {
      return { ok: true, message: '已关闭防休眠模式，恢复 macOS 默认电源策略' };
    }

    const mode = input.mode || 'system';
    const args: string[] = mode === 'display' ? ['-d', '-i'] : ['-i', '-s'];

    if (input.durationMinutes && input.durationMinutes > 0) {
      const seconds = Math.round(input.durationMinutes * 60);
      args.push('-t', String(seconds));
      this.caffeinateEndsAt = Date.now() + seconds * 1000;
      this.caffeinateTimer = setTimeout(() => {
        this.stopCaffeinate();
      }, seconds * 1000 + 1000);
    }

    if (input.waitPid && input.waitPid > 0) {
      args.push('-w', String(input.waitPid));
      this.caffeinateWaitPid = input.waitPid;
    }

    try {
      const proc = spawn('/usr/bin/caffeinate', args, { stdio: 'ignore' });
      this.caffeinateProc = proc;
      this.caffeinateMode = mode;

      proc.once('exit', () => {
        if (this.caffeinateProc === proc) {
          this.stopCaffeinate();
        }
      });
      proc.once('error', () => {
        if (this.caffeinateProc === proc) {
          this.stopCaffeinate();
        }
      });

      const modeLabel = mode === 'display' ? '屏幕常亮 + 防休眠' : '系统防休眠';
      const durLabel = input.durationMinutes ? `（${input.durationMinutes} 分钟）` : '（持续开启）';
      return { ok: true, message: `已开启${modeLabel}${durLabel}` };
    } catch (err) {
      this.stopCaffeinate();
      return { ok: false, message: `启动 caffeinate 失败: ${(err as Error).message}` };
    }
  }

  async setLowPowerMode(enabled: boolean): Promise<ActionResult> {
    const val = enabled ? '1' : '0';
    const script = `do shell script "/usr/bin/pmset -a lowpowermode ${val}" with administrator privileges`;
    try {
      await execFileAsync('/usr/bin/osascript', ['-e', script], { timeout: 60_000 });
      return {
        ok: true,
        message: enabled ? '已开启 macOS 低电量模式' : '已关闭 macOS 低电量模式',
      };
    } catch (err) {
      const msg = (err as Error).message || '';
      if (msg.includes('User canceled') || msg.includes('-128')) {
        return { ok: false, cancelled: true, message: '已取消管理员授权，低电量模式未变更' };
      }
      return { ok: false, message: `切换低电量模式失败: ${msg}` };
    }
  }

  async refreshSmcStatus(currentLowPowerMode = false): Promise<PowerControlState> {
    const bin = this.detectSmcToolSync();
    if (!bin) {
      this.smcChargeLimit = null;
      this.smcStatusText = '未安装开源 battery CLI';
      return this.getState(currentLowPowerMode);
    }

    try {
      const { stdout } = await execFileAsync(bin, ['status'], { timeout: 6000 });
      const parsed = parseBatteryCliStatus(stdout);
      this.smcChargeLimit = parsed.chargeLimit;
      this.smcStatusText = parsed.statusText || 'SMC 控制已就绪';
    } catch {
      this.smcStatusText = '已检测到 battery CLI（可能需要执行 battery visudo 完成免密授权）';
    }
    return this.getState(currentLowPowerMode);
  }

  async setSmcChargeLimit(limitPct: number): Promise<ActionResult> {
    const bin = this.detectSmcToolSync();
    if (!bin) {
      return {
        ok: false,
        message: '尚未检测到开源 battery CLI，请先点击「一键安装 SMC 驱动」。',
      };
    }

    const clamped = Math.max(50, Math.min(100, Math.round(limitPct)));
    const args = clamped >= 100 ? ['maintain', 'stop'] : ['maintain', String(clamped)];

    try {
      await execFileAsync(bin, args, { timeout: 15_000 });
      this.smcChargeLimit = clamped >= 100 ? null : clamped;
      this.smcStatusText =
        clamped >= 100 ? '已恢复充至 100%（默认模式）' : `正在保持充电上限 ${clamped}%`;
      return {
        ok: true,
        message: clamped >= 100 ? '已取消充电上限，允许充至 100%' : `已将硬件充电上限设为 ${clamped}%`,
      };
    } catch {
      // Fallback: request macOS admin authorization dialog for first-time visudo or SMC write
      const cmd = `${bin} ${args.join(' ')}`;
      const script = `do shell script "${cmd.replace(/"/g, '\\"')}" with administrator privileges`;
      try {
        await execFileAsync('/usr/bin/osascript', ['-e', script], { timeout: 60_000 });
        this.smcChargeLimit = clamped >= 100 ? null : clamped;
        this.smcStatusText =
          clamped >= 100 ? '已恢复充至 100%（默认模式）' : `正在保持充电上限 ${clamped}%`;
        return {
          ok: true,
          message: clamped >= 100 ? '已取消充电上限' : `已通过管理员授权设置充电上限 ${clamped}%`,
        };
      } catch (authErr) {
        const msg = (authErr as Error).message || '';
        if (msg.includes('User canceled') || msg.includes('-128')) {
          return { ok: false, cancelled: true, message: '已取消管理员授权，充电上限未变更' };
        }
        return {
          ok: false,
          message: `设置充电上限失败：若首次安装 battery，请在终端执行一次 "battery visudo" 完成 SMC 权限初始化。(${msg})`,
        };
      }
    }
  }

  async installSmcBatteryTool(onProgress: (p: SmcInstallProgress) => void): Promise<ActionResult> {
    if (this.installingSmc) {
      return { ok: false, message: '正在安装 battery CLI，请稍候…' };
    }
    const brewPath = this.detectBrewPath();
    if (!brewPath) {
      return { ok: false, message: '未找到 Homebrew，请先安装 Homebrew 后再试。' };
    }

    this.installingSmc = true;
    onProgress({ line: `检测到 Homebrew: ${brewPath}`, done: false });
    onProgress({ line: '正在执行: brew install --cask battery ...', done: false });

    return new Promise((resolve) => {
      const proc = spawn(brewPath, ['install', '--cask', 'battery'], {
        env: { ...process.env, HOMEBREW_NO_AUTO_UPDATE: '1' },
      });

      const handleChunk = (chunk: Buffer) => {
        const lines = chunk.toString('utf-8').split(/\r?\n/);
        for (const line of lines) {
          if (line.trim()) {
            onProgress({ line: line.trim(), done: false });
          }
        }
      };

      proc.stdout.on('data', handleChunk);
      proc.stderr.on('data', handleChunk);

      proc.once('error', (err) => {
        this.installingSmc = false;
        onProgress({ line: `安装出错: ${err.message}`, done: true, success: false });
        resolve({ ok: false, message: `安装失败: ${err.message}` });
      });

      proc.once('exit', async (code) => {
        this.installingSmc = false;
        const found = this.detectSmcToolSync();
        if (code === 0 || found) {
          await this.refreshSmcStatus();
          onProgress({
            line: found
              ? `安装完成 (${found})。首次使用充电上限时可能会弹出管理员授权提示。`
              : 'Homebrew 安装完成，请打开一次 Battery 应用以初始化 CLI。',
            done: true,
            success: true,
          });
          resolve({
            ok: true,
            message: found ? 'SMC battery 驱动安装成功！' : '已安装 Battery.app，请首次打开以完成 CLI 初始化。',
          });
        } else {
          onProgress({ line: `brew 退出码: ${code}`, done: true, success: false });
          resolve({ ok: false, message: `brew install 退出码 ${code}` });
        }
      });
    });
  }

  terminateProcess(pid: number, force = false): ActionResult {
    if (!Number.isInteger(pid) || pid <= 100) {
      return { ok: false, message: '为保证系统安全，禁止结束 PID ≤ 100 的核心系统进程' };
    }
    if (pid === process.pid || pid === process.ppid) {
      return { ok: false, message: '不能结束工作台自身进程' };
    }
    try {
      process.kill(pid, force ? 'SIGKILL' : 'SIGTERM');
      return {
        ok: true,
        message: `已向进程 PID ${pid} 发送 ${force ? 'SIGKILL' : 'SIGTERM'} 终止信号`,
      };
    } catch (err) {
      return { ok: false, message: `结束进程失败: ${(err as Error).message}` };
    }
  }

  cleanup(): void {
    this.stopCaffeinate();
  }
}
