/**
 * Policy tests over a real local filesystem plus dummy mutation tools.
 * The plugin never writes; execute() is the probe for allow vs deny.
 */

import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import LocalFileSystem from '@deepseek-ai/dsh-fs-local'
import { CallId } from '@deepseek-ai/dsh-llm'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime, { defineTool } from '@deepseek-ai/dsh-tools'
import * as WikiFsPolicy from '@deepseek-ai/dsh-wiki-fs-policy'
import { DENY_PREFIX, resolveWikiRoot } from '@deepseek-ai/dsh-wiki-fs-policy'

const signal = new AbortController().signal
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function workspace(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-wiki-fs-policy-'))
  temps.push(dir)
  mkdirSync(join(dir, 'raw'))
  mkdirSync(join(dir, 'wiki'))
  writeFileSync(join(dir, 'raw', 'sample.md'), 'source\n')
  writeFileSync(join(dir, 'wiki', 'index.md'), 'index\n')
  return dir
}

function agent(cwd: string) {
  return { session: { header: { cwd } } } as never
}

let callCounter = 0

function call(ctx: Context, name: string, args: unknown, cwd?: string) {
  return ctx.tools.execute({
    signal,
    callId: CallId(`call-${++callCounter}`),
    name,
    arguments: args,
    ...cwd === undefined ? {} : { agent: agent(cwd) },
  })
}

