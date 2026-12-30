import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Circle,
  ExternalLink,
  FileText,
  FolderOpen,
  KanbanSquare,
  List,
  Plus,
  Terminal,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import {
  PRIORITY_META,
  RESEARCH_STAGES,
  type MilestoneItem,
  type ResearchProject,
  type ResearchStage,
  type ResearchTask,
  type TaskPriority,
} from '../shared/types';
import { daysUntil, uid } from '../lib/format';

interface ProjectsKanbanViewProps {
  projects: ResearchProject[];
  tasks: ResearchTask[];
  onSaveProject: (project: ResearchProject) => void;
  onDeleteProject: (id: string) => void;
  onSaveTask: (task: ResearchTask) => void;
  onDeleteTask: (id: string) => void;
  onMilestoneToggle: (taskId: string, milestoneId: string) => void;
  onStartFocusForTask: (task: ResearchTask) => void;
  onNotify: (msg: string, isError?: boolean) => void;
  initialOpenCreateTask?: boolean;
  onConsumedCreateTask?: () => void;
}

const PROJECT_COLORS = ['#38bdf8', '#a78bfa', '#10b981', '#f59e0b', '#ec4899', '#6366f1', '#14b8a6'];

export const ProjectsKanbanView: React.FC<ProjectsKanbanViewProps> = ({
  projects,
  tasks,
  onSaveProject,
  onDeleteProject,
  onSaveTask,
  onDeleteTask,
  onMilestoneToggle,
  onStartFocusForTask,
  onNotify,
  initialOpenCreateTask,
  onConsumedCreateTask,
}) => {
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');

  const [editingProject, setEditingProject] = useState<ResearchProject | null>(null);
  const [editingTask, setEditingTask] = useState<ResearchTask | null>(null);
  const [newMilestoneText, setNewMilestoneText] = useState('');

  React.useEffect(() => {
    if (initialOpenCreateTask) {
      openNewTaskModal('experiment');
      onConsumedCreateTask?.();
    }
  }, [initialOpenCreateTask]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (selectedProjectId !== 'all' && t.projectId !== selectedProjectId) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      return true;
    });
  }, [tasks, selectedProjectId, priorityFilter]);

  function openNewProjectModal() {
    const now = new Date().toISOString();
    setEditingProject({
      id: uid('proj'),
      title: '',
      code: 'NEW',
      venue: '',
      color: PROJECT_COLORS[projects.length % PROJECT_COLORS.length],
      status: 'active',
      deadline: '',
      codePath: '',
      paperPath: '',
      externalUrl: '',
      description: '',
      createdAt: now,
      updatedAt: now,
    });
  }

  function openNewTaskModal(stage: ResearchStage = 'ideation') {
    const defaultProj =
      selectedProjectId !== 'all' ? selectedProjectId : projects[0]?.id || '';
    if (!defaultProj) {
      onNotify('请先创建一个科研课题', true);
      openNewProjectModal();
      return;
    }
    const now = new Date().toISOString();
    setEditingTask({
      id: uid('task'),
      projectId: defaultProj,
      title: '',
      description: '',
      stage,
      priority: 'medium',
      progress: 0,
      milestones: [],
      deadline: '',
      tags: [],
      estimatedHours: 4,
      createdAt: now,
      updatedAt: now,
    });
    setNewMilestoneText('');
  }

  function advanceTaskStage(task: ResearchTask) {
    const idx = RESEARCH_STAGES.findIndex((s) => s.id === task.stage);
    if (idx < RESEARCH_STAGES.length - 1) {
      const nextStage = RESEARCH_STAGES[idx + 1].id;
      onSaveTask({
        ...task,
        stage: nextStage,
        progress: nextStage === 'published' ? 100 : task.progress,
        completedAt: nextStage === 'published' ? new Date().toISOString() : task.completedAt,
        updatedAt: new Date().toISOString(),
      });
    }
  }

  function addMilestoneToDraft() {
    if (!editingTask || !newMilestoneText.trim()) return;
    const item: MilestoneItem = {
      id: uid('ms'),
      title: newMilestoneText.trim(),
      completed: false,
    };
    const nextMs = [...editingTask.milestones, item];
    const done = nextMs.filter((m) => m.completed).length;
    setEditingTask({
      ...editingTask,
      milestones: nextMs,
      progress: Math.round((done / nextMs.length) * 100),
    });
    setNewMilestoneText('');
  }

  async function pickCodeDir() {
    const dir = await window.workbench.selectDirectory('选择课题本地代码目录');
    if (dir && editingProject) {
      setEditingProject({ ...editingProject, codePath: dir });
    }
  }

  async function pickPaperPath() {
    const file = await window.workbench.selectFile('选择课题论文 / 文档文件');
    if (file && editingProject) {
      setEditingProject({ ...editingProject, paperPath: file });
    }
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">课题全周期与里程碑看板</h1>
          <p className="mt-0.5 text-xs opacity-65">
            管理立项、文献、实验、撰写、投稿各阶段任务，一键直达本地代码目录与论文文档
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={openNewProjectModal}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700/35 bg-slate-800/40 px-3 py-1.5 text-xs font-medium transition hover:border-sky-400/40"
          >
            <Plus className="h-3.5 w-3.5 text-sky-400" />
            <span>新建课题</span>
          </button>
          <button
            onClick={() => openNewTaskModal('experiment')}
            className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-500 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:brightness-110"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新建任务</span>
          </button>
        </div>
      </div>

      {/* Project Strip */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        <button
          onClick={() => setSelectedProjectId('all')}
          className={`glass-panel rounded-2xl p-3.5 text-left transition ${
            selectedProjectId === 'all' ? 'ring-1 ring-sky-400/60' : 'hover:border-slate-500/40'
          }`}
        >
          <div className="text-[11px] opacity-60">全部科研课题</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-bold">{projects.length}</span>
            <span className="text-xs opacity-60">课题 / {tasks.length} 项任务</span>
          </div>
          <div className="mt-2 text-[11px] text-sky-400">查看跨课题全局排期</div>
        </button>

        {projects.map((p) => {
          const pTasks = tasks.filter((t) => t.projectId === p.id);
          const avg = pTasks.length
            ? Math.round(pTasks.reduce((s, t) => s + t.progress, 0) / pTasks.length)
            : 0;
          const dLeft = daysUntil(p.deadline);
          const selected = selectedProjectId === p.id;
          return (
            <div
              key={p.id}
              onClick={() => setSelectedProjectId(p.id)}
              className={`glass-panel cursor-pointer rounded-2xl p-3.5 transition ${
                selected ? 'ring-1 ring-sky-400/60' : 'hover:border-slate-500/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                  style={{ backgroundColor: `${p.color}22`, color: p.color }}
                >
                  {p.code}
                </span>
                <div className="flex items-center gap-1.5">
                  {dLeft !== null && (
                    <span
                      className={`text-[10px] font-medium ${
                        dLeft <= 7 ? 'text-rose-400' : 'opacity-60'
                      }`}
                    >
                      {dLeft < 0 ? `逾期${Math.abs(dLeft)}天` : `DDL ${dLeft}天`}
                    </span>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingProject(p);
                    }}
                    className="rounded px-1 py-0.5 text-[10px] opacity-60 hover:bg-slate-700/40 hover:opacity-100"
                  >
                    编辑
                  </button>
                </div>
              </div>
              <div className="mt-1.5 line-clamp-1 text-sm font-semibold">{p.title}</div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-700/35">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${avg}%`, backgroundColor: p.color }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between gap-1">
                <span className="text-[10px] opacity-60">
                  {pTasks.length} 任务 · {avg}%
                </span>
                <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                  {p.codePath && (
                    <>
                      <button
                        title="在 Finder 打开代码目录"
                        onClick={() => void window.workbench.openPath(p.codePath!)}
                        className="rounded p-1 opacity-70 hover:bg-sky-500/20 hover:text-sky-300"
                      >
                        <FolderOpen className="h-3 w-3" />
                      </button>
                      <button
                        title="在 Terminal 打开代码目录"
                        onClick={() => void window.workbench.openInTerminal(p.codePath!)}
                        className="rounded p-1 opacity-70 hover:bg-amber-500/20 hover:text-amber-300"
                      >
                        <Terminal className="h-3 w-3" />
                      </button>
                    </>
                  )}
                  {p.paperPath && (
                    <button
                      title="打开论文/文档"
                      onClick={() => void window.workbench.openPath(p.paperPath!)}
                      className="rounded p-1 opacity-70 hover:bg-emerald-500/20 hover:text-emerald-300"
                    >
                      <FileText className="h-3 w-3" />
                    </button>
                  )}
                  {p.externalUrl && (
                    <button
                      title="打开外部链接 (arXiv / OpenReview / Overleaf)"
                      onClick={() => void window.workbench.openExternalUrl(p.externalUrl!)}
                      className="rounded p-1 opacity-70 hover:bg-indigo-500/20 hover:text-indigo-300"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Filters & View Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs">
          <span className="opacity-60">优先级筛选：</span>
          {['all', 'critical', 'high', 'medium', 'low'].map((pri) => (
            <button
              key={pri}
              onClick={() => setPriorityFilter(pri)}
              className={`rounded-lg px-2.5 py-1 transition ${
                priorityFilter === pri
                  ? 'bg-sky-500/20 font-medium text-sky-400 ring-1 ring-sky-400/30'
                  : 'opacity-65 hover:bg-slate-800/40'
              }`}
            >
              {pri === 'all' ? '全部' : PRIORITY_META[pri as TaskPriority].label}
            </button>
          ))}
        </div>

        <div className="flex items-center rounded-lg border border-slate-700/30 p-0.5 text-xs">
          <button
            onClick={() => setViewMode('kanban')}
            className={`flex items-center gap-1 rounded-md px-2.5 py-1 ${
              viewMode === 'kanban' ? 'bg-sky-500/20 text-sky-400' : 'opacity-65'
            }`}
          >
            <KanbanSquare className="h-3.5 w-3.5" />
            <span>看板</span>
          </button>
          <button
            onClick={() => setViewMode('table')}
            className={`flex items-center gap-1 rounded-md px-2.5 py-1 ${
              viewMode === 'table' ? 'bg-sky-500/20 text-sky-400' : 'opacity-65'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            <span>列表</span>
          </button>
        </div>
      </div>

      {/* Kanban View */}
      {viewMode === 'kanban' ? (
        <div className="flex gap-3 overflow-x-auto pb-3">
          {RESEARCH_STAGES.map((stage) => {
            const stageTasks = filteredTasks.filter((t) => t.stage === stage.id);
            return (
              <div
                key={stage.id}
                className="glass-panel flex w-72 shrink-0 flex-col rounded-2xl p-3"
              >
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: stage.color }}
                    />
                    <span className="text-xs font-semibold">{stage.label}</span>
                    <span className="rounded-full bg-slate-700/40 px-1.5 py-0.5 text-[10px] opacity-80">
                      {stageTasks.length}
                    </span>
                  </div>
                  <button
                    onClick={() => openNewTaskModal(stage.id)}
                    title={`在「${stage.label}」新建任务`}
                    className="rounded p-1 opacity-60 hover:bg-slate-700/40 hover:opacity-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="space-y-2.5">
                  {stageTasks.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-700/35 py-6 text-center text-[11px] opacity-45">
                      暂无任务
                    </div>
                  ) : (
                    stageTasks.map((task) => {
                      const proj = projects.find((p) => p.id === task.projectId);
                      const priMeta = PRIORITY_META[task.priority];
                      const dLeft = daysUntil(task.deadline);
                      const msDone = task.milestones.filter((m) => m.completed).length;

                      return (
                        <div
                          key={task.id}
                          onClick={() => {
                            setEditingTask(task);
                            setNewMilestoneText('');
                          }}
                          className="glass-sub cursor-pointer rounded-xl p-3 transition hover:border-sky-400/40"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                              style={{ backgroundColor: priMeta.bg, color: priMeta.color }}
                            >
                              {priMeta.label}
                            </span>
                            {proj && (
                              <span
                                className="truncate text-[10px] font-semibold"
                                style={{ color: proj.color }}
                              >
                                {proj.code}
                              </span>
                            )}
                          </div>

                          <div className="mt-2 text-xs font-semibold leading-snug">{task.title}</div>

                          {/* Milestones inline preview */}
                          {task.milestones.length > 0 && (
                            <div className="mt-2 space-y-1">
                              {task.milestones.slice(0, 2).map((ms) => (
                                <button
                                  key={ms.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onMilestoneToggle(task.id, ms.id);
                                  }}
                                  className="flex w-full items-center gap-1.5 text-left text-[10px] opacity-75 hover:opacity-100"
                                >
                                  {ms.completed ? (
                                    <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                                  ) : (
                                    <Circle className="h-3 w-3 shrink-0 opacity-50" />
                                  )}
                                  <span className={`truncate ${ms.completed ? 'line-through opacity-55' : ''}`}>
                                    {ms.title}
                                  </span>
                                </button>
                              ))}
                              {task.milestones.length > 2 && (
                                <div className="text-[10px] opacity-50">
                                  还有 {task.milestones.length - 2} 个子里程碑...
                                </div>
                              )}
                            </div>
                          )}

                          {/* Progress bar */}
                          <div className="mt-2.5 flex items-center justify-between text-[10px] opacity-65">
                            <span>
                              {task.milestones.length > 0
                                ? `里程碑 ${msDone}/${task.milestones.length}`
                                : '进度'}
                            </span>
                            <span className="font-mono font-semibold">{task.progress}%</span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-700/35">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{ width: `${task.progress}%`, backgroundColor: stage.color }}
                            />
                          </div>

                          <div
                            className="mt-2.5 flex items-center justify-between border-t border-slate-700/20 pt-2 text-[10px]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span className={dLeft !== null && dLeft <= 5 ? 'font-semibold text-rose-400' : 'opacity-55'}>
                              {dLeft === null
                                ? '无 DDL'
                                : dLeft < 0
                                  ? `逾期 ${Math.abs(dLeft)}天`
                                  : `剩 ${dLeft}天`}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                title="为此任务开启科研专注"
                                onClick={() => onStartFocusForTask(task)}
                                className="rounded p-1 opacity-70 hover:bg-indigo-500/20 hover:text-indigo-300"
                              >
                                <Timer className="h-3 w-3" />
                              </button>
                              {stage.id !== 'published' && (
                                <button
                                  title="推进至下一阶段"
                                  onClick={() => advanceTaskStage(task)}
                                  className="flex items-center rounded bg-slate-700/40 px-1.5 py-0.5 opacity-80 hover:bg-sky-500/20 hover:text-sky-300"
                                >
                                  <span>推进</span>
                                  <ChevronRight className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Table view */
        <div className="glass-panel overflow-x-auto rounded-2xl">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-700/25 text-[11px] opacity-65">
                <th className="px-4 py-3">任务名称</th>
                <th className="px-3 py-3">课题</th>
                <th className="px-3 py-3">阶段</th>
                <th className="px-3 py-3">优先级</th>
                <th className="px-3 py-3">进度</th>
                <th className="px-3 py-3">DDL</th>
                <th className="px-4 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              {filteredTasks.map((task) => {
                const proj = projects.find((p) => p.id === task.projectId);
                const stage = RESEARCH_STAGES.find((s) => s.id === task.stage);
                const pri = PRIORITY_META[task.priority];
                return (
                  <tr
                    key={task.id}
                    onClick={() => setEditingTask(task)}
                    className="cursor-pointer border-b border-slate-700/15 transition hover:bg-slate-800/30"
                  >
                    <td className="px-4 py-3 font-medium">{task.title}</td>
                    <td className="px-3 py-3">
                      {proj && (
                        <span style={{ color: proj.color }} className="font-semibold">
                          {proj.code}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className="rounded px-2 py-0.5 text-[10px]"
                        style={{ backgroundColor: `${stage?.color}22`, color: stage?.color }}
                      >
                        {stage?.label}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className="rounded px-2 py-0.5 text-[10px]"
                        style={{ backgroundColor: pri.bg, color: pri.color }}
                      >
                        {pri.label}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono">{task.progress}%</td>
                    <td className="px-3 py-3 opacity-70">{task.deadline || '-'}</td>
                    <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => onStartFocusForTask(task)}
                        className="mr-2 rounded px-2 py-1 text-[11px] text-indigo-400 hover:bg-indigo-500/15"
                      >
                        专注
                      </button>
                      <button
                        onClick={() => onDeleteTask(task.id)}
                        className="rounded px-2 py-1 text-[11px] text-rose-400 hover:bg-rose-500/15"
                      >
                        删除
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Project Modal */}
      {editingProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="glass-panel max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">
                {projects.some((p) => p.id === editingProject.id) ? '编辑科研课题' : '新建科研课题'}
              </h3>
              <button onClick={() => setEditingProject(null)} className="rounded p-1 hover:bg-slate-700/40">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block opacity-70">课题名称 *</label>
                <input
                  value={editingProject.title}
                  onChange={(e) => setEditingProject({ ...editingProject, title: e.target.value })}
                  placeholder="例如：高效大模型推理优化"
                  className="w-full rounded-lg border border-slate-700/40 bg-slate-900/50 px-3 py-2 outline-none focus:border-sky-400"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block opacity-70">简称代号</label>
                  <input
                    value={editingProject.code}
                    onChange={(e) => setEditingProject({ ...editingProject, code: e.target.value.toUpperCase() })}
                    placeholder="LLM-OPT"
                    className="w-full rounded-lg border border-slate-700/40 bg-slate-900/50 px-3 py-2 outline-none focus:border-sky-400"
                  />
                </div>
                <div>
                  <label className="mb-1 block opacity-70">目标会议 / 节点</label>
                  <input
                    value={editingProject.venue}
                    onChange={(e) => setEditingProject({ ...editingProject, venue: e.target.value })}
                    placeholder="NeurIPS 2027"
                    className="w-full rounded-lg border border-slate-700/40 bg-slate-900/50 px-3 py-2 outline-none focus:border-sky-400"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block opacity-70">截止日期 (DDL)</label>
                  <input
                    type="date"
                    value={editingProject.deadline || ''}
                    onChange={(e) => setEditingProject({ ...editingProject, deadline: e.target.value })}
                    className="w-full rounded-lg border border-slate-700/40 bg-slate-900/50 px-3 py-2 outline-none focus:border-sky-400"
                  />
                </div>
                <div>
                  <label className="mb-1 block opacity-70">课题标识色</label>
                  <div className="flex items-center gap-1.5 pt-1.5">
                    {PROJECT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setEditingProject({ ...editingProject, color: c })}
                        className={`h-6 w-6 rounded-full transition ${
                          editingProject.color === c ? 'scale-110 ring-2 ring-white' : ''
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
              </div>
              <div>
                <label className="mb-1 block opacity-70">本地代码目录</label>
                <div className="flex gap-2">
                  <input
                    value={editingProject.codePath || ''}
                    onChange={(e) => setEditingProject({ ...editingProject, codePath: e.target.value })}
                    placeholder="/Users/.../my-research-repo"
                    className="flex-1 rounded-lg border border-slate-700/40 bg-slate-900/50 px-3 py-2 outline-none focus:border-sky-400"
                  />
                  <button
                    type="button"
                    onClick={pickCodeDir}
                    className="rounded-lg border border-slate-700/40 px-3 py-2 hover:border-sky-400/50"
                  >
                    选择
                  </button>
                </div>
              </div>
              <div>
                <label className="mb-1 block opacity-70">本地论文 / 文档路径</label>
                <div className="flex gap-2">
                  <input
                    value={editingProject.paperPath || ''}
                    onChange={(e) => setEditingProject({ ...editingProject, paperPath: e.target.value })}
                    placeholder="/Users/.../paper.pdf"
                    className="flex-1 rounded-lg border border-slate-700/40 bg-slate-900/50 px-3 py-2 outline-none focus:border-sky-400"
                  />
                  <button
                    type="button"
                    onClick={pickPaperPath}
                    className="rounded-lg border border-slate-700/40 px-3 py-2 hover:border-sky-400/50"
                  >
                    选择
                  </button>
                </div>
              </div>
              <div>
                <label className="mb-1 block opacity-70">外部链接（Overleaf / arXiv / GitHub）</label>
                <input
                  value={editingProject.externalUrl || ''}
                  onChange={(e) => setEditingProject({ ...editingProject, externalUrl: e.target.value })}
                  placeholder="https://..."
                  className="w-full rounded-lg border border-slate-700/40 bg-slate-900/50 px-3 py-2 outline-none focus:border-sky-400"
                />
              </div>
              <div>
                <label className="mb-1 block opacity-70">课题简介</label>
                <textarea
                  rows={3}
                  value={editingProject.description}
                  onChange={(e) => setEditingProject({ ...editingProject, description: e.target.value })}
                  className="w-full rounded-lg border border-slate-700/40 bg-slate-900/50 px-3 py-2 outline-none focus:border-sky-400"
                />
              </div>
            </div>
            <div className="mt-5 flex items-center justify-between">
              {projects.some((p) => p.id === editingProject.id) ? (
                <button
                  onClick={() => {
                    onDeleteProject(editingProject.id);
                    setEditingProject(null);
                    if (selectedProjectId === editingProject.id) setSelectedProjectId('all');
                  }}
                  className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs text-rose-400 hover:bg-rose-500/15"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>删除课题</span>
                </button>
              ) : (
                <div />
              )}
              <div className="flex gap-2">
                <button
                  onClick={() => setEditingProject(null)}
                  className="rounded-lg border border-slate-700/40 px-4 py-1.5 text-xs"
                >
                  取消
                </button>
                <button
                  onClick={() => {
                    if (!editingProject.title.trim()) {
                      onNotify('请填写课题名称', true);
                      return;
                    }
                    onSaveProject({ ...editingProject, updatedAt: new Date().toISOString() });
                    setEditingProject(null);
                  }}
                  className="rounded-lg bg-sky-500 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-400"
                >
                  保存课题
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Task Modal */}
      {editingTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="glass-panel max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">
                {tasks.some((t) => t.id === editingTask.id) ? '编辑科研任务' : '新建科研任务'}
              </h3>
              <button onClick={() => setEditingTask(null)} className="rounded p-1 hover:bg-slate-700/40">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block opacity-70">任务标题 *</label>
                <input
                  value={editingTask.title}
                  onChange={(e) => setEditingTask({ ...editingTask, title: e.target.value })}
                  placeholder="例如：跑完 64K 序列消融实验并记录日志"
                  className="w-full rounded-lg border border-slate-700/40 bg-slate-900/50 px-3 py-2 outline-none focus:border-sky-400"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block opacity-70">所属课题</label>
                  <select
                    value={editingTask.projectId}
                    onChange={(e) => setEditingTask({ ...editingTask, projectId: e.target.value })}
                    className="w-full rounded-lg border border-slate-700/40 bg-slate-900/70 px-2.5 py-2 outline-none"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} · {p.title.slice(0, 12)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block opacity-70">当前阶段</label>
                  <select
                    value={editingTask.stage}
                    onChange={(e) =>
                      setEditingTask({ ...editingTask, stage: e.target.value as ResearchStage })
                    }
                    className="w-full rounded-lg border border-slate-700/40 bg-slate-900/70 px-2.5 py-2 outline-none"
                  >
                    {RESEARCH_STAGES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block opacity-70">优先级</label>
                  <select
                    value={editingTask.priority}
                    onChange={(e) =>
                      setEditingTask({ ...editingTask, priority: e.target.value as TaskPriority })
                    }
                    className="w-full rounded-lg border border-slate-700/40 bg-slate-900/70 px-2.5 py-2 outline-none"
                  >
                    {Object.entries(PRIORITY_META).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block opacity-70">截止日期 (DDL)</label>
                  <input
                    type="date"
                    value={editingTask.deadline || ''}
                    onChange={(e) => setEditingTask({ ...editingTask, deadline: e.target.value })}
                    className="w-full rounded-lg border border-slate-700/40 bg-slate-900/50 px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 flex justify-between opacity-70">
                    <span>当前进度</span>
                    <span className="font-mono text-sky-400">{editingTask.progress}%</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={editingTask.progress}
                    onChange={(e) =>
                      setEditingTask({ ...editingTask, progress: Number(e.target.value) })
                    }
                    className="mt-2 w-full accent-sky-400"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block opacity-70">任务说明</label>
                <textarea
                  rows={2}
                  value={editingTask.description}
                  onChange={(e) => setEditingTask({ ...editingTask, description: e.target.value })}
                  className="w-full rounded-lg border border-slate-700/40 bg-slate-900/50 px-3 py-2 outline-none"
                />
              </div>

              {/* Milestones editor */}
              <div className="glass-sub rounded-xl p-3">
                <div className="mb-2 text-[11px] font-semibold">子里程碑检查清单（自动计算进度）</div>
                <div className="space-y-1.5">
                  {editingTask.milestones.map((ms) => (
                    <div key={ms.id} className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const next = editingTask.milestones.map((m) =>
                            m.id === ms.id
                              ? {
                                  ...m,
                                  completed: !m.completed,
                                  completedAt: !m.completed ? new Date().toISOString() : undefined,
                                }
                              : m
                          );
                          const done = next.filter((m) => m.completed).length;
                          setEditingTask({
                            ...editingTask,
                            milestones: next,
                            progress: Math.round((done / next.length) * 100),
                          });
                        }}
                        className="flex flex-1 items-center gap-2 text-left"
                      >
                        {ms.completed ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Circle className="h-3.5 w-3.5 opacity-50" />
                        )}
                        <span className={ms.completed ? 'line-through opacity-55' : ''}>
                          {ms.title}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = editingTask.milestones.filter((m) => m.id !== ms.id);
                          const done = next.filter((m) => m.completed).length;
                          setEditingTask({
                            ...editingTask,
                            milestones: next,
                            progress: next.length ? Math.round((done / next.length) * 100) : editingTask.progress,
                          });
                        }}
                        className="text-rose-400 opacity-70 hover:opacity-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="mt-2.5 flex gap-2">
                  <input
                    value={newMilestoneText}
                    onChange={(e) => setNewMilestoneText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addMilestoneToDraft();
                      }
                    }}
                    placeholder="添加子里程碑后回车..."
                    className="flex-1 rounded-lg border border-slate-700/40 bg-slate-900/50 px-2.5 py-1.5 outline-none"
                  />
                  <button
                    type="button"
                    onClick={addMilestoneToDraft}
                    className="rounded-lg bg-slate-700/60 px-3 py-1.5 hover:bg-sky-500/30"
                  >
                    添加
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between">
              {tasks.some((t) => t.id === editingTask.id) ? (
                <button
                  onClick={() => {
                    onDeleteTask(editingTask.id);
                    setEditingTask(null);
                  }}
                  className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs text-rose-400 hover:bg-rose-500/15"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>删除任务</span>
                </button>
              ) : (
                <div />
              )}
              <div className="flex gap-2">
                <button
                  onClick={() => setEditingTask(null)}
                  className="rounded-lg border border-slate-700/40 px-4 py-1.5 text-xs"
                >
                  取消
                </button>
                <button
                  onClick={() => {
                    if (!editingTask.title.trim()) {
                      onNotify('请填写任务标题', true);
                      return;
                    }
                    onSaveTask({
                      ...editingTask,
                      completedAt:
                        editingTask.stage === 'published'
                          ? editingTask.completedAt || new Date().toISOString()
                          : undefined,
                      updatedAt: new Date().toISOString(),
                    });
                    setEditingTask(null);
                  }}
                  className="rounded-lg bg-sky-500 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-400"
                >
                  保存任务
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
