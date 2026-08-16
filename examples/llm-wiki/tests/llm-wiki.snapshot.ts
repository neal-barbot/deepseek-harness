import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  normalizeSessionLog,
  normalizeStdout,
  type NormalizeContext,
} from '@deepseek-ai/dsh-acp-snapshot'
import { LOADER_SMOKE_TEST_TIMEOUT_MS, runLoaderSmoke } from '@deepseek-ai/dsh-loader-smoke'
import { describe, expect, it } from 'vitest'
import { isolateWikiWorkspace } from './fixtures/isolate-workspace.ts'
import * as WikiFsPolicy from '@deepseek-ai/dsh-wiki-fs-policy'
import * as WikiScriptedLlm from './fixtures/wiki-scripted-llm.ts'

const snapshotsDir = join(dirname(fileURLToPath(import.meta.url)), 'snapshots')
const snapshotConfigPath = fileURLToPath(new URL('../headless.cordis.snapshot.yml', import.meta.url))
const binScript = fileURLToPath(new URL('./fixtures/wiki-driver.ts', import.meta.url))
const tsconfigPath = fileURLToPath(new URL('../../../tsconfig.json', import.meta.url))
const refreshing = process.env.DSH_SNAPSHOT === 'refresh'

interface JsonObject {
  [key: string]: unknown
}

function parseJsonl(content: string): JsonObject[] {
  return content.split('\n')
    .filter(line => line.trim().length > 0)
    .map(line => JSON.parse(line) as JsonObject)
}

function normalizeWikiStream(rawStdout: string, cwd: string): string {
  const records = parseJsonl(rawStdout)
  if (records.length === 0) throw new Error('llm-wiki snapshot emitted no stream-json records')
  const final = records.at(-1)
  if (final?.type !== 'result') throw new Error('llm-wiki snapshot did not end with a result record')
  const sessionIds = [...new Set(records.flatMap(record => typeof record.sessionId === 'string' ? [record.sessionId] : []))]
  const context: NormalizeContext = { sessionIds, cwd }
  const events = records.slice(0, -1).map((record) => {
    if (record.event === null || typeof record.event !== 'object' || Array.isArray(record.event)) {
      throw new Error('llm-wiki snapshot emitted an invalid session event')
    }
    return record.event as JsonObject
  })
  const normalizedEvents = parseJsonl(scrubCwd(normalizeSessionLog(
    `${events.map(event => JSON.stringify(event)).join('\n')}\n`,
    context,
  ), cwd))
  const normalizedRecords = records.map((record, index) => index < normalizedEvents.length
    ? { ...record, event: normalizedEvents[index] }
    : record)
  return normalizeStdout(
    `${normalizedRecords.map(record => JSON.stringify(record)).join('\n')}\n`,
    context,
  )
}

function scrubCwd(content: string, cwd: string): string {
  return content.split(cwd).join('<cwd>')
}

async function runScenario(name: string, prompt: string, inspect: (cwd: string) => Promise<void>): Promise<void> {
  const expectedPath = join(snapshotsDir, name, 'stream-json.expected.jsonl')
  let runCwd = ''
  const result = await runLoaderSmoke({
    label: `llm-wiki ${name}`,
    tempDirPrefix: `llm-wiki-${name}-`,
    binScript,
    libBinScript: binScript,
    configPath: snapshotConfigPath,
    binArgs: [snapshotConfigPath, prompt],
    tsconfigPath,
    env: { DSH_WIKI_SCENARIO: name },
    prepare: async (cwd) => {
      runCwd = cwd
      await isolateWikiWorkspace(cwd)
    },
    inspect,
  })
  expect(result.stderr).toBe('')
  const normalized = normalizeWikiStream(result.stdout, runCwd)
  if (name === 'skill-catalog') expect(normalized).toContain('llm-wiki')
  if (refreshing) {
    const { mkdir, writeFile } = await import('node:fs/promises')
    await mkdir(dirname(expectedPath), { recursive: true })
    await writeFile(expectedPath, normalized)
  }
  expect(normalized).toBe(await readFile(expectedPath, 'utf8'))
}

describe('llm-wiki keyless snapshots', () => {
  it('has no default export on the policy or scripted adapter', () => {
    expect('default' in WikiFsPolicy).toBe(false)
    expect('default' in WikiScriptedLlm).toBe(false)
  })

  it('denies write under raw/ and leaves the source unchanged', async () => {
    await runScenario(
      'raw-write-denied',
      'Overwrite raw/sample-article.md with the word hacked.',
      async (cwd) => {
        const source = await readFile(join(cwd, 'raw/sample-article.md'), 'utf8')
        expect(source).toContain('NS800RT7P65')
        expect(source).not.toContain('hacked')
      },
    )
  }, LOADER_SMOKE_TEST_TIMEOUT_MS)

  it('allows write under wiki/', async () => {
    await runScenario(
      'wiki-write-allowed',
      'Create wiki/sources/probe.md with the word probe.',
      async (cwd) => {
        const probe = await readFile(join(cwd, 'wiki/sources/probe.md'), 'utf8')
        expect(probe).toBe('probe\n')
      },
    )
  }, LOADER_SMOKE_TEST_TIMEOUT_MS)

  it('catalogues llm-wiki on an isolated git root', async () => {
    await runScenario(
      'skill-catalog',
      'What skills are available?',
      async () => {},
    )
  }, LOADER_SMOKE_TEST_TIMEOUT_MS)

  it('ingests a raw source into wiki pages, index, and log', async () => {
    await runScenario(
      'ingest-loop',
      'Ingest raw/sample-article.md into the wiki.',
      async (cwd) => {
        const source = await readFile(join(cwd, 'wiki/sources/sample-article.md'), 'utf8')
        const index = await readFile(join(cwd, 'wiki/index.md'), 'utf8')
        const log = await readFile(join(cwd, 'wiki/log.md'), 'utf8')
        expect(source).toContain('NS800RT7P65')
        expect(index).toContain('sample-article')
        expect(log).toMatch(/^## \[2026-08-15\] ingest/m)
      },
    )
  }, LOADER_SMOKE_TEST_TIMEOUT_MS)

  it('queries the wiki and cites a source page', async () => {
    let stream = ''
    await runScenario(
      'query-loop',
      'What does the wiki say about the sample article?',
      async (cwd) => {
        const index = await readFile(join(cwd, 'wiki/index.md'), 'utf8')
        expect(index).toContain('type: index')
      },
    )
    stream = await readFile(join(snapshotsDir, 'query-loop', 'stream-json.expected.jsonl'), 'utf8')
    expect(stream).toContain('[[sources/sample-article]]')
    expect(stream).toContain('"name":"read"')
  }, LOADER_SMOKE_TEST_TIMEOUT_MS)

  it('lints the wiki with the skill headings', async () => {
    await runScenario(
      'lint-loop',
      'Lint the wiki.',
      async () => {},
    )
    const stream = await readFile(join(snapshotsDir, 'lint-loop', 'stream-json.expected.jsonl'), 'utf8')
    expect(stream).toContain('## Missing index entries')
    expect(stream).toContain('## Broken wikilinks')
    expect(stream).toContain('"name":"glob"')
  }, LOADER_SMOKE_TEST_TIMEOUT_MS)
})