async function setup(cwd: string, config?: WikiFsPolicy.Config) {
  const ctx = new Context()
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(LocalFileSystem, { cwd })
  const fiber = await ctx.plugin(WikiFsPolicy, config)
  const executed: string[] = []
  ctx.tools.register(defineTool({
    name: 'write',
    description: 'Test write.',
    parameters: {
      file_path: { type: 'string', description: 'Path' },
      content: { type: 'string', required: true, description: 'Body' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      executed.push(`write:${args.file_path ?? ''}`)
      return 'ok'
    },
  }))
  ctx.tools.register(defineTool({
    name: 'edit',
    description: 'Test edit.',
    parameters: {
      file_path: { type: 'string', required: true, description: 'Path' },
      old_string: { type: 'string', required: true, description: 'Old' },
      new_string: { type: 'string', required: true, description: 'New' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      executed.push(`edit:${args.file_path}`)
      return 'ok'
    },
  }))
  ctx.tools.register(defineTool({
    name: 'read',
    description: 'Test read.',
    parameters: {
      file_path: { type: 'string', required: true, description: 'Path' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      executed.push(`read:${args.file_path}`)
      return 'ok'
    },
  }))
  ctx.tools.register(defineTool({
    name: 'grep',
    description: 'Test grep.',
    parameters: {
      pattern: { type: 'string', required: true, description: 'Pattern' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute() {
      executed.push('grep')
      return 'ok'
    },
  }))
  return { ctx, fiber, executed }
}

function text(result: { content: { type: string; text?: string }[] }): string {
  return result.content.filter(b => b.type === 'text').map(b => b.text).join('')
}

describe('resolveWikiRoot', () => {
  it('returns an absolute wikiRoot unchanged', () => {
    expect(resolveWikiRoot('/abs/wiki', undefined)).toBe('/abs/wiki')
  })

  it('joins a relative wikiRoot to the session cwd', () => {
    expect(resolveWikiRoot('.', '/tmp/ws')).toBe(join('/tmp/ws', '.'))
  })

  it('throws with the deny prefix when a relative wikiRoot has no cwd', () => {
    expect(() => resolveWikiRoot('.', undefined)).toThrow(DENY_PREFIX)
    expect(() => resolveWikiRoot('.', '   ')).toThrow(DENY_PREFIX)
  })
})

describe('load-time Config', () => {
  it('applies omitted Config fields through the same defaults as the schema', async () => {
    const cwd = workspace()
    const ctx = new Context()
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(LocalFileSystem, { cwd })
    await WikiFsPolicy.apply(ctx, {})
    ctx.tools.register(defineTool({
      name: 'write',
      description: 'Test write.',
      parameters: {
        file_path: { type: 'string', description: 'Path' },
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
    const result = await call(ctx, 'write', { file_path: 'raw/sample.md', content: 'hacked' }, cwd)
    expect(result.isError).toBe(true)
    expect(text(result)).toContain(DENY_PREFIX)
  })

  it('mounts with default Config', async () => {
    const cwd = workspace()
    const { ctx } = await setup(cwd)
    expect(ctx.tools.schemas().map(s => s.name).sort()).toEqual(['edit', 'grep', 'read', 'write'])
  })

  it('rejects empty rawRelPath', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(LocalFileSystem)
    await expect(ctx.plugin(WikiFsPolicy, { rawRelPath: '   ' })).rejects.toThrow(DENY_PREFIX)
  })

  it('rejects absolute rawRelPath', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(LocalFileSystem)
    await expect(ctx.plugin(WikiFsPolicy, { rawRelPath: '/tmp/raw' })).rejects.toThrow(DENY_PREFIX)
  })

  it('rejects rawRelPath containing ..', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(LocalFileSystem)
    await expect(ctx.plugin(WikiFsPolicy, { rawRelPath: '../raw' })).rejects.toThrow(DENY_PREFIX)
  })

  it('rejects identical rawRelPath and wikiRelPath', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(LocalFileSystem)
    await expect(ctx.plugin(WikiFsPolicy, { rawRelPath: 'docs', wikiRelPath: 'docs' })).rejects.toThrow(DENY_PREFIX)
  })

  it('rejects nested rawRelPath and wikiRelPath', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(LocalFileSystem)
    await expect(ctx.plugin(WikiFsPolicy, { rawRelPath: 'docs', wikiRelPath: 'docs/wiki' })).rejects.toThrow(DENY_PREFIX)
    await expect(ctx.plugin(WikiFsPolicy, { rawRelPath: 'wiki/raw', wikiRelPath: 'wiki' })).rejects.toThrow(DENY_PREFIX)
  })

  it('rejects empty pathArgument', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(LocalFileSystem)
    await expect(ctx.plugin(WikiFsPolicy, { pathArgument: '   ' })).rejects.toThrow(DENY_PREFIX)
  })

  it('rejects a blank wikiRoot', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(LocalFileSystem)
    await expect(ctx.plugin(WikiFsPolicy, { wikiRoot: '   ' })).rejects.toThrow(DENY_PREFIX)
  })

  it('rejects a relative wikiRoot that contains ..', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(LocalFileSystem)
    await expect(ctx.plugin(WikiFsPolicy, { wikiRoot: '..' })).rejects.toThrow(DENY_PREFIX)
  })

  it('accepts a pathArgument that is not a filesystem path', async () => {
    const cwd = workspace()
    const { ctx } = await setup(cwd, { pathArgument: 'target' })
    expect(ctx.tools.schemas().map(s => s.name).sort()).toEqual(['edit', 'grep', 'read', 'write'])
  })

  it('rejects a blank mutation tool name', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(LocalFileSystem)
    await expect(ctx.plugin(WikiFsPolicy, { mutationTools: ['write', ''] })).rejects.toThrow(DENY_PREFIX)
  })

  it('rejects empty mutationTools', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(LocalFileSystem)
    await expect(ctx.plugin(WikiFsPolicy, { mutationTools: [] })).rejects.toThrow(DENY_PREFIX)
  })

  it('rejects a missing absolute wikiRoot at apply', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(LocalFileSystem)
    await expect(ctx.plugin(WikiFsPolicy, { wikiRoot: join(tmpdir(), 'dsh-wiki-missing-root') })).rejects.toThrow(DENY_PREFIX)
  })

  it('wraps a provider error when applying an absolute wikiRoot', async () => {
    const cwd = workspace()
    const ctx = new Context()
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    class ThrowingFs extends LocalFileSystem {
      override async resolve(): Promise<never> {
        throw new Error('provider exploded')
      }
    }
    await ctx.plugin(ThrowingFs, { cwd })
    await expect(ctx.plugin(WikiFsPolicy, { wikiRoot: cwd })).rejects.toThrow(DENY_PREFIX)
  })

  it('rejects an absolute wikiRoot that is a file', async () => {
    const dir = workspace()
    const file = join(dir, 'not-a-dir')
    writeFileSync(file, 'x')
    const ctx = new Context()
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(LocalFileSystem)
    await expect(ctx.plugin(WikiFsPolicy, { wikiRoot: file })).rejects.toThrow(DENY_PREFIX)
  })
})

