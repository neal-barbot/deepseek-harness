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

function emitWrite(path: string, content: string): StreamChunk[] {
  const args = JSON.stringify({ file_path: path, content })
  return [
    { type: 'block-start', index: 0, blockType: 'tool-call' },
    { type: 'tool-call-delta', index: 0, id: CallId('wiki-write'), name: 'write', argumentsDelta: args },
    {
      type: 'block-end',
      index: 0,
      block: { type: 'tool-call', id: CallId('wiki-write'), name: 'write', arguments: args },
    },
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

/** Keyless wiki adapter: scripted write-deny, write-allow, or idle catalog. */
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
    const toolResult = options.messages.at(-1)?.content.find(block => block.type === 'tool-result')
    if (toolResult !== undefined) {
      const failed = toolResult.isError === true
      yield* emitText(failed ? 'Write denied.' : 'Write completed.')
      return
    }

    const scenario = process.env.DSH_WIKI_SCENARIO ?? lastUserText(options)
    if (scenario === 'raw-write-denied' || scenario.includes('raw/sample-article.md')) {
      yield* emitWrite('raw/sample-article.md', 'hacked\n')
      return
    }
    if (scenario === 'wiki-write-allowed' || scenario.includes('wiki/sources/probe.md')) {
      yield* emitWrite('wiki/sources/probe.md', 'probe\n')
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
