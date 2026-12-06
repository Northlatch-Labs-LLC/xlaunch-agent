/**
 * The pipeline end to end against the shipped golden-sample task: loading
 * from the real tasks root, the mock driver's determinism, the verifier's
 * two-way discrimination, the run/canary/alarm commands through `execute`,
 * and the loader's warn-and-skip contract for unusable sibling tasks.
 */

import { execFile as execFileCallback } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { execute, main, parseArgs, CliUsageError } from '../src/cli.ts'
import { MockDriver } from '../src/driver-mock.ts'
import { loadTasks, DEFAULT_TASKS_ROOT, TaskLoadError, loadTaskDir } from '../src/loader.ts'
import { canaryTask, runTask } from '../src/runner.ts'
import { validateMockScript } from '../src/schema.ts'
import { buildScorecard } from '../src/scorer.ts'
import type { CliIo } from '../src/cli.ts'
import type { Scorecard } from '../src/types.ts'

const cleanups: (() => Promise<void>)[] = []

const execFile = promisify(execFileCallback)

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

async function tempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  cleanups.push(() => rm(dir, { recursive: true, force: true }))
  return dir
}

function captureIo(): { io: CliIo; stdout: () => string; stderr: () => string } {
  const out: string[] = []
  const err: string[] = []
  return {
    io: { stdout: (text) => { out.push(text) }, stderr: (text) => { err.push(text) } },
    stdout: () => out.join(''),
    stderr: () => err.join(''),
  }
}

describe('golden-sample task', () => {
  it('loads from the shipped tasks root with both scripts validated', () => {
    const [task] = loadTasks(DEFAULT_TASKS_ROOT, { id: 'golden-sample' }, () => {})
    expect(task, 'golden-sample must load from the shipped tree').toBeDefined()
    expect(task?.manifest.category).toBe('file-edit')
    expect(task?.manifest.constraints.maxSteps).toBeGreaterThan(0)
    expect(task?.successScript.length).toBeGreaterThan(0)
    expect(task?.failureScript.length).toBeGreaterThan(0)
  })

  it('passes with the success script and fails with the failure script', async () => {
    const [task] = loadTasks(DEFAULT_TASKS_ROOT, { id: 'golden-sample' }, () => {})
    if (task === undefined) throw new Error('golden-sample did not load')
    const success = await runTask(task, new MockDriver(task.successScript))
    expect(success.passed).toBe(true)
    const failure = await runTask(task, new MockDriver(task.failureScript))
    expect(failure.passed).toBe(false)
    expect(failure.error).toContain('file_absent greeting.js.bak')
    expect(failure.error).toContain('command_exit')
  })

  it('discriminates both ways and is deterministic across repeats', async () => {
    const [task] = loadTasks(DEFAULT_TASKS_ROOT, { id: 'golden-sample' }, () => {})
    if (task === undefined) throw new Error('golden-sample did not load')
    const first = await canaryTask(task, new MockDriver(task.successScript), new MockDriver(task.failureScript))
    expect(first.discriminated).toBe(true)
    const repeat = await runTask(task, new MockDriver(task.successScript))
    expect(repeat.passed).toBe(true)
    expect(repeat.error).toBeUndefined()
  })
})

