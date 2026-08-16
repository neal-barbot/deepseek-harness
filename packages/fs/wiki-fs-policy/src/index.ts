/**
 * Event-only wiki filesystem policy; it registers no service. A `tools/pre-execute`
 * listener denies `write`/`edit` whose resolved target is inside the workspace `raw/`
 * tree. It does not occupy `fs/write-intent`. See the package README.
 * @module @deepseek-ai/dsh-wiki-fs-policy
 */

import { isAbsolute, resolve as resolvePath } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-fs'
import type { PreToolDecision, ToolExecution } from '@deepseek-ai/dsh-tools'

const DEFAULT_WIKI_ROOT = '.'
const DEFAULT_RAW = 'raw'
const DEFAULT_WIKI = 'wiki'
const DEFAULT_MUTATION_TOOLS = ['write', 'edit'] as const
const DEFAULT_PATH_ARGUMENT = 'file_path'

/** Prefix of every deny reason this plugin returns. */
export const DENY_PREFIX = 'wiki-fs-policy:'

/** Validated plugin configuration after Loader defaults. */
export interface Config {
  /**
   * Directory that contains `rawRelPath` and `wikiRelPath`.
   * Default `.` (the session cwd).
   * Absolute: `ctx.fs.resolve` + `stat` in `apply()`; missing or non-directory throws.
   * Relative: must not contain `..`; resolved per call as `resolve(sessionCwd, wikiRoot)`.
   */
  wikiRoot?: string
  /** Relative path for immutable sources. Default `raw`. Must not be absolute or contain `..`. */
  rawRelPath?: string
  /** Relative path for compiled pages. Default `wiki`. Must not be absolute or contain `..`. */
  wikiRelPath?: string
  /**
   * When true (default), every configured mutation is denied unless both
   * `rawRelPath` and `wikiRelPath` exist as directories under the resolved wiki root.
   */
  requireLayout?: boolean
  /** Tool names whose path argument is checked. Default `write`, `edit`. */
  mutationTools?: string[]
  /** Tool-argument key holding the path. Default `file_path` (`dsh-tool-fs`). Must be non-empty. */
  pathArgument?: string
}

/** Loader schema; omitted fields receive the documented defaults. */
export const Config: z<Config> = z.object({
  wikiRoot: z.string().default(DEFAULT_WIKI_ROOT),
  rawRelPath: z.string().default(DEFAULT_RAW),
  wikiRelPath: z.string().default(DEFAULT_WIKI),
  requireLayout: z.boolean().default(true),
  mutationTools: z.array(z.string()).default([...DEFAULT_MUTATION_TOOLS]),
  pathArgument: z.string().default(DEFAULT_PATH_ARGUMENT),
})

/** Cordis plugin name used by loader diagnostics. */
export const name = 'wiki-fs-policy'
/** Services required before the listener can resolve and contain targets. */
export const inject = ['tools', 'fs']

/**
 * Resolve the directory that contains raw/ and wiki/.
 * @param wikiRoot - Config.wikiRoot after schemastery defaults (never undefined).
 * @param sessionCwd - `exec.agent.session.header.cwd`; required when `wikiRoot` is relative.
 * @returns an absolute path used as `cwd` for later `ctx.fs.resolve` of rawRelPath/wikiRelPath.
 */
export function resolveWikiRoot(wikiRoot: string, sessionCwd: string | undefined): string {
  if (isAbsolute(wikiRoot)) return wikiRoot
  if (sessionCwd === undefined || sessionCwd.trim() === '') {
    throw new Error(`${DENY_PREFIX} session has no cwd; cannot resolve relative wikiRoot "${wikiRoot}"`)
  }
  return resolvePath(sessionCwd, wikiRoot)
}

/**
 * Register the `tools/pre-execute` deny for mutations under `raw/`.
 * @param ctx - context exposing `ctx.tools` and `ctx.fs`.
 * @param config - validated Config with defaults filled.
 */
export async function apply(ctx: Context, config: Config): Promise<void> {
  const resolved = validateConfig(config)
  if (isAbsolute(resolved.wikiRoot)) await assertAbsoluteWikiRoot(ctx, resolved.wikiRoot)
  const mutationTools = new Set(resolved.mutationTools)

  ctx.on('tools/pre-execute', async (exec, next): Promise<PreToolDecision> => {
    if (!mutationTools.has(exec.name)) return next()
    let decision: 'allow' | PreToolDecision
    try {
      decision = await decide(ctx, resolved, exec)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (message.startsWith(DENY_PREFIX)) return deny(message.slice(DENY_PREFIX.length).trim())
      return deny(`resolve failed: ${message}`)
    }
    return decision === 'allow' ? next() : decision
  })
}

function deny(detail: string): PreToolDecision {
  return { kind: 'deny', reason: `${DENY_PREFIX} ${detail}` }
}

interface ResolvedConfig {
  wikiRoot: string
  rawRelPath: string
  wikiRelPath: string
  requireLayout: boolean
  mutationTools: string[]
  pathArgument: string
}

