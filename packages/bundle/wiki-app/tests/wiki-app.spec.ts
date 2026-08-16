/**
 * The bundle's substance is its patch file: the `dsh.bundle.patch` manifest
 * field must name a real, parseable patch list.
 */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as yaml from 'js-yaml'
import { entryListSchema } from '@deepseek-ai/cordis-plugin-include'
import * as WikiApp from '@deepseek-ai/dsh-wiki-app'

describe('dsh-wiki-app bundle', () => {
  it('has no default export', () => {
    expect('default' in WikiApp).toBe(false)
  })

  it('locks thinking off and the Wiki roster without a user-preset root', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const manifest = JSON.parse(
      readFileSync(resolve(root, 'package.json'), 'utf8'),
    ) as { dsh?: { bundle?: { patch?: string } } }
    expect(manifest.dsh?.bundle?.patch).toBe('./cordis.patch.yml')
    const parsed = yaml.load(
      readFileSync(resolve(root, manifest.dsh!.bundle!.patch!), 'utf8'),
      { schema: entryListSchema },
    )
    expect(Array.isArray(parsed)).toBe(true)
    const rows = parsed as Array<{
      id?: string
      config?: { thinking?: string; default?: string; includeUserRoot?: boolean }
    }>
    expect(rows.find(row => row.id === 'llm-deepseek')?.config).toEqual({ thinking: 'disabled' })
    expect(rows.find(row => row.id === 'agent-presets')?.config).toEqual({
      default: 'wiki',
      includeUserRoot: false,
    })
  })
})
