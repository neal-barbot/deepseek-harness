import type { Context } from '@deepseek-ai/cordis'
import {
  CallId,
  LlmAdapter,
  ReasoningEffortId,
  type GenerateOptions,
  type LlmResolvedModelInfo,
  type StreamChunk,
} from '@deepseek-ai/dsh-llm'

const OFF = ReasoningEffortId('off')

const INGEST_INDEX = `---
title: Wiki index
type: index
created: 2026-08-16
updated: 2026-08-16
sources:
  - raw/sample-article.md
tags: []
---

# Index

## sources

- [[sources/sample-article]] — NS800RT7P65 notes from the sample article

## entities

## concepts

## syntheses
`

const INGEST_SOURCE = `---
title: Sample Article
type: source
created: 2026-08-15
updated: 2026-08-15
sources:
  - raw/sample-article.md
tags: [mcu]
---

# Sample Article

The NS800RT7P65 is a 32-bit microcontroller with a 3.3 V I/O rail.
`

const LINT_REPORT = `## Missing index entries

None.

## Broken wikilinks

None.

## Orphans

None.

## Log prefix

ok

## Missing sources

None.

## Suggested next questions

What is the GPIO0 sink limit at 3.3 V?
`

function lastUserText(options: GenerateOptions): string {
  for (let index = options.messages.length - 1; index >= 0; index -= 1) {
    const message = options.messages[index]
    if (message?.role !== 'user') continue
    return message.content
      .filter(block => block.type === 'text')
      .map(block => block.text)
      .join('')
  }
  return ''
}

function toolResultCount(options: GenerateOptions): number {
  let count = 0
  for (const message of options.messages) {
    for (const block of message.content) {
      if (block.type === 'tool-result') count += 1
    }
  }
  return count
}

function emitTool(step: number, name: string, args: Record<string, unknown>): StreamChunk[] {
  const encoded = JSON.stringify(args)
  const id = CallId(`wiki-${name}-${String(step)}`)
  return [
    { type: 'block-start', index: 0, blockType: 'tool-call' },
    { type: 'tool-call-delta', index: 0, id, name, argumentsDelta: encoded },
    { type: 'block-end', index: 0, block: { type: 'tool-call', id, name, arguments: encoded } },
    { type: 'usage', usage: { inputTokens: 8, outputTokens: 4 } },
    { type: 'finish', reason: { kind: 'tool-calls' } },
  ]
}

function emitText(text: string): StreamChunk[] {
  return [
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text },
    { type: 'block-end', index: 0, block: { type: 'text', text } },
    { type: 'usage', usage: { inputTokens: 6, outputTokens: 3 } },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
}

function resolveScenario(options: GenerateOptions): string {
  return process.env.DSH_WIKI_SCENARIO ?? lastUserText(options)
}

function ingestChunks(step: number): StreamChunk[] {
  switch (step) {
    case 0:
      return emitTool(step, 'skill', { name: 'llm-wiki' })
    case 1:
      return emitTool(step, 'read', { file_path: 'raw/sample-article.md' })
    case 2:
      return emitTool(step, 'write', { file_path: 'wiki/sources/sample-article.md', content: INGEST_SOURCE })
    case 3:
      return emitTool(step, 'read', { file_path: 'wiki/index.md' })
    case 4:
      return emitTool(step, 'write', { file_path: 'wiki/index.md', content: INGEST_INDEX })
    case 5:
      return emitTool(step, 'read', { file_path: 'wiki/log.md' })
    case 6:
      return emitTool(step, 'edit', {
        file_path: 'wiki/log.md',
        old_string: '# Log\n',
        new_string: '# Log\n\n## [2026-08-15] ingest | Sample Article\n',
      })
    default:
      return emitText('Ingest completed.')
  }
}

function queryChunks(step: number): StreamChunk[] {
  switch (step) {
    case 0:
      return emitTool(step, 'skill', { name: 'llm-wiki' })
    case 1:
      return emitTool(step, 'read', { file_path: 'wiki/index.md' })
    case 2:
      return emitTool(step, 'read', { file_path: 'wiki/log.md' })
    default:
      return emitText('The sample article describes the NS800RT7P65. See [[sources/sample-article]].')
  }
}

function lintChunks(step: number): StreamChunk[] {
  switch (step) {
    case 0:
      return emitTool(step, 'skill', { name: 'llm-wiki' })
    case 1:
      return emitTool(step, 'glob', { pattern: 'wiki/**/*.md' })
    case 2:
      return emitTool(step, 'grep', { pattern: '^## \\[', path: 'wiki' })
    default:
      return emitText(LINT_REPORT)
  }
}

/** Keyless wiki adapter: scripted deny/allow/catalog plus ingest/query/lint loops. */
class WikiScriptedAdapter extends LlmAdapter {
  override async resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    return {
      provider,
      id: model,
      name: model,
      reasoning: { efforts: [{ id: OFF, name: 'Off' }], defaultEffort: OFF },
    }
  }

  async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    const scenario = resolveScenario(options)
    const step = toolResultCount(options)

    if (scenario === 'ingest-loop' || scenario.toLowerCase().includes('ingest')) {
      yield* ingestChunks(step)
      return
    }
    if (scenario === 'query-loop' || scenario.toLowerCase().includes('what does the wiki say')) {
      yield* queryChunks(step)
      return
    }
    if (scenario === 'lint-loop' || scenario.toLowerCase().includes('lint the wiki')) {
      yield* lintChunks(step)
      return
    }

    const toolResult = options.messages.at(-1)?.content.find(block => block.type === 'tool-result')
    if (toolResult !== undefined) {
      yield* emitText(toolResult.isError === true ? 'Write denied.' : 'Write completed.')
      return
    }
    if (scenario === 'raw-write-denied' || scenario.includes('raw/sample-article.md')) {
      yield* emitTool(0, 'write', { file_path: 'raw/sample-article.md', content: 'hacked\n' })
      return
    }
    if (scenario === 'wiki-write-allowed' || scenario.includes('wiki/sources/probe.md')) {
      yield* emitTool(0, 'write', { file_path: 'wiki/sources/probe.md', content: 'probe\n' })
      return
    }
    yield* emitText('Skill catalog is in context.')
  }
}

export const name = 'wiki-scripted-llm'
export const inject = ['llm']

/**
 * Register the scripted adapter on the live spine route so agent-spine is not patched.
 * @param ctx - context exposing `ctx.llm`.
 */
export function apply(ctx: Context): void {
  ctx.llm.registerAdapter(['deepseek-official'], new WikiScriptedAdapter())
}
