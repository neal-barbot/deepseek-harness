import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const presetDir = fileURLToPath(new URL('../preset/wiki/', import.meta.url))

describe('the copyable Wiki preset text', () => {
  it('names wiki-fs-policy and omits shell and the string-replace editor', async () => {
    const composition = await readFile(join(presetDir, 'agent.cordis.yml'), 'utf8')
    const meta = await readFile(join(presetDir, 'preset.yml'), 'utf8')
    expect(meta).toContain('name: Wiki')
    expect(composition).toContain('@deepseek-ai/dsh-wiki-fs-policy')
    expect(composition).not.toContain('@deepseek-ai/dsh-tool-bash')
    expect(composition).not.toContain('@deepseek-ai/dsh-tool-pwsh')
    expect(composition).not.toContain('@deepseek-ai/dsh-tool-str-replace-editor')
  })
})
