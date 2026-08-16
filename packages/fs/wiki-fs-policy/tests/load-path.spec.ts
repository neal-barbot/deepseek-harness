/**
 * Real-load-path guard for `@deepseek-ai/dsh-wiki-fs-policy`. A default export
 * would make Loader `unwrapExports` drop `inject` (postmortem 0001).
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import LocalFileSystem from '@deepseek-ai/dsh-fs-local'
import { CallId } from '@deepseek-ai/dsh-llm'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime, { defineTool } from '@deepseek-ai/dsh-tools'
import * as WikiFsPolicy from '@deepseek-ai/dsh-wiki-fs-policy'
import { DENY_PREFIX } from '@deepseek-ai/dsh-wiki-fs-policy'

const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('dsh-wiki-fs-policy real-load-path guard', () => {
  it('has no default export and keeps name/inject/Config through unwrapExports', () => {
    expect('default' in WikiFsPolicy).toBe(false)
    const loader = Object.create(Loader.prototype) as Loader
    const unwrapped = loader.unwrapExports(WikiFsPolicy) as Record<string, unknown>
    expect(unwrapped).toBe(WikiFsPolicy)
    expect(unwrapped.name).toBe('wiki-fs-policy')
    expect(unwrapped.inject).toEqual(['tools', 'fs'])
    expect(typeof unwrapped.Config).toBe('function')
    expect(typeof unwrapped.apply).toBe('function')
  })

  it('denies write under raw/ after a Loader unwrapExports mount', async () => {
    const cwd = mkdtempSync(join(tmpdir(), 'dsh-wiki-fs-policy-load-'))
    temps.push(cwd)
    mkdirSync(join(cwd, 'raw'))
    mkdirSync(join(cwd, 'wiki'))
    writeFileSync(join(cwd, 'raw', 'sample.md'), 'source\n')

    const ctx = new Context()
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(LocalFileSystem, { cwd })
    const loader = Object.create(Loader.prototype) as Loader
    const unwrapped = loader.unwrapExports(WikiFsPolicy) as Parameters<Context['plugin']>[0]
    await ctx.plugin(unwrapped)
    ctx.tools.register(defineTool({
      name: 'write',
      description: 'Test write.',
      parameters: {
        file_path: { type: 'string', required: true, description: 'Path' },
        content: { type: 'string', required: true, description: 'Body' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      async execute() {
        return 'ok'
      },
    }))

    const result = await ctx.tools.execute({
      signal: new AbortController().signal,
      callId: CallId('load-path-write'),
      name: 'write',
      arguments: { file_path: 'raw/sample.md', content: 'hacked' },
      agent: { session: { header: { cwd } } } as never,
    })
    expect(result.isError).toBe(true)
    expect(result.content.filter(b => b.type === 'text').map(b => b.text).join('')).toContain(DENY_PREFIX)
  })
})