function validateConfig(config: Config): ResolvedConfig {
  const rawRelPath = requiredRel(config.rawRelPath ?? DEFAULT_RAW, 'rawRelPath')
  const wikiRelPath = requiredRel(config.wikiRelPath ?? DEFAULT_WIKI, 'wikiRelPath')
  const pathArgument = requiredName(config.pathArgument ?? DEFAULT_PATH_ARGUMENT, 'pathArgument')
  if (isRelPrefix(rawRelPath, wikiRelPath) || isRelPrefix(wikiRelPath, rawRelPath)) {
    throw new Error(`${DENY_PREFIX} rawRelPath and wikiRelPath must not nest`)
  }
  const mutationTools = config.mutationTools ?? [...DEFAULT_MUTATION_TOOLS]
  if (mutationTools.length === 0 || mutationTools.some(tool => tool.trim() === '')) {
    throw new Error(`${DENY_PREFIX} mutationTools must be a non-empty list of non-empty names`)
  }
  return {
    wikiRoot: requiredWikiRoot(config.wikiRoot ?? DEFAULT_WIKI_ROOT),
    rawRelPath,
    wikiRelPath,
    requireLayout: config.requireLayout !== false,
    mutationTools,
    pathArgument,
  }
}

function requiredName(value: string, field: string): string {
  const trimmed = value.trim()
  if (trimmed === '') {
    throw new Error(`${DENY_PREFIX} ${field} must be a non-empty name`)
  }
  return trimmed
}

function requiredWikiRoot(wikiRoot: string): string {
  const trimmed = wikiRoot.trim()
  if (trimmed === '') {
    throw new Error(`${DENY_PREFIX} wikiRoot must be a non-empty path`)
  }
  if (!isAbsolute(trimmed) && forbiddenRel(trimmed)) {
    throw new Error(`${DENY_PREFIX} relative wikiRoot must not contain ".."`)
  }
  return trimmed
}

function requiredRel(value: string, field: string): string {
  const trimmed = value.trim()
  if (trimmed === '') {
    throw new Error(`${DENY_PREFIX} ${field} must be a non-empty relative path`)
  }
  if (forbiddenRel(trimmed)) {
    throw new Error(`${DENY_PREFIX} ${field} must not be absolute or contain ".."`)
  }
  return trimmed
}

function forbiddenRel(rel: string): boolean {
  if (isAbsolute(rel)) return true
  return rel.split(/[\\/]+/).includes('..')
}

function isRelPrefix(parent: string, child: string): boolean {
  const parentSegs = parent.split(/[\\/]+/).filter(Boolean)
  const childSegs = child.split(/[\\/]+/).filter(Boolean)
  return parentSegs.length > 0
    && parentSegs.length <= childSegs.length
    && parentSegs.every((seg, i) => seg === childSegs[i])
}

async function assertAbsoluteWikiRoot(ctx: Context, wikiRoot: string): Promise<void> {
  try {
    const root = await ctx.fs.resolve(wikiRoot)
    if ((await ctx.fs.stat(root))?.type !== 'directory') {
      throw new Error(`${DENY_PREFIX} wikiRoot "${wikiRoot}" is missing or not a directory`)
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith(DENY_PREFIX)) throw error
    throw new Error(`${DENY_PREFIX} wikiRoot "${wikiRoot}" is missing or not a directory`)
  }
}

async function decide(
  ctx: Context,
  config: ResolvedConfig,
  exec: ToolExecution,
): Promise<'allow' | PreToolDecision> {
  const rawPath = readPathArgument(exec, config.pathArgument)
  if (rawPath === undefined) {
    return deny(`${exec.name} is missing a non-empty string "${config.pathArgument}"`)
  }
  const cwd = exec.agent?.session.header.cwd
  const rootBase = resolveWikiRoot(config.wikiRoot, cwd)
  const rawRoot = await ctx.fs.resolve(config.rawRelPath, { cwd: rootBase, signal: exec.signal })
  const wikiRoot = await ctx.fs.resolve(config.wikiRelPath, { cwd: rootBase, signal: exec.signal })
  if (config.requireLayout) {
    const rawInfo = await ctx.fs.stat(rawRoot)
    const wikiInfo = await ctx.fs.stat(wikiRoot)
    if (rawInfo?.type !== 'directory' || wikiInfo?.type !== 'directory') {
      return deny(
        `required layout missing under ${rootBase} (need directories "${config.rawRelPath}" and "${config.wikiRelPath}")`,
      )
    }
  }
  const targetCwd = cwd === undefined || cwd.trim() === '' ? undefined : cwd
  const target = await ctx.fs.resolve(
    rawPath,
    targetCwd === undefined ? { signal: exec.signal } : { cwd: targetCwd, signal: exec.signal },
  )
  if (ctx.fs.contains(rawRoot, target)) {
    return deny(
      `"${target.displayPath}" is inside immutable ${config.rawRelPath}/; write sources on disk yourself, then ask to ingest`,
    )
  }
  return 'allow'
}

function readPathArgument(exec: ToolExecution, pathArgument: string): string | undefined {
  if (exec.arguments === null || typeof exec.arguments !== 'object' || Array.isArray(exec.arguments)) {
    return undefined
  }
  const value = (exec.arguments as Record<string, unknown>)[pathArgument]
  if (typeof value !== 'string' || value.trim() === '') return undefined
  return value
}