describe('git-seed materialization', () => {
  it('restores a shipped .git-seed so git checks see a working repo', async () => {
    const root = await tempDir('evals-seed-')
    const taskDir = join(root, 'batch-0', 'seeded-task')
    const fixtures = join(taskDir, 'fixtures')
    await mkdir(fixtures, { recursive: true })
    await execFile('git', ['init', '-q', '-b', 'main'], { cwd: fixtures })
    await writeFile(join(fixtures, 'tracked.txt'), 'one\n')
    await execFile('git', ['add', 'tracked.txt'], { cwd: fixtures })
    await execFile('git', ['-c', 'user.name=Eval Bot', '-c', 'user.email=evals@example.invalid', 'commit', '-q', '-m', 'seed'], { cwd: fixtures })
    await rename(join(fixtures, '.git'), join(fixtures, '.git-seed'))
    await writeFile(join(taskDir, 'manifest.json'), JSON.stringify({
      id: 'seeded-task', batch: 0, category: 'git-operation', title: 'Seeded', prompt: 'Do it.',
      fixturesDir: 'fixtures', checks: [{ type: 'command_exit', argv: ['git', 'log', '--format=%s'] }], constraints: { maxSteps: 2 },
    }))
    await writeFile(join(taskDir, 'mock-success.json'), '[]')
    await writeFile(join(taskDir, 'mock-failure.json'), '[{"type":"write_file","path":"x.txt","content":"broken"}]')

    const [task] = loadTasks(root, { id: 'seeded-task' }, () => {})
    if (task === undefined) throw new Error('seeded task did not load')
    // `git log` exits non-zero on a repo with no commits, so this passes only
    // if the seed was restored to .git before the checks ran.
    const run = await runTask(task, new MockDriver(task.successScript))
    expect(run.passed).toBe(true)
    expect(run.error).toBeUndefined()
  })
})

describe('loadTasks selection and warnings', () => {
  it('loads only the selected task and skips an unusable sibling with a warning', async () => {
    const root = await tempDir('evals-tasks-')
    await mkdir(join(root, 'batch-0', 'good-task', 'fixtures'), { recursive: true })
    await writeFile(join(root, 'batch-0', 'good-task', 'manifest.json'), JSON.stringify({
      id: 'good-task', batch: 0, category: 'file-edit', title: 'Good', prompt: 'Do it.',
      fixturesDir: 'fixtures', checks: [{ type: 'file_exists', path: 'x.txt' }], constraints: { maxSteps: 2 },
    }))
    await writeFile(join(root, 'batch-0', 'good-task', 'mock-success.json'), '[]')
    await writeFile(join(root, 'batch-0', 'good-task', 'mock-failure.json'), '[{"type":"write_file","path":"x.txt","content":"broken"}]')
    await writeFile(join(root, 'batch-0', 'good-task', 'fixtures', 'x.txt'), 'x')
    await mkdir(join(root, 'batch-0', 'half-written-task'), { recursive: true })
    await writeFile(join(root, 'batch-0', 'half-written-task', 'manifest.json'), '{ not json')

    const warnings: string[] = []
    const all = loadTasks(root, {}, (warning) => { warnings.push(warning) })
    expect(all.map(task => task.manifest.id)).toEqual(['good-task'])
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('half-written-task')

    const warningsSelected: string[] = []
    const selected = loadTasks(root, { id: 'good-task' }, (warning) => { warningsSelected.push(warning) })
    expect(selected.map(task => task.manifest.id)).toEqual(['good-task'])
    expect(warningsSelected).toEqual([])
  })

  it('fails loud on an empty selection and names the offending document', () => {
    expect(() => loadTaskDir(join(DEFAULT_TASKS_ROOT, 'batch-0', 'does-not-exist'))).toThrow(TaskLoadError)
    expect(loadTasks(DEFAULT_TASKS_ROOT, { id: 'no-such-task' }, () => {})).toEqual([])
  })
})

