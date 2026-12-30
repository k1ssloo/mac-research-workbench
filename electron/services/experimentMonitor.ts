import { execFile, spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { promisify } from 'node:util';
import type {
  ExperimentEventPayload,
  ManagedExperimentRun,
  WatchedProcess,
} from '../../src/shared/types';
import { parsePsProcesses } from '../telemetry/parsers';

const execFileAsync = promisify(execFile);

export interface ExperimentCallbacks {
  onChange: (payload: ExperimentEventPayload) => void;
  onExperimentFinished: (info: { title: string; status: string; taskId?: string; durationText?: string }) => void;
}

export class ExperimentMonitorService {
  private watched: WatchedProcess[] = [];
  private managedRuns: ManagedExperimentRun[] = [];
  private childProcs = new Map<string, ChildProcess>();
  private caffeinateProcs = new Map<string, ChildProcess>();
  private pollTimer: NodeJS.Timeout | null = null;

  constructor(private readonly callbacks: ExperimentCallbacks) {}

  start(): void {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => {
      void this.pollWatchedProcesses();
    }, 3000);
  }

  stop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    for (const proc of this.caffeinateProcs.values()) {
      try {
        proc.kill('SIGTERM');
      } catch {
        // Ignore
      }
    }
    this.caffeinateProcs.clear();
  }

  getState(): ExperimentEventPayload {
    return {
      watchedProcesses: [...this.watched],
      managedRuns: this.managedRuns.map((r) => ({ ...r, logs: [...r.logs] })),
    };
  }

  private emit(): void {
    this.callbacks.onChange(this.getState());
  }

  private spawnPidCaffeinate(key: string, pid: number): void {
    this.stopPidCaffeinate(key);
    try {
      const cProc = spawn('/usr/bin/caffeinate', ['-i', '-w', String(pid)], {
        stdio: 'ignore',
      });
      this.caffeinateProcs.set(key, cProc);
      cProc.once('exit', () => {
        if (this.caffeinateProcs.get(key) === cProc) {
          this.caffeinateProcs.delete(key);
        }
      });
    } catch {
      // Non-fatal
    }
  }

  private stopPidCaffeinate(key: string): void {
    const existing = this.caffeinateProcs.get(key);
    if (existing) {
      try {
        existing.kill('SIGTERM');
      } catch {
        // Ignore
      }
      this.caffeinateProcs.delete(key);
    }
  }

  async watchProcess(input: {
    pid: number;
    name: string;
    command: string;
    projectId?: string;
    taskId?: string;
    preventSleep: boolean;
  }): Promise<ExperimentEventPayload> {
    const duplicate = this.watched.find((w) => w.pid === input.pid && w.status === 'running');
    if (duplicate) {
      return this.getState();
    }

    const id = `watch-${crypto.randomUUID().slice(0, 8)}`;
    const entry: WatchedProcess = {
      id,
      pid: input.pid,
      name: input.name,
      command: input.command,
      projectId: input.projectId,
      taskId: input.taskId,
      preventSleep: input.preventSleep,
      startedWatchingAt: new Date().toISOString(),
      lastCpuPct: 0,
      lastMemMb: 0,
      lastElapsed: '00:00',
      status: 'running',
    };

    this.watched.unshift(entry);
    if (input.preventSleep) {
      this.spawnPidCaffeinate(id, input.pid);
    }
    await this.pollWatchedProcesses();
    this.emit();
    return this.getState();
  }

  unwatchProcess(id: string): ExperimentEventPayload {
    this.stopPidCaffeinate(id);
    this.watched = this.watched.filter((w) => w.id !== id);
    this.emit();
    return this.getState();
  }

  private async pollWatchedProcesses(): Promise<void> {
    const running = this.watched.filter((w) => w.status === 'running');
    if (running.length === 0) return;

    let changed = false;
    for (const item of running) {
      try {
        const { stdout } = await execFileAsync(
          '/bin/ps',
          ['-p', String(item.pid), '-o', 'pid,pcpu,pmem,rss,etime,command'],
          { timeout: 3000 }
        );
        const parsed = parsePsProcesses(stdout, 1);
        if (parsed.length === 0) {
          item.status = 'exited';
          item.finishedAt = new Date().toISOString();
          item.lastCpuPct = 0;
          this.stopPidCaffeinate(item.id);
          changed = true;
          this.callbacks.onExperimentFinished({
            title: item.name,
            status: '已结束',
            taskId: item.taskId,
            durationText: item.lastElapsed,
          });
        } else {
          const p = parsed[0];
          item.lastCpuPct = p.cpuPct;
          item.lastMemMb = p.rssMb;
          item.lastElapsed = p.elapsed;
          changed = true;
        }
      } catch {
        item.status = 'exited';
        item.finishedAt = new Date().toISOString();
        item.lastCpuPct = 0;
        this.stopPidCaffeinate(item.id);
        changed = true;
        this.callbacks.onExperimentFinished({
          title: item.name,
          status: '已结束',
          taskId: item.taskId,
          durationText: item.lastElapsed,
        });
      }
    }

    if (changed) this.emit();
  }

  startManagedExperiment(input: {
    title: string;
    command: string;
    cwd: string;
    projectId?: string;
    taskId?: string;
    preventSleep: boolean;
  }): { ok: boolean; message: string; state?: ExperimentEventPayload } {
    const trimmedCmd = input.command.trim();
    if (!trimmedCmd) {
      return { ok: false, message: '请输入有效的实验命令' };
    }

    const workDir = input.cwd && fs.existsSync(input.cwd) ? input.cwd : process.env.HOME || '/';
    const id = `run-${crypto.randomUUID().slice(0, 8)}`;

    const run: ManagedExperimentRun = {
      id,
      title: input.title.trim() || trimmedCmd.slice(0, 32),
      command: trimmedCmd,
      cwd: workDir,
      projectId: input.projectId,
      taskId: input.taskId,
      preventSleep: input.preventSleep,
      status: 'running',
      startedAt: new Date().toISOString(),
      logs: [`[${new Date().toLocaleTimeString('zh-CN')}] 启动命令: ${trimmedCmd}`, `[cwd] ${workDir}`],
    };

    try {
      const child = spawn('/bin/zsh', ['-lc', trimmedCmd], {
        cwd: workDir,
        env: { ...process.env, PYTHONUNBUFFERED: '1' },
      });

      run.pid = child.pid;
      this.childProcs.set(id, child);
      this.managedRuns.unshift(run);

      if (input.preventSleep && child.pid) {
        this.spawnPidCaffeinate(id, child.pid);
        run.logs.push(`[power] 已绑定防休眠护航 (caffeinate -w ${child.pid})`);
      }

      const appendLogs = (chunk: Buffer, prefix = '') => {
        const lines = chunk.toString('utf-8').split(/\r?\n/);
        for (const line of lines) {
          if (line.length > 0) {
            run.logs.push(prefix ? `${prefix}${line}` : line);
          }
        }
        if (run.logs.length > 500) {
          run.logs = run.logs.slice(run.logs.length - 500);
        }
        this.emit();
      };

      child.stdout.on('data', (d) => appendLogs(d));
      child.stderr.on('data', (d) => appendLogs(d, '[stderr] '));

      child.once('error', (err) => {
        run.status = 'failed';
        run.finishedAt = new Date().toISOString();
        run.logs.push(`[error] ${err.message}`);
        this.stopPidCaffeinate(id);
        this.childProcs.delete(id);
        this.emit();
      });

      child.once('exit', (code) => {
        if (run.status === 'running') {
          run.status = code === 0 ? 'completed' : 'failed';
        }
        run.exitCode = code;
        run.finishedAt = new Date().toISOString();
        run.logs.push(
          `[${new Date().toLocaleTimeString('zh-CN')}] 进程退出，退出码: ${code ?? 'unknown'}`
        );
        this.stopPidCaffeinate(id);
        this.childProcs.delete(id);
        this.emit();

        this.callbacks.onExperimentFinished({
          title: run.title,
          status: run.status === 'completed' ? '已完成' : run.status === 'stopped' ? '已停止' : `异常退出 (${code})`,
          taskId: run.taskId,
        });
      });

      this.emit();
      return { ok: true, message: `已启动实验「${run.title}」(PID ${child.pid})`, state: this.getState() };
    } catch (err) {
      return { ok: false, message: `启动实验失败: ${(err as Error).message}` };
    }
  }

  stopManagedExperiment(id: string): ExperimentEventPayload {
    const run = this.managedRuns.find((r) => r.id === id);
    const child = this.childProcs.get(id);
    if (run && run.status === 'running') {
      run.status = 'stopped';
      run.logs.push(`[${new Date().toLocaleTimeString('zh-CN')}] 收到手动停止指令`);
    }
    this.stopPidCaffeinate(id);
    if (child && !child.killed) {
      try {
        child.kill('SIGTERM');
      } catch {
        // Ignore
      }
    }
    this.emit();
    return this.getState();
  }

  clearFinished(): ExperimentEventPayload {
    this.watched = this.watched.filter((w) => w.status === 'running');
    this.managedRuns = this.managedRuns.filter((r) => r.status === 'running');
    this.emit();
    return this.getState();
  }
}
