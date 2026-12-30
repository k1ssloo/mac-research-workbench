import fs from 'node:fs';
import path from 'node:path';
import type {
  ActivityLogEntry,
  SystemTelemetrySnapshot,
  WorkbenchData,
} from '../../src/shared/types';
import { RESEARCH_STAGES } from '../../src/shared/types';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatLocalDate(date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return formatLocalDate(d);
}

export function createEmptyWorkbenchData(): WorkbenchData {
  return {
    version: 1,
    theme: 'dark',
    projects: [],
    tasks: [],
    focusSessions: [],
    notes: [],
    activityLog: [],
    experimentHistory: [],
    powerAlerts: {
      lowBatteryThreshold: 20,
      highChargeThreshold: 85,
      alertsEnabled: true,
    },
  };
}

export function createSeedWorkbenchData(): WorkbenchData {
  const now = new Date();
  const nowIso = now.toISOString();

  const activityLog: ActivityLogEntry[] = [];
  // Generate 90 days of realistic sample academic activity so heatmap & charts are immediately rich
  for (let i = 89; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const dayOfWeek = d.getDay();
    const seed = (i * 17 + d.getDate() * 31) % 100;
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const active = isWeekend ? seed > 52 : seed > 18;
    if (!active && i > 0) continue;

    const focusMinutes = i === 0 ? 75 : (seed % 5) * 40 + (isWeekend ? 25 : 50);
    const milestonesCompleted = seed % 3 === 0 ? 1 + (seed % 2) : 0;
    const tasksCompleted = seed % 5 === 0 ? 1 : 0;
    const experimentsRun = seed % 2 === 0 ? 1 + (seed % 3) : 0;
    const notesWritten = seed % 4 === 0 ? 1 : 0;

    activityLog.push({
      date: formatLocalDate(d),
      focusMinutes,
      tasksCompleted,
      milestonesCompleted,
      experimentsRun,
      notesWritten,
    });
  }

  return {
    version: 1,
    theme: 'dark',
    projects: [
      {
        id: 'proj-llm-infer',
        title: '长上下文大模型稀疏注意力推理优化',
        code: 'LLM-SPARSE',
        venue: 'NeurIPS 2027',
        color: '#38bdf8',
        status: 'active',
        deadline: addDaysIso(24),
        codePath: '',
        paperPath: '',
        externalUrl: 'https://arxiv.org/',
        description: '研究基于分块动态路由的 KV-Cache 压缩策略，在 128K 上下文下降低显存占用与解码延迟，同时保持长程检索精度。',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'proj-mm-bench',
        title: '多模态科学图表理解与推理评测基准',
        code: 'SCI-MM',
        venue: 'ICML 2027',
        color: '#a78bfa',
        status: 'active',
        deadline: addDaysIso(42),
        codePath: '',
        paperPath: '',
        externalUrl: 'https://openreview.net/',
        description: '构建涵盖物理/生物/材料 1,800 道高难度图表推理题目，设计细粒度错误归因框架与自动评测脚本。',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'proj-thesis',
        title: '学位论文开题报告与系统文献综述',
        code: 'THESIS',
        venue: '院系开题答辩',
        color: '#10b981',
        status: 'active',
        deadline: addDaysIso(12),
        codePath: '',
        paperPath: '',
        description: '整理近三年高效大模型推理与评测工作脉络，完成开题 PPT 框架与核心实验路线图。',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    tasks: [
      {
        id: 'task-1',
        projectId: 'proj-llm-infer',
        title: '实现动态块稀疏路由 Triton/MLX 原型',
        description: '完成 Top-k 块重要性评分模块，并与 Dense FlashAttention 基线对齐数值误差。',
        stage: 'experiment',
        priority: 'critical',
        progress: 67,
        deadline: addDaysIso(7),
        tags: ['实验', 'Apple Silicon', 'Kernel'],
        estimatedHours: 16,
        milestones: [
          { id: 'm-1-1', title: '编写块评分打分器单元测试', completed: true, completedAt: nowIso },
          { id: 'm-1-2', title: '完成 32K/64K 吞吐量对比脚本', completed: true, completedAt: nowIso },
          { id: 'm-1-3', title: '对齐 LongBench 准确率并保存日志', completed: false },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'task-2',
        projectId: 'proj-llm-infer',
        title: '绘制延迟-精度 Pareto 曲线与显存分析图',
        description: '汇总不同稀疏率 (10%/20%/40%) 下首字延迟 TTFT 与峰值内存曲线。',
        stage: 'writing',
        priority: 'high',
        progress: 50,
        deadline: addDaysIso(16),
        tags: ['可视化', '论文图表'],
        estimatedHours: 6,
        milestones: [
          { id: 'm-2-1', title: '导出 JSON 实验汇总表', completed: true, completedAt: nowIso },
          { id: 'm-2-2', title: '生成矢量 PDF 图表并插入 LaTeX', completed: false },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'task-3',
        projectId: 'proj-mm-bench',
        title: '精读近期 15 篇图表推理代表性论文',
        description: '整理 CharXiv、MathVista、ScienceQA 的数据构造流程和评测协议差异。',
        stage: 'literature',
        priority: 'medium',
        progress: 60,
        deadline: addDaysIso(14),
        tags: ['文献综述', 'Benchmark'],
        estimatedHours: 10,
        milestones: [
          { id: 'm-3-1', title: '完成核心 8 篇笔记摘要', completed: true, completedAt: nowIso },
          { id: 'm-3-2', title: '补充多图跨页对比维度', completed: true, completedAt: nowIso },
          { id: 'm-3-3', title: '整理 Related Work 对比表', completed: false },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'task-4',
        projectId: 'proj-mm-bench',
        title: '设计自动标注校验 Pipeline',
        description: '通过双模型交叉校验 + 人工抽样过滤低质量题干。',
        stage: 'ideation',
        priority: 'high',
        progress: 25,
        deadline: addDaysIso(21),
        tags: ['数据集', '脚本'],
        estimatedHours: 8,
        milestones: [
          { id: 'm-4-1', title: '确定 JSON Schema 与错误分类标签', completed: true, completedAt: nowIso },
          { id: 'm-4-2', title: '编写一致性评分脚本', completed: false },
          { id: 'm-4-3', title: '抽样 200 条验证召回率', completed: false },
          { id: 'm-4-4', title: '归档标注规范文档', completed: false },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'task-5',
        projectId: 'proj-thesis',
        title: '定稿开题报告第 2 章研究现状',
        description: '融合大模型推理与多模态基准两个方向的技术演进主线。',
        stage: 'writing',
        priority: 'critical',
        progress: 80,
        deadline: addDaysIso(5),
        tags: ['开题报告', '写作'],
        estimatedHours: 12,
        milestones: [
          { id: 'm-5-1', title: '梳理三级标题大纲', completed: true, completedAt: nowIso },
          { id: 'm-5-2', title: '插入时间轴演进图', completed: true, completedAt: nowIso },
          { id: 'm-5-3', title: '导师审阅意见修改', completed: true, completedAt: nowIso },
          { id: 'm-5-4', title: '核对 BibTeX 引用格式', completed: true, completedAt: nowIso },
          { id: 'm-5-5', title: '导出终版 PDF 提交系统', completed: false },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'task-6',
        projectId: 'proj-thesis',
        title: '提交开题评审表与答辩预约',
        description: '确认会议室时间及评审专家名单，提前 48 小时上传材料。',
        stage: 'submission',
        priority: 'high',
        progress: 100,
        deadline: addDaysIso(10),
        tags: ['行政流程', '答辩'],
        milestones: [
          { id: 'm-6-1', title: '填写系统表单', completed: true, completedAt: nowIso },
          { id: 'm-6-2', title: '导师电子签字确认', completed: true, completedAt: nowIso },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
        completedAt: nowIso,
      },
      {
        id: 'task-7',
        projectId: 'proj-llm-infer',
        title: '复现 H2O / StreamingLLM 基线结果',
        description: '已完成本地基线复现与结果归档。',
        stage: 'published',
        priority: 'medium',
        progress: 100,
        tags: ['基线', '复现'],
        milestones: [
          { id: 'm-7-1', title: '跑通 WikiText-2 困惑度评测', completed: true, completedAt: nowIso },
          { id: 'm-7-2', title: '记录显存峰值日志', completed: true, completedAt: nowIso },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
        completedAt: nowIso,
      },
    ],
    focusSessions: [
      {
        id: 'focus-1',
        projectId: 'proj-llm-infer',
        taskId: 'task-1',
        durationMinutes: 50,
        completedMinutes: 50,
        startedAt: new Date(now.getTime() - 3 * 3600_000).toISOString(),
        endedAt: new Date(now.getTime() - 2 * 3600_000 - 10 * 60_000).toISOString(),
        completed: true,
        note: '完成分块路由梯度检查，速度提升 1.4x',
      },
      {
        id: 'focus-2',
        projectId: 'proj-thesis',
        taskId: 'task-5',
        durationMinutes: 25,
        completedMinutes: 25,
        startedAt: new Date(now.getTime() - 90 * 60_000).toISOString(),
        endedAt: new Date(now.getTime() - 65 * 60_000).toISOString(),
        completed: true,
        note: '校对第 2.3 节引用编号',
      },
      {
        id: 'focus-3',
        projectId: 'proj-mm-bench',
        taskId: 'task-3',
        durationMinutes: 50,
        completedMinutes: 50,
        startedAt: new Date(now.getTime() - 26 * 3600_000).toISOString(),
        endedAt: new Date(now.getTime() - 25 * 3600_000 - 10 * 60_000).toISOString(),
        completed: true,
        note: '整理 ScienceQA 与 CharXiv 对比表',
      },
    ],
    notes: [
      {
        id: 'note-1',
        projectId: 'proj-llm-infer',
        taskId: 'task-1',
        title: '实验记录 #14：块大小 B=64 与 B=128 消融对比',
        tags: ['消融实验', 'KV-Cache', 'M5'],
        createdAt: nowIso,
        updatedAt: nowIso,
        contentMarkdown: `# 块大小消融实验记录 (#14)

## 实验环境
- 设备：Apple M5 (16 GB Unified Memory)
- 序列长度：32K / 64K tokens
- 稀疏保留比例：20%

## 核心结果

| 配置 | Block Size | TTFT (ms) | Decode (tok/s) | 峰值内存 (GB) | LongBench |
| --- | --- | --- | --- | --- | --- |
| Dense 基线 | - | 1420 | 18.4 | 11.8 | 74.2 |
| Dynamic-Sparse | 64 | 690 | 31.6 | 7.9 | 73.8 |
| Dynamic-Sparse | 128 | 740 | 28.9 | 8.2 | 74.0 |

## 下一步行动
- 在 \`eval_needle.py\` 中补充 128K 大海捞针热力图测试
- 测试 **B=64 + 局部滑窗 512 tokens** 组合策略
- 开启工作台「防休眠」功能跑完夜间全量 benchmark`,
      },
      {
        id: 'note-2',
        projectId: 'proj-thesis',
        taskId: 'task-5',
        title: '开题答辩汇报结构与 Q&A 预演提纲',
        tags: ['答辩', '提纲'],
        createdAt: nowIso,
        updatedAt: nowIso,
        contentMarkdown: `# 开题答辩 PPT 提纲

1. **研究背景与痛点**（2 页）
   - 长上下文推理的二次复杂度与显存瓶颈
   - 现有科学图表评测基准缺乏细粒度步骤归因
2. **研究内容与技术路线**（5 页）
   - 模块一：动态分块稀疏 KV-Cache 路由
   - 模块二：多模态图表多步推理 Benchmark
3. **前期实验进展**（3 页）
   - 已复现基线并获得初步 1.7x 解码加速
4. **进度计划与里程碑**（1 页）
   - 2027 Q1 完成主实验与论文初稿`,
      },
    ],
    activityLog,
    experimentHistory: [],
    powerAlerts: {
      lowBatteryThreshold: 20,
      highChargeThreshold: 85,
      alertsEnabled: true,
    },
  };
}

export class WorkbenchStore {
  private filePath: string;
  private backupPath: string;
  private cache: WorkbenchData | null = null;

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.filePath = path.join(dataDir, 'workbench-data.json');
    this.backupPath = path.join(dataDir, 'workbench-data.bak.json');
  }

  getFilePath(): string {
    return this.filePath;
  }

  load(): WorkbenchData {
    if (this.cache) return this.cache;

    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<WorkbenchData>;
        this.cache = this.normalize(parsed);
        return this.cache;
      } catch {
        // Attempt backup recovery if primary file got corrupted
        if (fs.existsSync(this.backupPath)) {
          try {
            const rawBak = fs.readFileSync(this.backupPath, 'utf-8');
            this.cache = this.normalize(JSON.parse(rawBak) as Partial<WorkbenchData>);
            return this.cache;
          } catch {
            // Fall through to seed data
          }
        }
      }
    }

    const seeded = createSeedWorkbenchData();
    this.save(seeded);
    return seeded;
  }

  private normalize(input: Partial<WorkbenchData>): WorkbenchData {
    const empty = createEmptyWorkbenchData();
    return {
      version: 1,
      theme: input.theme === 'light' ? 'light' : 'dark',
      projects: Array.isArray(input.projects) ? input.projects : empty.projects,
      tasks: Array.isArray(input.tasks) ? input.tasks : empty.tasks,
      focusSessions: Array.isArray(input.focusSessions) ? input.focusSessions : empty.focusSessions,
      notes: Array.isArray(input.notes) ? input.notes : empty.notes,
      activityLog: Array.isArray(input.activityLog) ? input.activityLog : empty.activityLog,
      experimentHistory: Array.isArray(input.experimentHistory)
        ? input.experimentHistory
        : empty.experimentHistory,
      powerAlerts: {
        lowBatteryThreshold: Number(input.powerAlerts?.lowBatteryThreshold ?? 20),
        highChargeThreshold: Number(input.powerAlerts?.highChargeThreshold ?? 85),
        alertsEnabled:
          typeof input.powerAlerts?.alertsEnabled === 'boolean'
            ? input.powerAlerts.alertsEnabled
            : true,
      },
    };
  }

  save(data: WorkbenchData): WorkbenchData {
    const normalized = this.normalize(data);
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.tmp`;
    const serialized = JSON.stringify(normalized, null, 2);

    if (fs.existsSync(this.filePath)) {
      try {
        fs.copyFileSync(this.filePath, this.backupPath);
      } catch {
        // Non-fatal
      }
    }

    fs.writeFileSync(tmpPath, serialized, 'utf-8');
    fs.renameSync(tmpPath, this.filePath);
    this.cache = normalized;
    return normalized;
  }

  reset(mode: 'empty' | 'sample'): WorkbenchData {
    const next = mode === 'empty' ? createEmptyWorkbenchData() : createSeedWorkbenchData();
    return this.save(next);
  }

  recordDailyActivity(delta: {
    date?: string;
    focusMinutes?: number;
    tasksCompleted?: number;
    milestonesCompleted?: number;
    experimentsRun?: number;
    notesWritten?: number;
  }): WorkbenchData {
    const data = this.load();
    const dateKey = delta.date || formatLocalDate();
    const log = [...data.activityLog];
    const idx = log.findIndex((item) => item.date === dateKey);

    if (idx === -1) {
      log.push({
        date: dateKey,
        focusMinutes: delta.focusMinutes || 0,
        tasksCompleted: delta.tasksCompleted || 0,
        milestonesCompleted: delta.milestonesCompleted || 0,
        experimentsRun: delta.experimentsRun || 0,
        notesWritten: delta.notesWritten || 0,
      });
    } else {
      const existing = log[idx];
      log[idx] = {
        ...existing,
        focusMinutes: existing.focusMinutes + (delta.focusMinutes || 0),
        tasksCompleted: existing.tasksCompleted + (delta.tasksCompleted || 0),
        milestonesCompleted: existing.milestonesCompleted + (delta.milestonesCompleted || 0),
        experimentsRun: existing.experimentsRun + (delta.experimentsRun || 0),
        notesWritten: existing.notesWritten + (delta.notesWritten || 0),
      };
    }

    log.sort((a, b) => a.date.localeCompare(b.date));
    return this.save({ ...data, activityLog: log });
  }
}

export function generateMarkdownWeeklyReport(
  data: WorkbenchData,
  telemetry?: SystemTelemetrySnapshot | null
): string {
  const now = new Date();
  const sevenDaysAgo = new Date(now);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
  const startKey = formatLocalDate(sevenDaysAgo);
  const endKey = formatLocalDate(now);

  const recentActivity = data.activityLog.filter((a) => a.date >= startKey && a.date <= endKey);
  const totalFocusMin = recentActivity.reduce((s, a) => s + a.focusMinutes, 0);
  const totalTasksDone = recentActivity.reduce((s, a) => s + a.tasksCompleted, 0);
  const totalMilestonesDone = recentActivity.reduce((s, a) => s + a.milestonesCompleted, 0);
  const totalExperiments = recentActivity.reduce((s, a) => s + a.experimentsRun, 0);

  const lines: string[] = [
    `# 科研任务周报 (${startKey} ~ ${endKey})`,
    '',
    `> 由 **科研任务工作台 (Mac Research Workbench)** 自动生成于 ${now.toLocaleString('zh-CN')}`,
    '',
    '## 一、本周科研投入概览',
    '',
    `- **专注科研时长**：${(totalFocusMin / 60).toFixed(1)} 小时（${totalFocusMin} 分钟）`,
    `- **完成里程碑**：${totalMilestonesDone} 项`,
    `- **完成任务数**：${totalTasksDone} 项`,
    `- **本地实验运行次数**：${totalExperiments} 次`,
    `- **当前活跃课题**：${data.projects.filter((p) => p.status === 'active').length} 个`,
    '',
    '## 二、各课题进度明细',
    '',
  ];

  for (const project of data.projects) {
    const pTasks = data.tasks.filter((t) => t.projectId === project.id);
    const avgProgress =
      pTasks.length > 0
        ? Math.round(pTasks.reduce((s, t) => s + t.progress, 0) / pTasks.length)
        : 0;
    lines.push(`### ${project.title} (\`${project.code}\`)`);
    lines.push(`- 目标期刊/节点：${project.venue || '未指定'} | 截止日期：${project.deadline || '未设置'} | 综合进度：**${avgProgress}%**`);
    lines.push('');
    if (pTasks.length === 0) {
      lines.push('- _暂无任务_');
    } else {
      lines.push('| 任务 | 阶段 | 优先级 | 进度 | DDL |');
      lines.push('| --- | --- | --- | --- | --- |');
      for (const task of pTasks) {
        const stageLabel = RESEARCH_STAGES.find((s) => s.id === task.stage)?.label || task.stage;
        lines.push(`| ${task.title} | ${stageLabel} | ${task.priority} | ${task.progress}% | ${task.deadline || '-'} |`);
      }
    }
    lines.push('');
  }

  lines.push('## 三、最新实验笔记摘要');
  lines.push('');
  if (data.notes.length === 0) {
    lines.push('_暂无实验笔记_');
  } else {
    for (const note of data.notes.slice(0, 5)) {
      lines.push(`- **${note.title}**（标签：${note.tags.join(', ') || '无'}）`);
    }
  }
  lines.push('');

  if (telemetry) {
    lines.push('## 四、本机 Mac 运行快照');
    lines.push('');
    lines.push(`- 芯片：${telemetry.cpu.brand} (${telemetry.cpu.coreCount} 核) | macOS ${telemetry.macosVersion}`);
    lines.push(`- CPU 占用：${telemetry.cpu.totalPct.toFixed(1)}% | 内存占用：${telemetry.memory.usedPct.toFixed(1)}%`);
    lines.push(`- 磁盘可用：${(telemetry.disk.availableBytes / 1e9).toFixed(1)} GB / ${(telemetry.disk.totalBytes / 1e9).toFixed(1)} GB`);
    if (telemetry.battery.hasBattery) {
      lines.push(
        `- 电池状态：${telemetry.battery.percentage}% (${telemetry.battery.wattage.toFixed(2)} W) | 健康度 ${telemetry.battery.nominalHealthPct}% | 循环 ${telemetry.battery.cycleCount} 次`
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}
