import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Award, Clock, Flame, TrendingUp } from 'lucide-react';
import { RESEARCH_STAGES, type ActivityLogEntry, type WorkbenchData } from '../shared/types';
import { calculateStreak, formatLocalDate } from '../lib/format';

interface AnalyticsViewProps {
  data: WorkbenchData;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ data }) => {
  const [hoveredDay, setHoveredDay] = useState<{ date: string; entry?: ActivityLogEntry } | null>(null);

  const activityMap = useMemo(() => {
    const map = new Map<string, ActivityLogEntry>();
    for (const entry of data.activityLog) {
      map.set(entry.date, entry);
    }
    return map;
  }, [data.activityLog]);

  // Build 24 weeks (168 days) heatmap grid aligned to Sunday start
  const heatmapWeeks = useMemo(() => {
    const today = new Date();
    const end = new Date(today);
    const totalDays = 24 * 7;
    const start = new Date(end);
    start.setDate(end.getDate() - totalDays + 1);
    // Align back to Sunday
    start.setDate(start.getDate() - start.getDay());

    const weeks: { date: string; level: number; score: number; entry?: ActivityLogEntry }[][] = [];
    const cursor = new Date(start);

    while (cursor <= end || weeks.length < 24) {
      const col: { date: string; level: number; score: number; entry?: ActivityLogEntry }[] = [];
      for (let d = 0; d < 7; d++) {
        const key = formatLocalDate(cursor);
        const entry = activityMap.get(key);
        const score = entry
          ? entry.focusMinutes +
            entry.milestonesCompleted * 25 +
            entry.tasksCompleted * 45 +
            entry.experimentsRun * 20
          : 0;
        let level = 0;
        if (score > 0) level = 1;
        if (score >= 45) level = 2;
        if (score >= 100) level = 3;
        if (score >= 180) level = 4;
        col.push({ date: key, level, score, entry });
        cursor.setDate(cursor.getDate() + 1);
      }
      weeks.push(col);
      if (weeks.length >= 25) break;
    }
    return weeks;
  }, [activityMap]);

  const totalFocusHours = useMemo(() => {
    const min = data.activityLog.reduce((s, a) => s + a.focusMinutes, 0);
    return (min / 60).toFixed(1);
  }, [data.activityLog]);

  const activeDays = data.activityLog.filter((a) => a.focusMinutes > 0 || a.tasksCompleted > 0).length;
  const totalMilestones = data.activityLog.reduce((s, a) => s + a.milestonesCompleted, 0);
  const streak = calculateStreak(data.activityLog);

  // Last 14 days trend
  const trend14 = useMemo(() => {
    const arr = [];
    const today = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = formatLocalDate(d);
      const entry = activityMap.get(key);
      arr.push({
        label: `${d.getMonth() + 1}/${d.getDate()}`,
        focusMinutes: entry?.focusMinutes ?? 0,
        output: (entry?.milestonesCompleted ?? 0) + (entry?.tasksCompleted ?? 0),
      });
    }
    return arr;
  }, [activityMap]);

  // Project focus distribution
  const projectDist = useMemo(() => {
    return data.projects.map((p) => {
      const mins = data.focusSessions
        .filter((f) => f.projectId === p.id)
        .reduce((s, f) => s + f.completedMinutes, 0);
      const pTasks = data.tasks.filter((t) => t.projectId === p.id);
      const estWeight = pTasks.reduce((s, t) => s + (t.estimatedHours || 2), 0);
      return {
        name: p.code,
        fullTitle: p.title,
        color: p.color,
        minutes: mins > 0 ? mins : estWeight * 15,
        realMinutes: mins,
      };
    });
  }, [data.projects, data.focusSessions, data.tasks]);

  // Tasks by stage
  const stageData = useMemo(() => {
    return RESEARCH_STAGES.map((stage) => ({
      name: stage.shortLabel,
      count: data.tasks.filter((t) => t.stage === stage.id).length,
      color: stage.color,
    }));
  }, [data.tasks]);

  const HEAT_COLORS = [
    'rgba(148,163,184,0.12)',
    'rgba(56,189,248,0.28)',
    'rgba(56,189,248,0.52)',
    'rgba(99,102,241,0.75)',
    'rgba(52,211,153,0.92)',
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight">科研投入与进度可视化</h1>
        <p className="mt-0.5 text-xs opacity-65">
          追踪长期科研节奏、各课题投入占比与里程碑推进效率
        </p>
      </div>

      {/* Summary metrics */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs opacity-65">
            <span>累计专注投入</span>
            <Clock className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold">{totalFocusHours} h</div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs opacity-65">
            <span>连续科研打卡</span>
            <Flame className="h-4 w-4 text-orange-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold">{streak} 天</div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs opacity-65">
            <span>活跃科研天数</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold">{activeDays} 天</div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs opacity-65">
            <span>累计完成里程碑</span>
            <Award className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-2 font-mono text-2xl font-bold">{totalMilestones} 项</div>
        </div>
      </div>

      {/* GitHub-style Research Heatmap */}
      <div className="glass-panel rounded-2xl p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">科研活跃度热力图（近 24 周）</h2>
            <p className="text-[11px] opacity-60">
              {hoveredDay
                ? `${hoveredDay.date}：专注 ${hoveredDay.entry?.focusMinutes ?? 0} 分钟 · 里程碑 ${hoveredDay.entry?.milestonesCompleted ?? 0} 项 · 实验 ${hoveredDay.entry?.experimentsRun ?? 0} 次`
                : '鼠标悬停任意方格查看当天科研投入详情'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] opacity-65">
            <span>低</span>
            {HEAT_COLORS.map((c, idx) => (
              <span
                key={idx}
                className="h-3 w-3 rounded-sm"
                style={{ backgroundColor: c }}
              />
            ))}
            <span>高</span>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="flex gap-1.5">
            {heatmapWeeks.map((week, wi) => (
              <div key={wi} className="flex flex-col gap-1.5">
                {week.map((day) => (
                  <div
                    key={day.date}
                    onMouseEnter={() => setHoveredDay({ date: day.date, entry: day.entry })}
                    onMouseLeave={() => setHoveredDay(null)}
                    className="h-3.5 w-3.5 cursor-pointer rounded-[3px] transition hover:scale-125"
                    style={{ backgroundColor: HEAT_COLORS[day.level] }}
                    title={`${day.date}: ${day.entry?.focusMinutes ?? 0} min`}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="glass-panel rounded-2xl p-4 lg:col-span-7">
          <h2 className="mb-3 text-sm font-semibold">近 14 天专注时长与任务产出</h2>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={trend14} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="left" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid rgba(148,163,184,0.2)',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Bar yAxisId="left" dataKey="focusMinutes" name="专注分钟" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="output" name="完成节点数" stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-4 lg:col-span-5">
          <h2 className="mb-3 text-sm font-semibold">各课题科研投入占比</h2>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={projectDist}
                  dataKey="minutes"
                  nameKey="name"
                  innerRadius={45}
                  outerRadius={70}
                  paddingAngle={4}
                >
                  {projectDist.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid rgba(148,163,184,0.2)',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-1.5 text-xs">
            {projectDist.map((p) => (
              <div key={p.name} className="flex items-center justify-between">
                <div className="flex items-center gap-2 truncate">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: p.color }} />
                  <span className="truncate">{p.fullTitle}</span>
                </div>
                <span className="shrink-0 font-mono opacity-75">
                  {p.realMinutes > 0 ? `${p.realMinutes} 分钟` : '按预估工时'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Stage distribution */}
      <div className="glass-panel rounded-2xl p-4">
        <h2 className="mb-3 text-sm font-semibold">科研生命周期阶段任务分布</h2>
        <div className="h-48 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={stageData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
              <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  border: '1px solid rgba(148,163,184,0.2)',
                  borderRadius: 10,
                  fontSize: 12,
                }}
              />
              <Bar dataKey="count" name="任务数" radius={[6, 6, 0, 0]}>
                {stageData.map((s, idx) => (
                  <Cell key={idx} fill={s.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
