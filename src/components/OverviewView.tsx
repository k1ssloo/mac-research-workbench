import React from 'react';
import {
  Activity,
  ArrowRight,
  BatteryCharging,
  Clock,
  Cpu,
  FileText,
  Flame,
  FolderKanban,
  HardDrive,
  Plus,
  Terminal,
  Zap,
} from 'lucide-react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  PRIORITY_META,
  RESEARCH_STAGES,
  type ExperimentEventPayload,
  type SystemTelemetrySnapshot,
  type WorkbenchData,
} from '../shared/types';
import { calculateStreak, daysUntil, formatBytes, formatLocalDate } from '../lib/format';
import type { NavTab } from './Sidebar';

interface OverviewViewProps {
  data: WorkbenchData;
  telemetry: SystemTelemetrySnapshot | null;
  experiments: ExperimentEventPayload;
  onNavigate: (tab: NavTab) => void;
  onQuickCreateTask: () => void;
  onExportWeeklyReport: () => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  data,
  telemetry,
  experiments,
  onNavigate,
  onQuickCreateTask,
  onExportWeeklyReport,
}) => {
  const todayKey = formatLocalDate();
  const todayEntry = data.activityLog.find((a) => a.date === todayKey);
  const todayFocusMin = todayEntry?.focusMinutes ?? 0;
  const streak = calculateStreak(data.activityLog);

  const activeProjects = data.projects.filter((p) => p.status === 'active');
  const openTasks = data.tasks.filter((t) => t.stage !== 'published');
  const runningWatched = experiments.watchedProcesses.filter((w) => w.status === 'running');
  const runningManaged = experiments.managedRuns.filter((r) => r.status === 'running');
  const activeExpCount = runningWatched.length + runningManaged.length;

  const urgentDeadlines = [
    ...activeProjects
      .filter((p) => p.deadline)
      .map((p) => ({
        id: `p-${p.id}`,
        title: `${p.title}（${p.venue || p.code}）`,
        kind: '课题节点',
        deadline: p.deadline!,
        days: daysUntil(p.deadline) ?? 999,
        color: p.color,
        progress: (() => {
          const pt = data.tasks.filter((t) => t.projectId === p.id);
          return pt.length ? Math.round(pt.reduce((s, t) => s + t.progress, 0) / pt.length) : 0;
        })(),
      })),
    ...openTasks
      .filter((t) => t.deadline)
      .map((t) => ({
        id: `t-${t.id}`,
        title: t.title,
        kind: RESEARCH_STAGES.find((s) => s.id === t.stage)?.shortLabel || '任务',
        deadline: t.deadline!,
        days: daysUntil(t.deadline) ?? 999,
        color: PRIORITY_META[t.priority].color,
        progress: t.progress,
      })),
  ]
    .sort((a, b) => a.days - b.days)
    .slice(0, 6);

  const chartData = (telemetry?.history ?? []).slice(-30).map((p) => ({
    time: new Date(p.timestamp).toLocaleTimeString('zh-CN', { minute: '2-digit', second: '2-digit' }),
    cpu: p.cpuPct,
    mem: p.memPct,
    watt: Math.abs(p.batteryWattage),
    rawWatt: p.batteryWattage,
  }));

  return (
    <div className="space-y-5">
      {/* Hero header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">科研工作台总览</h1>
          <p className="mt-0.5 text-xs opacity-65">
            掌控 {activeProjects.length} 个进行中课题、{openTasks.length} 项待推进任务与本机 Mac 实时硬件状态
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onQuickCreateTask}
            className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-500 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition hover:brightness-110"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新建任务</span>
          </button>
          <button
            onClick={() => onNavigate('experiments')}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700/35 bg-slate-800/40 px-3 py-1.5 text-xs font-medium transition hover:border-amber-400/40"
          >
            <Terminal className="h-3.5 w-3.5 text-amber-400" />
            <span>绑定实验进程</span>
          </button>
          <button
            onClick={onExportWeeklyReport}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700/35 bg-slate-800/40 px-3 py-1.5 text-xs font-medium transition hover:border-emerald-400/40"
          >
            <FileText className="h-3.5 w-3.5 text-emerald-400" />
            <span>导出科研周报</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div
          onClick={() => onNavigate('projects')}
          className="glass-panel cursor-pointer rounded-2xl p-4 transition hover:border-sky-400/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs opacity-65">活跃课题与待办任务</span>
            <FolderKanban className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold">{activeProjects.length}</span>
            <span className="text-xs opacity-60">课题 / {openTasks.length} 项任务</span>
          </div>
          <div className="mt-2 text-[11px] text-sky-400">
            {urgentDeadlines[0]
              ? `最近 DDL：${urgentDeadlines[0].days <= 0 ? '已到期' : `${urgentDeadlines[0].days} 天后`}`
              : '暂无临近截稿节点'}
          </div>
        </div>

        <div
          onClick={() => onNavigate('analytics')}
          className="glass-panel cursor-pointer rounded-2xl p-4 transition hover:border-indigo-400/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs opacity-65">今日专注与连续天数</span>
            <Flame className="h-4 w-4 text-orange-400" />
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold">{todayFocusMin}</span>
            <span className="text-xs opacity-60">分钟专注</span>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-orange-400">
            <span>连续科研打卡 {streak} 天</span>
          </div>
        </div>

        <div
          onClick={() => onNavigate('experiments')}
          className="glass-panel cursor-pointer rounded-2xl p-4 transition hover:border-amber-400/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs opacity-65">本地实验监控中</span>
            <Activity className={`h-4 w-4 ${activeExpCount > 0 ? 'animate-pulse text-amber-400' : 'text-slate-400'}`} />
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold">{activeExpCount}</span>
            <span className="text-xs opacity-60">个运行任务</span>
          </div>
          <div className="mt-2 text-[11px] opacity-70">
            {telemetry?.powerControl.caffeinateActive
              ? '已开启系统防休眠护航'
              : '未开启防休眠（可在实验页自动绑定）'}
          </div>
        </div>

        <div
          onClick={() => onNavigate('system')}
          className="glass-panel cursor-pointer rounded-2xl p-4 transition hover:border-emerald-400/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs opacity-65">Mac 电池与磁盘余量</span>
            <BatteryCharging className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold">
              {telemetry?.battery.hasBattery ? `${telemetry.battery.percentage}%` : 'AC'}
            </span>
            <span className="font-mono text-xs text-emerald-400">
              {telemetry?.battery.hasBattery
                ? `${telemetry.battery.wattage > 0 ? '+' : ''}${telemetry.battery.wattage.toFixed(1)}W`
                : '桌面电源'}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] opacity-70">
            <HardDrive className="h-3 w-3" />
            <span>
              磁盘可用 {telemetry ? formatBytes(telemetry.disk.availableBytes) : '--'}
            </span>
          </div>
        </div>
      </div>

      {/* Main grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Live Telemetry Sparkline Card */}
        <div className="glass-panel rounded-2xl p-4 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-sky-400" />
              <h2 className="text-sm font-semibold">Mac 实时算力与内存趋势</h2>
            </div>
            <button
              onClick={() => onNavigate('system')}
              className="flex items-center gap-1 text-xs text-sky-400 hover:underline"
            >
              <span>打开硬件全景</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="ovCpu" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#38bdf8" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="ovMem" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#a78bfa" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#a78bfa" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} minTickGap={24} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid rgba(148,163,184,0.2)',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Area type="monotone" dataKey="cpu" name="CPU %" stroke="#38bdf8" strokeWidth={2} fill="url(#ovCpu)" isAnimationActive={false} />
                <Area type="monotone" dataKey="mem" name="内存 %" stroke="#a78bfa" strokeWidth={2} fill="url(#ovMem)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3 border-t border-slate-700/20 pt-3 text-xs">
            <div className="glass-sub rounded-lg px-3 py-2">
              <div className="text-[10px] opacity-55">CPU 总占用</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-sky-400">
                {telemetry ? `${telemetry.cpu.totalPct.toFixed(1)}%` : '--'}
              </div>
            </div>
            <div className="glass-sub rounded-lg px-3 py-2">
              <div className="text-[10px] opacity-55">物理内存占用</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-indigo-400">
                {telemetry ? `${telemetry.memory.usedPct.toFixed(1)}%` : '--'}
              </div>
            </div>
            <div className="glass-sub rounded-lg px-3 py-2">
              <div className="text-[10px] opacity-55">电池功率 / 健康</div>
              <div className="mt-0.5 flex items-center gap-1 font-mono text-sm font-semibold text-emerald-400">
                <Zap className="h-3.5 w-3.5" />
                {telemetry?.battery.hasBattery
                  ? `${Math.abs(telemetry.battery.wattage).toFixed(1)}W · ${telemetry.battery.nominalHealthPct}%`
                  : 'AC'}
              </div>
            </div>
          </div>
        </div>

        {/* Upcoming DDL Panel */}
        <div className="glass-panel rounded-2xl p-4 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-rose-400" />
              <h2 className="text-sm font-semibold">近期截稿与 DDL 倒计时</h2>
            </div>
            <button
              onClick={() => onNavigate('projects')}
              className="text-xs text-sky-400 hover:underline"
            >
              管理全部
            </button>
          </div>
          {urgentDeadlines.length === 0 ? (
            <div className="flex h-52 items-center justify-center text-xs opacity-55">
              暂无设置截止日期的课题或任务
            </div>
          ) : (
            <div className="space-y-2.5">
              {urgentDeadlines.map((item) => {
                const urgent = item.days <= 7;
                return (
                  <div key={item.id} className="glass-sub rounded-xl p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="truncate text-xs font-medium">{item.title}</span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-[10px] opacity-60">
                          <span>{item.kind}</span>
                          <span>·</span>
                          <span>{item.deadline}</span>
                          <span>·</span>
                          <span>进度 {item.progress}%</span>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-semibold ${
                          urgent
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-slate-700/40 text-slate-300'
                        }`}
                      >
                        {item.days < 0
                          ? `逾期 ${Math.abs(item.days)} 天`
                          : item.days === 0
                            ? '今天截止'
                            : `${item.days} 天`}
                      </span>
                    </div>
                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-slate-700/35">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${item.progress}%`, backgroundColor: item.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Active Projects Summary */}
      <div className="glass-panel rounded-2xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">课题进度概览</h2>
          <button
            onClick={() => onNavigate('projects')}
            className="flex items-center gap-1 text-xs text-sky-400 hover:underline"
          >
            <span>进入看板</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {activeProjects.length === 0 ? (
            <div className="col-span-3 py-8 text-center text-xs opacity-55">
              还没有活跃课题，点击「课题与看板」创建你的第一个科研项目。
            </div>
          ) : (
            activeProjects.map((project) => {
              const pTasks = data.tasks.filter((t) => t.projectId === project.id);
              const done = pTasks.filter((t) => t.stage === 'published').length;
              const avg = pTasks.length
                ? Math.round(pTasks.reduce((s, t) => s + t.progress, 0) / pTasks.length)
                : 0;
              return (
                <div
                  key={project.id}
                  onClick={() => onNavigate('projects')}
                  className="glass-sub cursor-pointer rounded-xl p-3.5 transition hover:border-sky-400/35"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="rounded-md px-2 py-0.5 text-[10px] font-semibold"
                      style={{
                        backgroundColor: `${project.color}22`,
                        color: project.color,
                      }}
                    >
                      {project.code}
                    </span>
                    <span className="text-[11px] opacity-60">{project.venue || '未指定节点'}</span>
                  </div>
                  <div className="mt-2 line-clamp-1 text-sm font-semibold">{project.title}</div>
                  <div className="mt-3 flex items-center justify-between text-[11px] opacity-70">
                    <span>
                      已完成 {done}/{pTasks.length} 项任务
                    </span>
                    <span className="font-mono font-semibold" style={{ color: project.color }}>
                      {avg}%
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-700/35">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${avg}%`, backgroundColor: project.color }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
