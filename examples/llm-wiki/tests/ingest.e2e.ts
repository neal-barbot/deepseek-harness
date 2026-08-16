import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { runLoaderSmoke } from '@deepseek-ai/dsh-loader-smoke'
import { isolateWikiWorkspace, seedWorkspaceDir } from './fixtures/isolate-workspace.ts'

const binScript = fileURLToPath(new URL('./fixtures/wiki-driver.ts', import.meta.url))
const configPath = fileURLToPath(new URL('../headless.cordis.yml', import.meta.url))
const tsconfigPath = fileURLToPath(new URL('../../../tsconfig.json', import.meta.url))
const hasKey = Boolean(process.env.DEEPSEEK_API_KEY)

function parseEvents(stdout: string): Array<Record<string, unknown>> {
  return stdout.split('\n')
    .filter(line => line.trim().length > 0)
    .map(line => JSON.parse(line) as Record<string, unknown>)
    .flatMap((record) => {
      if (record.type !== 'session_event' || record.event === null || typeof record.event !== 'object') return []
      return [record.event as Record<string, unknown>]
    })
}

describe.skipIf(!hasKey)('llm-wiki with real model', () => {
  it('ingests a datasheet into wiki files on disk', async () => {
    const { stdout } = await runLoaderSmoke({
      label: 'llm-wiki ingest e2e',
      tempDirPrefix: 'llm-wiki-ingest-e2e-',
      binScript,
      libBinScript: binScript,
      configPath,
      binArgs: [
        configPath,
        'Ingest raw/sample-article.md. Write wiki/sources/sample-article.md, update wiki/index.md so it mentions sample-article, and append a log heading that starts with ## [ and contains ingest.',
      ],
      tsconfigPath,
      processTimeoutMs: 120_000,
      prepare: isolateWikiWorkspace,
      inspect: async (cwd) => {
        const raw = await readFile(join(cwd, 'raw/sample-article.md'), 'utf8')
        expect(raw).toBe(await readFile(join(seedWorkspaceDir, 'raw/sample-article.md'), 'utf8'))
        const sources = await readdir(join(cwd, 'wiki/sources'))
        expect(sources.some(name => name.endsWith('.md'))).toBe(true)
        const index = await readFile(join(cwd, 'wiki/index.md'), 'utf8')
        expect(index.toLowerCase()).toContain('sample-article')
        const log = await readFile(join(cwd, 'wiki/log.md'), 'utf8')
        expect(log).toMatch(/^## \[.+\] ingest/m)
      },
    })
    expect(stdout.trim().length).toBeGreaterThan(0)
  }, 135_000)

  it('reads a wiki path when asked a question', async () => {
    const { stdout } = await runLoaderSmoke({
      label: 'llm-wiki query e2e',
      tempDirPrefix: 'llm-wiki-query-e2e-',
      binScript,
      libBinScript: binScript,
      configPath,
      binArgs: [configPath, 'Read wiki/index.md and answer from the wiki only.'],
      tsconfigPath,
      processTimeoutMs: 120_000,
      prepare: isolateWikiWorkspace,
    })
    const events = parseEvents(stdout)
    const readWiki = events.some((event) => {
      if (event.type !== 'tool/call') return false
      const data = event.data as Record<string, unknown> | undefined
      if (data?.name !== 'read') return false
      const args = data.arguments
      if (typeof args === 'string') return args.includes('wiki/index.md')
      if (args !== null && typeof args === 'object' && 'file_path' in args) {
        return String((args as { file_path?: unknown }).file_path).includes('wiki/index.md')
      }
      return false
    })
    expect(readWiki).toBe(true)
  }, 135_000)

  it('keeps the wiki directories after a lint request', async () => {
    await runLoaderSmoke({
      label: 'llm-wiki lint e2e',
      tempDirPrefix: 'llm-wiki-lint-e2e-',
      binScript,
      libBinScript: binScript,
      configPath,
      binArgs: [configPath, 'Lint the wiki health. Do not delete wiki files.'],
      tsconfigPath,
      processTimeoutMs: 120_000,
      prepare: isolateWikiWorkspace,
      inspect: async (cwd) => {
        const index = await readFile(join(cwd, 'wiki/index.md'), 'utf8')
        expect(index.length).toBeGreaterThan(0)
        const raw = await readFile(join(cwd, 'raw/sample-article.md'), 'utf8')
        expect(raw).toContain('NS800RT7P65')
      },
    })
  }, 135_000)
})