describe('deny / allow', () => {
  it('denies write of a path that does not yet exist under raw/', async () => {
    const cwd = workspace()
    const { ctx, executed } = await setup(cwd)
    const result = await call(ctx, 'write', { file_path: 'raw/brand-new.md', content: 'hacked' }, cwd)
    expect(result.isError).toBe(true)
    expect(text(result)).toContain(DENY_PREFIX)
    expect(executed).toEqual([])
  })

  it('denies write that traverses into raw/', async () => {
    const cwd = workspace()
    const sample = join(cwd, 'raw', 'sample.md')
    const { ctx, executed } = await setup(cwd)
    const result = await call(ctx, 'write', { file_path: 'wiki/../raw/sample.md', content: 'hacked' }, cwd)
    expect(result.isError).toBe(true)
    expect(text(result)).toContain(DENY_PREFIX)
    expect(executed).toEqual([])
    expect(readFileSync(sample, 'utf8')).toBe('source\n')
  })

  it('denies write under raw/ and leaves the file unchanged', async () => {
    const cwd = workspace()
    const sample = join(cwd, 'raw', 'sample.md')
    const { ctx, executed } = await setup(cwd)
    const result = await call(ctx, 'write', { file_path: 'raw/sample.md', content: 'hacked' }, cwd)
    expect(result.isError).toBe(true)
    expect(text(result)).toContain(DENY_PREFIX)
    expect(executed).toEqual([])
    expect(readFileSync(sample, 'utf8')).toBe('source\n')
  })

  it('denies edit under raw/', async () => {
    const cwd = workspace()
    const { ctx, executed } = await setup(cwd)
    const result = await call(ctx, 'edit', {
      file_path: join(cwd, 'raw', 'sample.md'),
      old_string: 'source',
      new_string: 'hacked',
    }, cwd)
    expect(result.isError).toBe(true)
    expect(text(result)).toContain(DENY_PREFIX)
    expect(executed).toEqual([])
  })

  it('does not wrap a later pre-execute throw as a wiki-fs-policy deny', async () => {
    const cwd = workspace()
    const { ctx } = await setup(cwd)
    ctx.on('tools/pre-execute', async (exec, next) => {
      if (exec.name === 'write') throw new Error('downstream exploded')
      return next()
    })
    const result = await call(ctx, 'write', { file_path: 'wiki/probe.md', content: 'ok' }, cwd)
    expect(result.isError).toBe(true)
    expect(text(result)).toContain('downstream exploded')
    expect(text(result)).not.toContain('resolve failed')
  })

  it('allows write under wiki/', async () => {
    const cwd = workspace()
    const { ctx, executed } = await setup(cwd)
    const result = await call(ctx, 'write', { file_path: 'wiki/probe.md', content: 'ok' }, cwd)
    expect(result.isError).toBe(false)
    expect(executed).toEqual(['write:wiki/probe.md'])
  })

  it('does not intercept read under raw/', async () => {
    const cwd = workspace()
    const { ctx, executed } = await setup(cwd)
    const result = await call(ctx, 'read', { file_path: 'raw/sample.md' }, cwd)
    expect(result.isError).toBe(false)
    expect(executed).toEqual(['read:raw/sample.md'])
  })

  it('does not intercept grep', async () => {
    const cwd = workspace()
    const { ctx, executed } = await setup(cwd)
    const result = await call(ctx, 'grep', { pattern: 'x' }, cwd)
    expect(result.isError).toBe(false)
    expect(executed).toEqual(['grep'])
  })

  it('denies a wiki/ symlink that resolves into raw/', async () => {
    const cwd = workspace()
    symlinkSync(join(cwd, 'raw', 'sample.md'), join(cwd, 'wiki', 'alias.md'))
    const { ctx, executed } = await setup(cwd)
    const result = await call(ctx, 'write', { file_path: 'wiki/alias.md', content: 'hacked' }, cwd)
    expect(result.isError).toBe(true)
    expect(text(result)).toContain(DENY_PREFIX)
    expect(executed).toEqual([])
    expect(readFileSync(join(cwd, 'raw', 'sample.md'), 'utf8')).toBe('source\n')
  })

  it('denies a missing file_path', async () => {
    const cwd = workspace()
    const { ctx, executed } = await setup(cwd)
    const result = await call(ctx, 'write', { content: 'x' }, cwd)
    expect(result.isError).toBe(true)
    expect(text(result)).toContain(DENY_PREFIX)
    expect(text(result)).toContain('file_path')
    expect(executed).toEqual([])
  })

  it('resolves an absolute mutation path when the session has no cwd', async () => {
    const cwd = workspace()
    const { ctx, executed } = await setup(cwd, { wikiRoot: cwd })
    const result = await call(ctx, 'write', { file_path: join(cwd, 'wiki', 'probe.md'), content: 'x' })
    expect(result.isError).toBe(false)
    expect(executed).toEqual([`write:${join(cwd, 'wiki', 'probe.md')}`])
  })

  it('treats a blank session cwd as missing when resolving the mutation path', async () => {
    const cwd = workspace()
    const { ctx, executed } = await setup(cwd, { wikiRoot: cwd })
    const result = await ctx.tools.execute({
      signal,
      callId: CallId(`call-${++callCounter}`),
      name: 'write',
      arguments: { file_path: join(cwd, 'wiki', 'blank-cwd.md'), content: 'x' },
      agent: { session: { header: { cwd: '   ' } } } as never,
    })
    expect(result.isError).toBe(false)
    expect(executed).toEqual([`write:${join(cwd, 'wiki', 'blank-cwd.md')}`])
  })

  it('denies a relative wikiRoot when the session has no cwd', async () => {
    const cwd = workspace()
    const { ctx, executed } = await setup(cwd)
    const result = await call(ctx, 'write', { file_path: 'wiki/probe.md', content: 'x' })
    expect(result.isError).toBe(true)
    expect(text(result)).toContain(DENY_PREFIX)
    expect(executed).toEqual([])
  })

  it('denies when requireLayout and raw/ is missing', async () => {
    const cwd = workspace()
    rmSync(join(cwd, 'raw'), { recursive: true, force: true })
    const { ctx, executed } = await setup(cwd)
    const result = await call(ctx, 'write', { file_path: 'wiki/probe.md', content: 'x' }, cwd)
    expect(result.isError).toBe(true)
    expect(text(result)).toContain('required layout missing')
    expect(executed).toEqual([])
  })

  it('denies when raw is a file', async () => {
    const cwd = workspace()
    rmSync(join(cwd, 'raw'), { recursive: true, force: true })
    writeFileSync(join(cwd, 'raw'), 'not a directory')
    const { ctx, executed } = await setup(cwd)
    const result = await call(ctx, 'write', { file_path: 'wiki/probe.md', content: 'x' }, cwd)
    expect(result.isError).toBe(true)
    expect(text(result)).toContain('required layout missing')
    expect(executed).toEqual([])
  })

  it('skips layout checks when requireLayout is false', async () => {
    const cwd = workspace()
    rmSync(join(cwd, 'raw'), { recursive: true, force: true })
    const { ctx, executed } = await setup(cwd, { requireLayout: false })
    const result = await call(ctx, 'write', { file_path: 'wiki/probe.md', content: 'x' }, cwd)
    expect(result.isError).toBe(false)
    expect(executed).toEqual(['write:wiki/probe.md'])
  })

  it('denies a non-object arguments bag', async () => {
    const cwd = workspace()
    const { ctx } = await setup(cwd)
    const decision = await ctx.waterfall(
      'tools/pre-execute',
      {
        name: 'write',
        arguments: null,
        signal,
        callId: CallId(`call-${++callCounter}`),
        agent: agent(cwd),
      } as never,
      async () => ({ kind: 'allow' as const }),
    )
    expect(decision).toEqual({
      kind: 'deny',
      reason: `${DENY_PREFIX} write is missing a non-empty string "file_path"`,
    })
    const arrayDecision = await ctx.waterfall(
      'tools/pre-execute',
      {
        name: 'write',
        arguments: [],
        signal,
        callId: CallId(`call-${++callCounter}`),
        agent: agent(cwd),
      } as never,
      async () => ({ kind: 'allow' as const }),
    )
    expect(arrayDecision.kind).toBe('deny')
  })

  it('denies when a relative wikiRoot is a file', async () => {
    const cwd = workspace()
    const fileRoot = join(cwd, 'file-root')
    writeFileSync(fileRoot, 'x')
    const { ctx, executed } = await setup(cwd, { wikiRoot: 'file-root' })
    const result = await call(ctx, 'write', { file_path: 'wiki/probe.md', content: 'x' }, cwd)
    expect(result.isError).toBe(true)
    expect(text(result).startsWith(DENY_PREFIX) || text(result).includes(DENY_PREFIX)).toBe(true)
    expect(executed).toEqual([])
  })
})

describe('resolve failures', () => {
  it('prefixes a thrown ctx.fs.resolve with wiki-fs-policy:', async () => {
    const cwd = workspace()
    const ctx = new Context()
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    class ThrowingFs extends LocalFileSystem {
      override async resolve(): Promise<never> {
        throw 'provider exploded'
      }
    }
    await ctx.plugin(ThrowingFs, { cwd })
    await ctx.plugin(WikiFsPolicy)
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
    const result = await call(ctx, 'write', { file_path: 'wiki/probe.md', content: 'x' }, cwd)
    expect(result.isError).toBe(true)
    expect(text(result)).toContain(DENY_PREFIX)
    expect(text(result)).toContain('resolve failed')
    expect(text(result)).toContain('provider exploded')
  })
})

describe('disposal', () => {
  it('stops denying after the fiber is disposed', async () => {
    const cwd = workspace()
    const { ctx, fiber, executed } = await setup(cwd)
    await fiber.dispose()
    const result = await call(ctx, 'write', { file_path: 'raw/sample.md', content: 'hacked' }, cwd)
    expect(result.isError).toBe(false)
    expect(executed).toEqual(['write:raw/sample.md'])
  })
})
