# 科研任务工作台 (Mac Research Workbench)

面向 macOS（Apple Silicon `arm64`）的本地独立桌面应用，集**全周期科研任务管理**、**本地实验进程联动监控**、**科研投入可视化**与 **Mac 硬件 / 电池深度控制**于一体。所有数据离线保存在本机，无云端依赖。

## 核心功能模块

### 1. 总览工作台 (Overview)
- 4 项实时 KPI：活跃课题与待办任务、今日专注时长与连续打卡天数、本地实验监控数、Mac 电池功率与磁盘余量。
- 近期截稿与 DDL 倒计时看板。
- Apple Silicon CPU / 内存实时曲线与快捷操作（新建任务、绑定实验进程、一键导出 Markdown 科研周报）。

### 2. 课题全周期与里程碑看板 (Projects & Kanban)
- 课题管理：配置目标期刊/节点、截止日期、标识色、本地代码目录、论文路径与外部链接（arXiv / Overleaf / GitHub）。
- 一键在 **Finder** / **Terminal** 中打开课题代码目录，或直接打开本地论文 PDF。
- 六阶段科研生命周期看板（立项构思 → 文献调研 → 实验代码 → 论文撰写 → 投稿返修 → 已发表/归档），支持看板 / 列表双视图切换。
- 子里程碑检查清单自动计算任务进度百分比，支持阶段一键推进与关联开启专注计时。

### 3. 本地实验进程监控 & 科研专注日志 (Experiments & Focus)
- **绑定现有进程 (Attach PID)**：检索本机正在运行的 Python / PyTorch / MLX / 训练脚本，关联至科研任务并在运行期间自动绑定 `caffeinate -w <pid>` 防休眠；进程结束时自动释放防休眠并发送 macOS 系统通知。
- **启动并托管实验命令**：直接在工作台内运行实验脚本，实时捕获 `stdout` / `stderr` 输出流并记录退出状态。
- **科研专注计时器**：环形倒计时（25 / 50 / 90 分钟预设），实时同步至 **macOS 顶部菜单栏**，支持专注期间保持屏幕常亮。
- **Markdown 实验笔记本**：支持编辑 / 分栏 / 预览模式（表格、代码块、公式列表），一键导出为 `.md` 文件。

### 4. 科研投入与进度可视化 (Analytics)
- 近 24 周 **GitHub 风格科研活跃度热力图**（悬停查看每日专注、里程碑与实验次数）。
- 近 14 天专注时长与产出组合图、各课题科研投入占比环图、生命周期阶段分布柱状图。

### 5. Mac 状态掌控与电量控制中心 (System & Power)
- **硬件全景监控**：
  - Apple Silicon CPU 实时 User/Sys 曲线、Load Avg 与 **全核心负载分布柱图**。
  - 统一内存活动监视器级拆分（App / 联动 Wired / 压缩 Compressed / 缓存 Cached / Swap 换出与压力状态）。
  - APFS 双卷磁盘空间拆解 + **按需目录空间分析器**（避免未授权 TCC 弹窗，支持一键扫描 `~/.cache` 或任意选择目录并定位至 Finder）。
  - 主网络接口实时上下行速率曲线与累计流量。
- **电池深度健康与功耗透视 (`AppleSmartBattery` + `SPPowerDataType`)**：
  - 精确解析 64 位有符号充放电电流，展示实时瓦数（`W`）、电压（`V`）、电流（`mA`）。
  - 电池芯片温度（`°C`）、循环次数、**三电芯电压均衡**、系统校准健康度（`%`）与原始容量（`mAh / Design mAh`）。
- **四位一体电源与进程控制**：
  1. **科研防休眠 (`caffeinate`)**：支持 30m / 1h / 2h / 4h / 8h / 持续开启与屏幕常亮模式。
  2. **低电量模式 (`pmset`)**：一键开关系统低电量模式（弹出 macOS 原生管理员授权）。
  3. **智能电量阈值提醒**：自定义低电量告警与满电拔电保护提醒阈值。
  4. **硬件级充电上限控制 (SMC)**：集成开源 [`battery` CLI](https://github.com/actuallymentor/battery)，支持 60%–100% 充电上限控制，并提供应用内一键 Homebrew 安装向导。
- **高耗电 / 高占用进程排行**：支持实时过滤与优雅终止进程（`SIGTERM`，系统核心 PID ≤ 100 自动保护）。

### 6. macOS 菜单栏状态悬浮窗 (Tray)
- 顶部菜单栏实时显示电池电量/功率及专注倒计时，点击菜单快速切换防休眠预设或唤起主窗口。

---

## 技术栈

- **桌面端框架**：Electron 34（无任何 `node-gyp` 原生 C++ 依赖，兼容最新 Node.js / Python）
- **前端界面**：React 18 + TypeScript + Tailwind CSS + Recharts + Lucide Icons
- **构建与测试**：Vite 6 + esbuild + Vitest + electron-builder
- **本地存储**：原子化 JSON 持久化（含 `.bak` 自动备份与导入/导出备份）

---

## 本地开发与打包

```bash
# 1. 安装依赖
npm install

# 2. 生成图标资源（仓库已内置）
npm run generate:icons

# 3. 类型检查与单元测试
npm run typecheck
npm test

# 4. 启动开发模式
npm run dev

# 5. 构建并运行真机冒烟测试
npm run smoke

# 6. 打包 macOS arm64 (.app 与 .zip)
npm run package:mac
```

> **提示**：由于打包版本采用 Ad-hoc 本地签名，首次从 GitHub Release 下载解压打开时，若 macOS 提示“无法验证开发者”，请在 Finder 中**右键点击 `科研任务工作台.app` → 打开**，或在终端执行 `xattr -cr "科研任务工作台.app"` 即可正常运行。

---

## 开源协议

[MIT License](LICENSE) © k1ssloo
