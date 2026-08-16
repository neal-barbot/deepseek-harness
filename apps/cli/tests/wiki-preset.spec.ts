import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const wikiPresetDir = fileURLToPath(new URL('../config/wiki-presets/wiki/', import.meta.url))

describe('the shipped Wiki system preset', () => {
  it('names wiki-fs-policy and omits shell tools', async () => {
    const composition = await readFile(join(wikiPresetDir, 'agent.cordis.yml'), 'utf8')
    const meta = await readFile(join(wikiPresetDir, 'preset.yml'), 'utf8')
    expect(meta).toContain('name: Wiki')
    expect(composition).toContain('@deepseek-ai/dsh-wiki-fs-policy')
    expect(composition).not.toContain('@deepseek-ai/dsh-tool-bash')
    expect(composition).not.toContain('@deepseek-ai/dsh-tool-pwsh')
    expect(composition).not.toContain('@deepseek-ai/dsh-tool-str-replace-editor')
  })
})