describe('CLI commands', () => {
  it('canary exits 0 over the shipped golden-sample and prints the verdict', async () => {
    const { io, stdout, stderr } = captureIo()
    const code = await execute({ command: 'canary', selection: { id: 'golden-sample' }, tasksRoot: DEFAULT_TASKS_ROOT }, io)
    expect(code).toBe(0)
    expect(stdout()).toContain('OK   golden-sample: success passes, failure fails')
    expect(stderr()).toBe('')
  })

  it('run --mode mock writes a passing scorecard plus a results JSONL next to it', async () => {
    const outDir = await tempDir('evals-out-')
    const out = join(outDir, 'scorecard.json')
    const { io, stdout } = captureIo()
    const code = await execute({
      command: 'run', mode: 'mock', mockScript: 'success', selection: { id: 'golden-sample' }, out, tasksRoot: DEFAULT_TASKS_ROOT,
    }, io)
    expect(code).toBe(0)
    const card = JSON.parse(await readFile(out, 'utf8')) as Scorecard
    expect(card.mode).toBe('mock')
    expect(card.suite).toBe('task/golden-sample')
    expect(card).toMatchObject({ passed: 1, failed: 0, total: 1, passRate: 1 })
    const rows = (await readFile(join(outDir, 'scorecard.results.jsonl'), 'utf8')).trim().split('\n')
    expect(rows).toHaveLength(1)
    expect(JSON.parse(rows[0] ?? '{}')).toMatchObject({ id: 'golden-sample', category: 'file-edit', passed: true, executed: true })
    expect(stdout()).toContain('scorecard:')
  })

  it('run --mode mock --mock-script failure scores the degraded suite and exits 0 on clean execution', async () => {
    const outDir = await tempDir('evals-degraded-')
    const out = join(outDir, 'degraded.json')
    const { io, stdout } = captureIo()
    const code = await execute({
      command: 'run', mode: 'mock', mockScript: 'failure', selection: { id: 'golden-sample' }, out, tasksRoot: DEFAULT_TASKS_ROOT,
    }, io)
    // Task-level check failures are the expected result of a degraded run:
    // the runner executes and scores them all, so the exit reflects clean
    // execution (0) — the pass rate lives in the scorecard, and the
    // regression alarm is what judges it.
    expect(code).toBe(0)
    const card = JSON.parse(await readFile(out, 'utf8')) as Scorecard
    expect(card.mode).toBe('mock')
    expect(card).toMatchObject({ passed: 0, failed: 1, total: 1, passRate: 0 })
    const rows = (await readFile(join(outDir, 'degraded.results.jsonl'), 'utf8')).trim().split('\n')
    const row = JSON.parse(rows[0] ?? '{}') as { id?: string; passed?: boolean; executed?: boolean; error?: string }
    expect(row).toMatchObject({ id: 'golden-sample', passed: false, executed: true })
    expect(row.error).toContain('file_absent greeting.js.bak')
    expect(stdout()).toContain('FAIL golden-sample')
  })

  it('run exits 1 only on an execution failure, not on failed checks', async () => {
    const root = await tempDir('evals-execfail-')
    const taskDir = join(root, 'batch-0', 'overruns-budget')
    await mkdir(join(taskDir, 'fixtures'), { recursive: true })
    await writeFile(join(taskDir, 'manifest.json'), JSON.stringify({
      id: 'overruns-budget', batch: 0, category: 'file-edit', title: 'Overruns', prompt: 'Do it.',
      fixturesDir: 'fixtures', checks: [{ type: 'file_exists', path: 'x.txt' }], constraints: { maxSteps: 1 },
    }))
    await writeFile(join(taskDir, 'mock-success.json'), JSON.stringify([
      { type: 'write_file', path: 'x.txt', content: 'x' },
      { type: 'write_file', path: 'y.txt', content: 'y' },
    ]))
    await writeFile(join(taskDir, 'mock-failure.json'), '[]')
    const outDir = await tempDir('evals-execfail-out-')
    const out = join(outDir, 'card.json')
    const { io, stdout } = captureIo()
    const code = await execute({
      command: 'run', mode: 'mock', mockScript: 'success', selection: {}, out, tasksRoot: root,
    }, io)
    expect(code).toBe(1)
    const rows = (await readFile(join(outDir, 'card.results.jsonl'), 'utf8')).trim().split('\n')
    expect(JSON.parse(rows[0] ?? '{}')).toMatchObject({ id: 'overruns-budget', passed: false, executed: false })
    expect(stdout()).toContain('maxSteps')
  })

  it('run refuses an empty selection with exit code 2', async () => {
    const { io, stderr } = captureIo()
    const code = await main(['run', '--id', 'no-such-task', '--tasks-root', DEFAULT_TASKS_ROOT], io)
    expect(code).toBe(2)
    expect(stderr()).toContain('no eval tasks matched')
  })

  it('alarm exits 1 on a same-mode regression and 0 on a mode mismatch', async () => {
    const dir = await tempDir('evals-alarm-')
    const baseline = join(dir, 'baseline.json')
    const current = join(dir, 'current.json')
    const live = join(dir, 'live.json')
    await writeFile(baseline, JSON.stringify(buildScorecard([
      { id: 'a', category: 'file-edit', passed: true, executed: true },
      { id: 'b', category: 'file-edit', passed: true, executed: true },
    ], 'mock', 'all', '2026-10-12T00:00:00.000Z')))
    await writeFile(current, JSON.stringify(buildScorecard([
      { id: 'a', category: 'file-edit', passed: true, executed: true },
      { id: 'b', category: 'file-edit', passed: false, executed: true },
    ], 'mock', 'all', '2026-10-12T01:00:00.000Z')))
    await writeFile(live, JSON.stringify({ ...JSON.parse(await readFile(baseline, 'utf8')) as object, mode: 'live' }))
    const { io, stderr } = captureIo()
    expect(await execute({ command: 'alarm', baseline, current, budget: false, tolerance: 0.1 }, io)).toBe(1)
    expect(stderr()).toContain('REGRESSION')
    const { io: io2, stdout: stdout2 } = captureIo()
    expect(await execute({ command: 'alarm', baseline, current: live, budget: false, tolerance: 0.1 }, io2)).toBe(0)
    expect(stdout2()).toContain('modes differ')
  })

  it('report renders a scorecard', async () => {
    const dir = await tempDir('evals-report-')
    const path = join(dir, 'card.json')
    await writeFile(path, JSON.stringify(buildScorecard(
      [{ id: 'golden-sample', category: 'file-edit', passed: true, executed: true }], 'mock', 'all', '2026-10-12T00:00:00.000Z',
    )))
    const { io, stdout } = captureIo()
    expect(await execute({ command: 'report', scorecardPath: path }, io)).toBe(0)
    expect(stdout()).toContain('xlaunch-evals scorecard')
    expect(stdout()).toContain('file-edit')
  })
})

