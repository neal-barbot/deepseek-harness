import { cp, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const seedWorkspaceDir = fileURLToPath(new URL('../../workspace/', import.meta.url))

/**
 * Copy the in-repo seed into an existing empty directory and give it its own git root.
 * @param dir - destination created by the snapshot harness (already empty).
 */
export async function isolateWikiWorkspace(dir: string): Promise<void> {
  await cp(seedWorkspaceDir, dir, { recursive: true })
  await mkdir(join(dir, '.git'), { recursive: true })
}

export { seedWorkspaceDir }
