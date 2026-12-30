import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ExperimentEventPayload,
  ExperimentNote,
  PowerAlertSettings,
  ResearchProject,
  ResearchTask,
  SystemTelemetrySnapshot,
  WorkbenchData,
} from './shared/types';
import { formatLocalDate, uid } from './lib/format';
import { TopBar } from './components/TopBar';
import { Sidebar, type NavTab } from './components/Sidebar';
import { OverviewView } from './components/OverviewView';
import { ProjectsKanbanView } from './components/ProjectsKanbanView';
import { ExperimentsFocusView } from './components/ExperimentsFocusView';
import { AnalyticsView } from './components/AnalyticsView';
import { MacSystemPowerView } from './components/MacSystemPowerView';

export const App: React.FC = () => {
  const [data, setData] = useState<WorkbenchData | null>(null);
  const [telemetry, setTelemetry] = useState<SystemTelemetrySnapshot | null>(null);
  const [experiments, setExperiments] = useState<ExperimentEventPayload>({
    watchedProcesses: [],
    managedRuns: [],
  });
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [toast, setToast] = useState<{ msg: string; isError?: boolean } | null>(null);
  const [quickCreateTask, setQuickCreateTask] = useState(false);

  // Focus timer lifted to App so countdown continues across tab switches & syncs to macOS Menu Bar
  const [focusState, setFocusState] = useState({
    active: false,
    durationMinutes: 25,
    remainingSeconds: 25 * 60,
    taskId: '',
    keepAwake: true,
  });
  const focusStartedAtRef = useRef<string | null>(null);

  const notify = useCallback((msg: string, isError = false) => {
    setToast({ msg, isError });
    setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 3600);
  }, []);

  const persist = useCallback(async (next: WorkbenchData) => {
    setData(next);
    const saved = await window.workbench.saveData(next);
    setData(saved);
  }, []);

  // Initial load & subscriptions
  useEffect(() => {
    let mounted = true;

    async function init() {
      const [loadedData, initTelemetry, initExp] = await Promise.all([
        window.workbench.getData(),
        window.workbench.getTelemetry(),
        window.workbench.getExperimentState(),
      ]);
      if (!mounted) return;
      setData(loadedData);
      setTelemetry(initTelemetry);
      setExperiments(initExp);
      document.documentElement.classList.toggle('dark', loadedData.theme === 'dark');
      window.workbench.signalRendererReady();
    }

    void init();

    const unsubTelemetry = window.workbench.onTelemetry((snap) => {
      setTelemetry(snap);
    });
    const unsubExp = window.workbench.onExperimentEvent((payload) => {
      setExperiments(payload);
    });

    return () => {
      mounted = false;
      unsubTelemetry();
      unsubExp();
    };
  }, []);

  // Apply theme class
  useEffect(() => {
    if (!data) return;
    document.documentElement.classList.toggle('dark', data.theme === 'dark');
  }, [data?.theme]);

  // Focus countdown tick & tray sync
  useEffect(() => {
    const linkedTask = data?.tasks.find((t) => t.id === focusState.taskId);
    window.workbench.syncFocusTimer({
      active: focusState.active,
      remainingSeconds: focusState.remainingSeconds,
      taskTitle: linkedTask?.title,
    });

    if (!focusState.active) return;

    const timer = setInterval(() => {
      setFocusState((prev) => {
        if (!prev.active) return prev;
        if (prev.remainingSeconds <= 1) {
          // Completed!
          const taskTitle = data?.tasks.find((t) => t.id === prev.taskId)?.title;
          window.workbench.notifyFocusComplete({
            taskTitle,
            minutes: prev.durationMinutes,
          });
          if (prev.keepAwake) {
            void window.workbench.setCaffeinate({ enabled: false });
          }
          if (data) {
            const todayKey = formatLocalDate();
            const existingIdx = data.activityLog.findIndex((a) => a.date === todayKey);
            const nextLog = [...data.activityLog];
            if (existingIdx === -1) {
              nextLog.push({
                date: todayKey,
                focusMinutes: prev.durationMinutes,
                tasksCompleted: 0,
                milestonesCompleted: 0,
                experimentsRun: 0,
                notesWritten: 0,
              });
            } else {
              nextLog[existingIdx] = {
                ...nextLog[existingIdx],
                focusMinutes: nextLog[existingIdx].focusMinutes + prev.durationMinutes,
              };
            }
            const nextSessions = [
              {
                id: uid('focus'),
                projectId: data.tasks.find((t) => t.id === prev.taskId)?.projectId,
                taskId: prev.taskId || undefined,
                durationMinutes: prev.durationMinutes,
                completedMinutes: prev.durationMinutes,
                startedAt: focusStartedAtRef.current || new Date().toISOString(),
                endedAt: new Date().toISOString(),
                completed: true,
              },
              ...data.focusSessions,
            ];
            void persist({ ...data, focusSessions: nextSessions, activityLog: nextLog });
          }
          notify(`专注完成！已记录 ${prev.durationMinutes} 分钟科研投入 🎉`);
          return {
            ...prev,
            active: false,
            remainingSeconds: prev.durationMinutes * 60,
          };
        }
        return { ...prev, remainingSeconds: prev.remainingSeconds - 1 };
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [focusState.active, focusState.remainingSeconds, focusState.taskId, data, notify, persist]);

  function addActivityDelta(
    current: WorkbenchData,
    delta: { tasksCompleted?: number; milestonesCompleted?: number; notesWritten?: number }
  ): WorkbenchData {
    const todayKey = formatLocalDate();
    const log = [...current.activityLog];
    const idx = log.findIndex((a) => a.date === todayKey);
    if (idx === -1) {
      log.push({
        date: todayKey,
        focusMinutes: 0,
        tasksCompleted: delta.tasksCompleted || 0,
        milestonesCompleted: delta.milestonesCompleted || 0,
        experimentsRun: 0,
        notesWritten: delta.notesWritten || 0,
      });
    } else {
      log[idx] = {
        ...log[idx],
        tasksCompleted: log[idx].tasksCompleted + (delta.tasksCompleted || 0),
        milestonesCompleted: log[idx].milestonesCompleted + (delta.milestonesCompleted || 0),
        notesWritten: log[idx].notesWritten + (delta.notesWritten || 0),
      };
    }
    return { ...current, activityLog: log };
  }

  function handleSaveProject(project: ResearchProject) {
    if (!data) return;
    const exists = data.projects.some((p) => p.id === project.id);
    const projects = exists
      ? data.projects.map((p) => (p.id === project.id ? project : p))
      : [project, ...data.projects];
    void persist({ ...data, projects });
    notify(exists ? '课题已更新' : '已新建课题');
  }

  function handleDeleteProject(id: string) {
    if (!data) return;
    void persist({
      ...data,
      projects: data.projects.filter((p) => p.id !== id),
      tasks: data.tasks.filter((t) => t.projectId !== id),
    });
    notify('已删除课题及其下属任务');
  }

  function handleSaveTask(task: ResearchTask) {
    if (!data) return;
    const prev = data.tasks.find((t) => t.id === task.id);
    const tasks = prev
      ? data.tasks.map((t) => (t.id === task.id ? task : t))
      : [task, ...data.tasks];
    let nextData: WorkbenchData = { ...data, tasks };
    if (task.stage === 'published' && prev?.stage !== 'published') {
      nextData = addActivityDelta(nextData, { tasksCompleted: 1 });
    }
    void persist(nextData);
    notify(prev ? '任务已更新' : '已新建科研任务');
  }

  function handleDeleteTask(id: string) {
    if (!data) return;
    void persist({ ...data, tasks: data.tasks.filter((t) => t.id !== id) });
    notify('已删除任务');
  }

  function handleMilestoneToggle(taskId: string, milestoneId: string) {
    if (!data) return;
    let newlyDone = 0;
    const tasks = data.tasks.map((t) => {
      if (t.id !== taskId) return t;
      const milestones = t.milestones.map((m) => {
        if (m.id !== milestoneId) return m;
        const completed = !m.completed;
        if (completed) newlyDone = 1;
        return {
          ...m,
          completed,
          completedAt: completed ? new Date().toISOString() : undefined,
        };
      });
      const done = milestones.filter((m) => m.completed).length;
      return {
        ...t,
        milestones,
        progress: milestones.length ? Math.round((done / milestones.length) * 100) : t.progress,
        updatedAt: new Date().toISOString(),
      };
    });
    let nextData: WorkbenchData = { ...data, tasks };
    if (newlyDone > 0) nextData = addActivityDelta(nextData, { milestonesCompleted: 1 });
    void persist(nextData);
  }

  function handleSaveNote(note: ExperimentNote) {
    if (!data) return;
    const exists = data.notes.some((n) => n.id === note.id);
    const notes = exists
      ? data.notes.map((n) => (n.id === note.id ? note : n))
      : [note, ...data.notes];
    let nextData: WorkbenchData = { ...data, notes };
    if (!exists) nextData = addActivityDelta(nextData, { notesWritten: 1 });
    void persist(nextData);
  }

  function handleDeleteNote(id: string) {
    if (!data) return;
    void persist({ ...data, notes: data.notes.filter((n) => n.id !== id) });
    notify('已删除实验笔记');
  }

  function handleUpdatePowerAlerts(powerAlerts: PowerAlertSettings) {
    if (!data) return;
    void persist({ ...data, powerAlerts });
  }

  async function handleToggleCaffeinate() {
    const active = telemetry?.powerControl.caffeinateActive ?? false;
    const res = await window.workbench.setCaffeinate({
      enabled: !active,
      mode: 'system',
      durationMinutes: null,
    });
    notify(res.message, !res.ok);
  }

  const activeExperimentsCount =
    experiments.watchedProcesses.filter((w) => w.status === 'running').length +
    experiments.managedRuns.filter((r) => r.status === 'running').length;

  const lowBattery =
    Boolean(telemetry?.battery.hasBattery) &&
    !telemetry!.battery.isCharging &&
    telemetry!.battery.percentage <= (data?.powerAlerts.lowBatteryThreshold ?? 20);

  return (
    <div className="flex h-full flex-col">
      <TopBar
        telemetry={telemetry}
        theme={data?.theme ?? 'dark'}
        activeExperiments={activeExperimentsCount}
        focusRemainingSeconds={focusState.remainingSeconds}
        focusActive={focusState.active}
        onToggleTheme={() => {
          if (!data) return;
          void persist({ ...data, theme: data.theme === 'dark' ? 'light' : 'dark' });
        }}
        onToggleCaffeinate={handleToggleCaffeinate}
        onNavigate={(tab) => setActiveTab(tab as NavTab)}
        onExportJson={async () => {
          const res = await window.workbench.exportDataJson();
          if (!res.cancelled) notify(res.message, !res.ok);
        }}
        onImportJson={async () => {
          const res = await window.workbench.importDataJson();
          if (res.ok && res.data) {
            setData(res.data);
            notify(res.message);
          } else if (res.message !== '已取消导入') {
            notify(res.message, true);
          }
        }}
        onExportWeeklyReport={async () => {
          const res = await window.workbench.exportWeeklyReport();
          if (!res.cancelled) notify(res.message, !res.ok);
        }}
        onResetSample={async () => {
          const next = await window.workbench.resetData('sample');
          setData(next);
          notify('已重置为示例科研数据');
        }}
        onResetEmpty={async () => {
          const next = await window.workbench.resetData('empty');
          setData(next);
          notify('已清空为全新空白工作台');
        }}
      />

      <div className="flex flex-1 overflow-hidden">
        <Sidebar
          activeTab={activeTab}
          onSelect={setActiveTab}
          activeExperiments={activeExperimentsCount}
          lowBattery={lowBattery}
          openTaskCount={data ? data.tasks.filter((t) => t.stage !== 'published').length : 0}
        />

        <main className="flex-1 overflow-y-auto p-5">
          {!data ? (
            <div className="flex h-64 items-center justify-center text-sm opacity-60">
              正在加载科研工作台...
            </div>
          ) : activeTab === 'overview' ? (
            <OverviewView
              data={data}
              telemetry={telemetry}
              experiments={experiments}
              onNavigate={setActiveTab}
              onQuickCreateTask={() => {
                setQuickCreateTask(true);
                setActiveTab('projects');
              }}
              onExportWeeklyReport={async () => {
                const res = await window.workbench.exportWeeklyReport();
                if (!res.cancelled) notify(res.message, !res.ok);
              }}
            />
          ) : activeTab === 'projects' ? (
            <ProjectsKanbanView
              projects={data.projects}
              tasks={data.tasks}
              onSaveProject={handleSaveProject}
              onDeleteProject={handleDeleteProject}
              onSaveTask={handleSaveTask}
              onDeleteTask={handleDeleteTask}
              onMilestoneToggle={handleMilestoneToggle}
              onStartFocusForTask={(task) => {
                setFocusState((prev) => ({
                  ...prev,
                  taskId: task.id,
                }));
                setActiveTab('experiments');
                notify(`已关联专注任务：${task.title}`);
              }}
              onNotify={notify}
              initialOpenCreateTask={quickCreateTask}
              onConsumedCreateTask={() => setQuickCreateTask(false)}
            />
          ) : activeTab === 'experiments' ? (
            <ExperimentsFocusView
              projects={data.projects}
              tasks={data.tasks}
              notes={data.notes}
              experiments={experiments}
              focusState={focusState}
              onUpdateFocus={(patch) => setFocusState((prev) => ({ ...prev, ...patch }))}
              onStartFocus={() => {
                focusStartedAtRef.current = new Date().toISOString();
                if (focusState.keepAwake) {
                  void window.workbench.setCaffeinate({
                    enabled: true,
                    mode: 'display',
                    durationMinutes: Math.ceil(focusState.remainingSeconds / 60),
                  });
                }
                setFocusState((prev) => ({ ...prev, active: true }));
              }}
              onPauseFocus={() => setFocusState((prev) => ({ ...prev, active: false }))}
              onResetFocus={() => {
                setFocusState((prev) => ({
                  ...prev,
                  active: false,
                  remainingSeconds: prev.durationMinutes * 60,
                }));
              }}
              onSaveNote={handleSaveNote}
              onDeleteNote={handleDeleteNote}
              onRefreshExperiments={setExperiments}
              onNotify={notify}
            />
          ) : activeTab === 'analytics' ? (
            <AnalyticsView data={data} />
          ) : (
            <MacSystemPowerView
              telemetry={telemetry}
              powerAlerts={data.powerAlerts}
              onUpdatePowerAlerts={handleUpdatePowerAlerts}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-2xl backdrop-blur-md transition ${
            toast.isError
              ? 'border-rose-400/50 bg-rose-950/90 text-rose-200'
              : 'border-sky-400/40 bg-slate-900/90 text-sky-100'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
};