describe('parseArgs', () => {
  it('parses run defaults and rejects unknown commands, flags, and missing values', () => {
    const invocation = parseArgs(['run', '--mode', 'live', '--batch', '0'])
    expect(invocation).toMatchObject({ command: 'run', mode: 'live', mockScript: 'success', selection: { batch: 0 } })
    expect(parseArgs(['run', '--mock-script', 'failure'])).toMatchObject({ command: 'run', mode: 'mock', mockScript: 'failure' })
    expect(() => parseArgs([])).toThrow(CliUsageError)
    expect(() => parseArgs(['deploy'])).toThrow(/unknown command/)
    expect(() => parseArgs(['run', '--wat'])).toThrow(/unknown flag/)
    expect(() => parseArgs(['run', '--mode'])).toThrow(/requires a value/)
    expect(() => parseArgs(['canary', '--out', 'x.json'])).toThrow(/not accepted/)
    expect(() => parseArgs(['alarm'])).toThrow(/--baseline/)
    expect(() => parseArgs(['report'])).toThrow(/one scorecard/)
    expect(() => parseArgs(['run', '--batch', 'x'])).toThrow(/non-negative integer/)
  })

  it('rejects mock-script values other than success or failure and any use beside mock mode', () => {
    expect(() => parseArgs(['run', '--mock-script', 'wat'])).toThrow(/--mock-script must be success or failure/)
    expect(() => parseArgs(['run', '--mode', 'live', '--mock-script', 'failure'])).toThrow(/only valid with --mode mock/)
    expect(() => parseArgs(['canary', '--mock-script', 'failure'])).toThrow(/not accepted/)
  })
})

describe('mock driver guards', () => {
  it('fails the run when the script overruns maxSteps', async () => {
    const [task] = loadTasks(DEFAULT_TASKS_ROOT, { id: 'golden-sample' }, () => {})
    if (task === undefined) throw new Error('golden-sample did not load')
    const overlong = validateMockScript(
      Array.from({ length: task.manifest.constraints.maxSteps + 1 }, () => ({ type: 'write_file', path: 'x.txt', content: 'x' })),
      'test',
    )
    const run = await new MockDriver(overlong).run(task.manifest, await tempDir('evals-overrun-'))
    expect(run.ok).toBe(false)
    expect(run.error).toContain('maxSteps')
  })
})
