import React, { useEffect, useState } from 'react';
import {
  Activity,
  Coffee,
  Download,
  Eye,
  FileText,
  FolderOpen,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Square,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ExperimentEventPayload,
  ExperimentNote,
  ProcessInfo,
  ResearchProject,
  ResearchTask,
} from '../shared/types';
import { formatCountdownMMSS, uid } from '../lib/format';
import { MarkdownPreview } from './MarkdownPreview';

interface ExperimentsFocusViewProps {
  projects: ResearchProject[];
  tasks: ResearchTask[];
  notes: ExperimentNote[];
  experiments: ExperimentEventPayload;
  focusState: {
    active: boolean;
    durationMinutes: number;
    remainingSeconds: number;
    taskId: string;
    keepAwake: boolean;
  };
  onUpdateFocus: (next: Partial<ExperimentsFocusViewProps['focusState']>) => void;
  onStartFocus: () => void;
  onPauseFocus: () => void;
  onResetFocus: () => void;
  onSaveNote: (note: ExperimentNote) => void;
  onDeleteNote: (id: string) => void;
  onRefreshExperiments: (payload: ExperimentEventPayload) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const ExperimentsFocusView: React.FC<ExperimentsFocusViewProps> = ({
  projects,
  tasks,
  notes,
  experiments,
  focusState,
  onUpdateFocus,
  onStartFocus,
  onPauseFocus,
  onResetFocus,
  onSaveNote,
  onDeleteNote,
  onRefreshExperiments,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'processes' | 'focus'>('processes');

  // Attach PID modal
  const [attachOpen, setAttachOpen] = useState(false);
  const [procList, setProcList] = useState<ProcessInfo[]>([]);
  const [procQuery, setProcQuery] = useState('');
  const [onlyScripts, setOnlyScripts] = useState(true);
  const [attachTaskId, setAttachTaskId] = useState('');
  const [attachPreventSleep, setAttachPreventSleep] = useState(true);

  // Managed run modal
  const [runOpen, setRunOpen] = useState(false);
  const [runTitle, setRunTitle] = useState('');
  const [runCommand, setRunCommand] = useState('');
  const [runCwd, setRunCwd] = useState('');
  const [runTaskId, setRunTaskId] = useState('');
  const [runPreventSleep, setRunPreventSleep] = useState(true);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

  // Notes editor state
  const [activeNoteId, setActiveNoteId] = useState<string | null>(notes[0]?.id || null);
  const [noteMode, setNoteMode] = useState<'split' | 'edit' | 'preview'>('split');

  useEffect(() => {
    if (!activeNoteId && notes.length > 0) setActiveNoteId(notes[0].id);
  }, [notes, activeNoteId]);

  const activeNote = notes.find((n) => n.id === activeNoteId) || null;
  const selectedRun =
    experiments.managedRuns.find((r) => r.id === selectedRunId) ||
    experiments.managedRuns[0] ||
    null;

  async function openAttachModal() {
    setAttachOpen(true);
    const list = await window.workbench.listProcesses();
    setProcList(list);
  }

  async function refreshProcList() {
    const list = await window.workbench.listProcesses();
    setProcList(list);
  }

  const filteredProcs = procList.filter((p) => {
    const q = procQuery.trim().toLowerCase();
    const isScript = /python|pytorch|torch|mlx|julia|matlab|rscript|node|cargo|train|eval|jupyter/i.test(
      `${p.name} ${p.command}`
    );
    if (onlyScripts && !isScript) return false;
    if (!q) return true;
    return `${p.pid} ${p.name} ${p.command}`.toLowerCase().includes(q);
  });

  async function handleAttach(proc: ProcessInfo) {
    const linkedTask = tasks.find((t) => t.id === attachTaskId);
    const next = await window.workbench.watchProcess({
      pid: proc.pid,
      name: proc.name,
      command: proc.command,
      projectId: linkedTask?.projectId,
      taskId: linkedTask?.id,
      preventSleep: attachPreventSleep,
    });
    onRefreshExperiments(next);
    setAttachOpen(false);
    onNotify(`已绑定监控进程 ${proc.name} (PID ${proc.pid})`);
  }

  async function handleStartManaged() {
    if (!runCommand.trim()) {
      onNotify('请输入实验命令', true);
      return;
    }
    const linkedTask = tasks.find((t) => t.id === runTaskId);
    const res = await window.workbench.startManagedExperiment({
      title: runTitle || runCommand.slice(0, 28),
      command: runCommand,
      cwd: runCwd,
      projectId: linkedTask?.projectId,
      taskId: linkedTask?.id,
      preventSleep: runPreventSleep,
    });
    if (res.ok && res.state) {
      onRefreshExperiments(res.state);
      setRunOpen(false);
      setRunTitle('');
      setRunCommand('');
      onNotify(res.message);
    } else {
      onNotify(res.message, true);
    }
  }

  function handleCreateNote() {
    const now = new Date().toISOString();
    const newNote: ExperimentNote = {
      id: uid('note'),
      projectId: projects[0]?.id,
      title: `实验日志 ${new Date().toLocaleDateString('zh-CN')}`,
      tags: ['实验记录'],
      contentMarkdown: `# 实验记录\n\n## 目标与参数\n- 参数：\n\n## 结果观察\n- 待补充\n\n## 下一步\n- `,
      createdAt: now,
      updatedAt: now,
    };
    onSaveNote(newNote);
    setActiveNoteId(newNote.id);
  }

  const totalSeconds = Math.max(1, focusState.durationMinutes * 60);
  const pct = Math.max(0, Math.min(1, 1 - focusState.remainingSeconds / totalSeconds));
  const radius = 84;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">实验进程监控与专注日志</h1>
          <p className="mt-0.5 text-xs opacity-65">
            绑定本地 Python / 训练脚本进程自动防休眠，配套科研专注计时器与 Markdown 实验笔记本
          </p>
        </div>

        <div className="flex rounded-xl border border-slate-700/30 p-1 text-xs">
          <button
            onClick={() => setSubTab('processes')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
              subTab === 'processes' ? 'bg-sky-500/20 text-sky-400' : 'opacity-65 hover:opacity-100'
            }`}
          >
            <Terminal className="h-3.5 w-3.5" />
            <span>实验进程监控</span>
          </button>
          <button
            onClick={() => setSubTab('focus')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
              subTab === 'focus' ? 'bg-indigo-500/20 text-indigo-400' : 'opacity-65 hover:opacity-100'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>专注计时与实验笔记</span>
          </button>
        </div>
      </div>

      {subTab === 'processes' ? (
        <div className="space-y-4">
          {/* Action bar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={openAttachModal}
              className="flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/25"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>绑定现有进程 (Attach PID)</span>
            </button>
            <button
              onClick={() => {
                setRunCwd(projects[0]?.codePath || '');
                setRunOpen(true);
              }}
              className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-500 px-3 py-1.5 text-xs font-medium text-white hover:brightness-110"
            >
              <Play className="h-3.5 w-3.5" />
              <span>启动并托管实验命令</span>
            </button>
            {(experiments.watchedProcesses.some((w) => w.status === 'exited') ||
              experiments.managedRuns.some((r) => r.status !== 'running')) && (
              <button
                onClick={async () => {
                  const next = await window.workbench.clearFinishedExperiments();
                  onRefreshExperiments(next);
                }}
                className="ml-auto rounded-lg border border-slate-700/30 px-3 py-1.5 text-xs opacity-75 hover:opacity-100"
              >
                清理已结束记录
              </button>
            )}
          </div>

          {/* Watched external processes */}
          <div className="glass-panel rounded-2xl p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-amber-400" />
                <h2 className="text-sm font-semibold">已绑定监控的外部进程</h2>
              </div>
              <span className="text-[11px] opacity-55">每 3 秒自动刷新 · 退出时发送 macOS 系统通知</span>
            </div>

            {experiments.watchedProcesses.length === 0 ? (
              <div className="glass-sub rounded-xl py-8 text-center text-xs opacity-55">
                暂未绑定任何外部进程。点击上方「绑定现有进程」可将终端正在运行的训练脚本关联到科研任务。
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {experiments.watchedProcesses.map((w) => {
                  const linkedTask = tasks.find((t) => t.id === w.taskId);
                  return (
                    <div key={w.id} className="glass-sub rounded-xl p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                w.status === 'running' ? 'animate-pulse bg-emerald-400' : 'bg-slate-500'
                              }`}
                            />
                            <span className="font-semibold text-xs">{w.name}</span>
                            <span className="font-mono text-[10px] opacity-55">PID {w.pid}</span>
                          </div>
                          <div className="mt-1 truncate font-mono text-[10px] opacity-60">
                            {w.command}
                          </div>
                        </div>
                        <button
                          onClick={async () => {
                            const next = await window.workbench.unwatchProcess(w.id);
                            onRefreshExperiments(next);
                          }}
                          className="rounded p-1 text-rose-400 opacity-70 hover:bg-rose-500/15 hover:opacity-100"
                          title="解除监控"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="rounded bg-sky-500/15 px-2 py-0.5 font-mono text-sky-400">
                          CPU {w.lastCpuPct.toFixed(1)}%
                        </span>
                        <span className="rounded bg-indigo-500/15 px-2 py-0.5 font-mono text-indigo-400">
                          RAM {w.lastMemMb.toFixed(0)} MB
                        </span>
                        <span className="rounded bg-slate-700/40 px-2 py-0.5 font-mono">
                          耗时 {w.lastElapsed}
                        </span>
                        {w.preventSleep && w.status === 'running' && (
                          <span className="flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-400">
                            <Coffee className="h-3 w-3" />
                            防休眠中
                          </span>
                        )}
                      </div>
                      {linkedTask && (
                        <div className="mt-2 text-[10px] opacity-65">
                          关联任务：{linkedTask.title}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Managed Runs & Live Log Viewer */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="glass-panel rounded-2xl p-4 lg:col-span-5">
              <h2 className="mb-3 text-sm font-semibold">工作台托管实验列表</h2>
              {experiments.managedRuns.length === 0 ? (
                <div className="glass-sub rounded-xl py-8 text-center text-xs opacity-55">
                  暂未启动托管实验命令。点击「启动并托管实验命令」可实时捕获 stdout/stderr 日志。
                </div>
              ) : (
                <div className="space-y-2">
                  {experiments.managedRuns.map((run) => (
                    <div
                      key={run.id}
                      onClick={() => setSelectedRunId(run.id)}
                      className={`glass-sub cursor-pointer rounded-xl p-3 transition ${
                        selectedRun?.id === run.id ? 'ring-1 ring-sky-400/50' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold">{run.title}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            run.status === 'running'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : run.status === 'completed'
                                ? 'bg-sky-500/20 text-sky-300'
                                : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {run.status === 'running'
                            ? '运行中'
                            : run.status === 'completed'
                              ? '已完成'
                              : run.status === 'stopped'
                                ? '已停止'
                                : '异常退出'}
                        </span>
                      </div>
                      <div className="mt-1 truncate font-mono text-[10px] opacity-60">
                        $ {run.command}
                      </div>
                      {run.status === 'running' && (
                        <button
                          onClick={async (e) => {
                            e.stopPropagation();
                            const next = await window.workbench.stopManagedExperiment(run.id);
                            onRefreshExperiments(next);
                          }}
                          className="mt-2 flex items-center gap-1 rounded bg-rose-500/20 px-2 py-1 text-[10px] text-rose-300 hover:bg-rose-500/30"
                        >
                          <Square className="h-2.5 w-2.5" />
                          <span>停止实验</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="glass-panel rounded-2xl p-4 lg:col-span-7">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-semibold">
                  实时终端输出 {selectedRun ? `· ${selectedRun.title}` : ''}
                </span>
                {selectedRun?.pid && (
                  <span className="font-mono text-[11px] opacity-60">PID {selectedRun.pid}</span>
                )}
              </div>
              <pre className="h-64 overflow-y-auto rounded-xl border border-slate-700/40 bg-slate-950/90 p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
                {selectedRun
                  ? selectedRun.logs.join('\n') || '等待输出...'
                  : '// 选择左侧托管实验或启动新命令以实时查看输出日志'}
              </pre>
            </div>
          </div>
        </div>
      ) : (
        /* Focus timer + Markdown notes */
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Focus Timer Card */}
          <div className="glass-panel flex flex-col items-center rounded-2xl p-5 lg:col-span-4">
            <h2 className="self-start text-sm font-semibold">科研专注计时器</h2>
            <p className="mt-0.5 self-start text-[11px] opacity-60">实时同步至 macOS 顶部菜单栏</p>

            <div className="relative my-5 flex h-52 w-52 items-center justify-center">
              <svg className="h-52 w-52 -rotate-90" viewBox="0 0 200 200">
                <circle
                  cx="100"
                  cy="100"
                  r={radius}
                  stroke="rgba(148,163,184,0.16)"
                  strokeWidth="10"
                  fill="none"
                />
                <circle
                  cx="100"
                  cy="100"
                  r={radius}
                  stroke="url(#focusGrad)"
                  strokeWidth="10"
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference * (1 - pct)}
                  className="transition-all duration-700"
                />
                <defs>
                  <linearGradient id="focusGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#38bdf8" />
                    <stop offset="100%" stopColor="#818cf8" />
                  </linearGradient>
                </defs>
              </svg>
              <div className="absolute text-center">
                <div className="font-mono text-4xl font-bold tracking-tight">
                  {formatCountdownMMSS(focusState.remainingSeconds)}
                </div>
                <div className="mt-1 text-[11px] opacity-60">
                  {focusState.active ? '深度专注中...' : '准备开始'}
                </div>
              </div>
            </div>

            {/* Duration Presets */}
            <div className="mb-3 flex gap-1.5">
              {[25, 50, 90].map((min) => (
                <button
                  key={min}
                  disabled={focusState.active}
                  onClick={() =>
                    onUpdateFocus({
                      durationMinutes: min,
                      remainingSeconds: min * 60,
                    })
                  }
                  className={`rounded-lg px-3 py-1 text-xs font-medium transition disabled:opacity-40 ${
                    focusState.durationMinutes === min
                      ? 'bg-indigo-500/25 text-indigo-300 ring-1 ring-indigo-400/40'
                      : 'bg-slate-800/40 opacity-75 hover:opacity-100'
                  }`}
                >
                  {min} 分钟
                </button>
              ))}
            </div>

            <div className="w-full space-y-2.5 text-xs">
              <div>
                <label className="mb-1 block opacity-65">关联科研任务</label>
                <select
                  value={focusState.taskId}
                  onChange={(e) => onUpdateFocus({ taskId: e.target.value })}
                  className="w-full rounded-lg border border-slate-700/40 bg-slate-900/60 px-2.5 py-1.5 outline-none"
                >
                  <option value="">不关联特定任务</option>
                  {tasks
                    .filter((t) => t.stage !== 'published')
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                </select>
              </div>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-800/35 px-3 py-2">
                <input
                  type="checkbox"
                  checked={focusState.keepAwake}
                  onChange={(e) => onUpdateFocus({ keepAwake: e.target.checked })}
                  className="accent-sky-400"
                />
                <span>专注期间自动保持屏幕常亮 (caffeinate)</span>
              </label>
            </div>

            <div className="mt-4 flex w-full gap-2">
              {focusState.active ? (
                <button
                  onClick={onPauseFocus}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500/25 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/35"
                >
                  <Pause className="h-3.5 w-3.5" />
                  <span>暂停</span>
                </button>
              ) : (
                <button
                  onClick={onStartFocus}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-500 py-2 text-xs font-semibold text-white hover:brightness-110"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>开始专注</span>
                </button>
              )}
              <button
                onClick={onResetFocus}
                className="rounded-xl border border-slate-700/35 px-3 py-2 text-xs opacity-75 hover:opacity-100"
              >
                重置
              </button>
            </div>
          </div>

          {/* Markdown Experiment Notebook */}
          <div className="glass-panel flex min-h-[480px] flex-col rounded-2xl p-4 lg:col-span-8">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Markdown 实验笔记</h2>
              <div className="flex items-center gap-1.5">
                <div className="flex rounded-lg border border-slate-700/30 p-0.5 text-[11px]">
                  {(['edit', 'split', 'preview'] as const).map((m) => (
                    <button
                      key={m}
                      onClick={() => setNoteMode(m)}
                      className={`rounded px-2 py-0.5 ${
                        noteMode === m ? 'bg-sky-500/20 text-sky-400' : 'opacity-60'
                      }`}
                    >
                      {m === 'edit' ? '编辑' : m === 'split' ? '分栏' : '预览'}
                    </button>
                  ))}
                </div>
                {activeNote && (
                  <button
                    onClick={async () => {
                      const res = await window.workbench.exportNoteMarkdown(
                        activeNote.title,
                        activeNote.contentMarkdown
                      );
                      if (res.ok) onNotify(res.message);
                    }}
                    className="rounded-lg border border-slate-700/35 p-1.5 opacity-75 hover:opacity-100"
                    title="导出为 .md 文件"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  onClick={handleCreateNote}
                  className="flex items-center gap-1 rounded-lg bg-sky-500/20 px-2.5 py-1 text-xs font-medium text-sky-400 hover:bg-sky-500/30"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>新建笔记</span>
                </button>
              </div>
            </div>

            <div className="flex flex-1 gap-3 overflow-hidden">
              <div className="w-44 shrink-0 space-y-1.5 overflow-y-auto pr-1">
                {notes.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => setActiveNoteId(n.id)}
                    className={`cursor-pointer rounded-xl p-2.5 text-xs transition ${
                      activeNoteId === n.id
                        ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-400/30'
                        : 'glass-sub opacity-75 hover:opacity-100'
                    }`}
                  >
                    <div className="line-clamp-2 font-medium">{n.title}</div>
                    <div className="mt-1 text-[10px] opacity-55">
                      {new Date(n.updatedAt).toLocaleDateString('zh-CN')}
                    </div>
                  </div>
                ))}
              </div>

              {activeNote ? (
                <div className="flex flex-1 flex-col gap-2 overflow-hidden">
                  <div className="flex items-center gap-2">
                    <input
                      value={activeNote.title}
                      onChange={(e) =>
                        onSaveNote({
                          ...activeNote,
                          title: e.target.value,
                          updatedAt: new Date().toISOString(),
                        })
                      }
                      className="flex-1 rounded-lg border border-slate-700/35 bg-slate-900/45 px-3 py-1.5 text-xs font-semibold outline-none focus:border-sky-400"
                    />
                    <button
                      onClick={() => {
                        onDeleteNote(activeNote.id);
                        setActiveNoteId(notes.find((n) => n.id !== activeNote.id)?.id || null);
                      }}
                      className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className={`grid flex-1 gap-3 overflow-hidden ${noteMode === 'split' ? 'grid-cols-2' : 'grid-cols-1'}`}>
                    {noteMode !== 'preview' && (
                      <textarea
                        value={activeNote.contentMarkdown}
                        onChange={(e) =>
                          onSaveNote({
                            ...activeNote,
                            contentMarkdown: e.target.value,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        className="h-full resize-none rounded-xl border border-slate-700/35 bg-slate-950/60 p-3 font-mono text-xs leading-relaxed outline-none focus:border-sky-400"
                      />
                    )}
                    {noteMode !== 'edit' && (
                      <div className="glass-sub h-full overflow-y-auto rounded-xl p-3">
                        <MarkdownPreview content={activeNote.contentMarkdown} />
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-1 items-center justify-center text-xs opacity-50">
                  点击右上角「新建笔记」开始记录实验参数与结果
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Attach PID Modal */}
      {attachOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="glass-panel flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-semibold">绑定本地正在运行的实验进程</h3>
              <button onClick={() => setAttachOpen(false)} className="rounded p-1 hover:bg-slate-700/40">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 opacity-50" />
                <input
                  value={procQuery}
                  onChange={(e) => setProcQuery(e.target.value)}
                  placeholder="搜索 PID / python / train / 进程名..."
                  className="w-full rounded-lg border border-slate-700/40 bg-slate-900/55 py-1.5 pl-8 pr-3 outline-none"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700/35 px-2.5 py-1.5">
                <input
                  type="checkbox"
                  checked={onlyScripts}
                  onChange={(e) => setOnlyScripts(e.target.checked)}
                  className="accent-amber-400"
                />
                <span>仅看科研脚本</span>
              </label>
              <button
                onClick={refreshProcList}
                className="rounded-lg border border-slate-700/35 p-1.5 hover:bg-slate-700/40"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mb-3 grid grid-cols-2 gap-2 text-xs">
              <select
                value={attachTaskId}
                onChange={(e) => setAttachTaskId(e.target.value)}
                className="rounded-lg border border-slate-700/40 bg-slate-900/60 px-2.5 py-1.5 outline-none"
              >
                <option value="">关联科研任务（可选）</option>
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-emerald-500/10 px-3 py-1.5 text-emerald-300">
                <input
                  type="checkbox"
                  checked={attachPreventSleep}
                  onChange={(e) => setAttachPreventSleep(e.target.checked)}
                  className="accent-emerald-400"
                />
                <span>运行期间自动防休眠</span>
              </label>
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
              {filteredProcs.length === 0 ? (
                <div className="py-10 text-center text-xs opacity-50">
                  未匹配到进程，可取消勾选「仅看科研脚本」查看全部本机进程。
                </div>
              ) : (
                filteredProcs.slice(0, 50).map((proc) => (
                  <div
                    key={proc.pid}
                    className="glass-sub flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-amber-400">PID {proc.pid}</span>
                        <span className="font-semibold">{proc.name}</span>
                        <span className="opacity-55">
                          CPU {proc.cpuPct}% · {proc.rssMb} MB
                        </span>
                      </div>
                      <div className="truncate font-mono text-[10px] opacity-55">{proc.command}</div>
                    </div>
                    <button
                      onClick={() => handleAttach(proc)}
                      className="shrink-0 rounded-lg bg-sky-500 px-3 py-1 text-[11px] font-medium text-white hover:bg-sky-400"
                    >
                      绑定
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Managed Experiment Modal */}
      {runOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="glass-panel w-full max-w-lg rounded-2xl p-5 text-xs">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">启动并托管新实验命令</h3>
              <button onClick={() => setRunOpen(false)} className="rounded p-1 hover:bg-slate-700/40">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block opacity-70">实验名称</label>
                <input
                  value={runTitle}
                  onChange={(e) => setRunTitle(e.target.value)}
                  placeholder="例如：Baseline 32K 评测"
                  className="w-full rounded-lg border border-slate-700/40 bg-slate-900/55 px-3 py-2 outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block opacity-70">执行命令 *</label>
                <input
                  value={runCommand}
                  onChange={(e) => setRunCommand(e.target.value)}
                  placeholder="python3 -u train.py --epochs 50"
                  className="w-full rounded-lg border border-slate-700/40 bg-slate-900/55 px-3 py-2 font-mono outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block opacity-70">工作目录</label>
                <div className="flex gap-2">
                  <input
                    value={runCwd}
                    onChange={(e) => setRunCwd(e.target.value)}
                    placeholder="默认主目录"
                    className="flex-1 rounded-lg border border-slate-700/40 bg-slate-900/55 px-3 py-2 outline-none"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const d = await window.workbench.selectDirectory('选择实验工作目录');
                      if (d) setRunCwd(d);
                    }}
                    className="flex items-center gap-1 rounded-lg border border-slate-700/40 px-3 py-2 hover:border-sky-400"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    <span>选择</span>
                  </button>
                </div>
              </div>
              <div>
                <label className="mb-1 block opacity-70">关联科研任务</label>
                <select
                  value={runTaskId}
                  onChange={(e) => setRunTaskId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700/40 bg-slate-900/60 px-2.5 py-2 outline-none"
                >
                  <option value="">不关联特定任务</option>
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-emerald-500/10 px-3 py-2 text-emerald-300">
                <input
                  type="checkbox"
                  checked={runPreventSleep}
                  onChange={(e) => setRunPreventSleep(e.target.checked)}
                  className="accent-emerald-400"
                />
                <span>实验运行期间自动绑定系统防休眠（结束后自动释放）</span>
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setRunOpen(false)}
                className="rounded-lg border border-slate-700/40 px-4 py-1.5"
              >
                取消
              </button>
              <button
                onClick={handleStartManaged}
                className="rounded-lg bg-sky-500 px-4 py-1.5 font-medium text-white hover:bg-sky-400"
              >
                立即启动
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
