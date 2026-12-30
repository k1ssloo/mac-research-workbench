import React from 'react';
import {
  BarChart3,
  Cpu,
  FlaskConical,
  KanbanSquare,
  LayoutDashboard,
} from 'lucide-react';

export type NavTab = 'overview' | 'projects' | 'experiments' | 'analytics' | 'system';

interface SidebarProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  activeExperiments: number;
  lowBattery: boolean;
  openTaskCount: number;
}

const NAV_ITEMS: { id: NavTab; label: string; desc: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'overview', label: '总览工作台', desc: '全局状态与快启', icon: LayoutDashboard },
  { id: 'projects', label: '课题与看板', desc: '全周期与 DDL', icon: KanbanSquare },
  { id: 'experiments', label: '实验与专注', desc: '进程监控与日志', icon: FlaskConical },
  { id: 'analytics', label: '投入可视化', desc: '热力图与统计', icon: BarChart3 },
  { id: 'system', label: 'Mac 与电量', desc: '硬件、磁盘与 SMC', icon: Cpu },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelect,
  activeExperiments,
  lowBattery,
  openTaskCount,
}) => {
  return (
    <aside className="flex w-52 shrink-0 flex-col justify-between border-r border-slate-700/20 p-3">
      <nav className="space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelect(item.id)}
              className={`group flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left transition ${
                active
                  ? 'bg-gradient-to-r from-sky-500/20 to-indigo-500/15 text-sky-400 ring-1 ring-sky-400/30'
                  : 'opacity-75 hover:bg-slate-800/40 hover:opacity-100'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Icon className={`h-4 w-4 ${active ? 'text-sky-400' : 'opacity-80'}`} />
                <div>
                  <div className="text-[13px] font-medium leading-tight">{item.label}</div>
                  <div className="text-[10px] opacity-55">{item.desc}</div>
                </div>
              </div>
              {item.id === 'projects' && openTaskCount > 0 && (
                <span className="rounded-full bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-sky-400">
                  {openTaskCount}
                </span>
              )}
              {item.id === 'experiments' && activeExperiments > 0 && (
                <span className="rounded-full bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                  {activeExperiments}
                </span>
              )}
              {item.id === 'system' && lowBattery && (
                <span className="h-2 w-2 rounded-full bg-rose-500 shadow-[0_0_8px_#f43f5e]" />
              )}
            </button>
          );
        })}
      </nav>

      <div className="glass-sub rounded-xl p-3 text-[11px] leading-relaxed">
        <div className="mb-1 flex items-center justify-between font-medium opacity-90">
          <span>本地数据存储</span>
          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-400">
            离线安全
          </span>
        </div>
        <p className="opacity-60">所有科研任务、实验日志与硬件遥测均仅保存在本机 macOS。</p>
      </div>
    </aside>
  );
};
