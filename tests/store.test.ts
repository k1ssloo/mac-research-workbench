import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  WorkbenchStore,
  createSeedWorkbenchData,
  generateMarkdownWeeklyReport,
} from '../electron/services/store';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'workbench-store-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('WorkbenchStore', () => {
  it('seeds rich sample data on first load and persists atomically', () => {
    const dir = makeTempDir();
    const store = new WorkbenchStore(dir);
    const data = store.load();
    expect(data.projects.length).toBeGreaterThanOrEqual(3);
    expect(data.tasks.length).toBeGreaterThanOrEqual(6);
    expect(data.notes.length).toBeGreaterThanOrEqual(2);
    expect(data.activityLog.length).toBeGreaterThan(20);
    expect(fs.existsSync(path.join(dir, 'workbench-data.json'))).toBe(true);

    // Modify and verify persisted across fresh instance
    const updated = store.save({ ...data, theme: 'light' });
    expect(updated.theme).toBe('light');

    const reloaded = new WorkbenchStore(dir).load();
    expect(reloaded.theme).toBe('light');
  });

  it('records daily activity increments properly', () => {
    const dir = makeTempDir();
    const store = new WorkbenchStore(dir);
    store.reset('empty');
    store.recordDailyActivity({ date: '2026-12-30', focusMinutes: 25, tasksCompleted: 1 });
    store.recordDailyActivity({ date: '2026-12-30', focusMinutes: 50, milestonesCompleted: 2 });
    const loaded = store.load();
    expect(loaded.activityLog).toHaveLength(1);
    expect(loaded.activityLog[0]).toEqual({
      date: '2026-12-30',
      focusMinutes: 75,
      tasksCompleted: 1,
      milestonesCompleted: 2,
      experimentsRun: 0,
      notesWritten: 0,
    });
  });

  it('generates Markdown weekly report containing project & task details', () => {
    const data = createSeedWorkbenchData();
    const md = generateMarkdownWeeklyReport(data);
    expect(md).toContain('# 科研任务周报');
    expect(md).toContain('LLM-SPARSE');
    expect(md).toContain('SCI-MM');
    expect(md).toContain('THESIS');
  });
});
