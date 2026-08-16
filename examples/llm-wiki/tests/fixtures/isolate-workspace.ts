import { cp, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const seedWorkspaceDir = fileURLToPath(new URL('../../workspace/', import.meta.url))

/**
 * Copy the in-repo seed into an existing empty directory and add a `.git` sentinel
 * so skill-filesystem discovery stops here.
 * @param dir - destination created by the snapshot harness (already empty).
 */
export async function isolateWikiWorkspace(dir: string): Promise<void> {
  await cp(seedWorkspaceDir, dir, { recursive: true })
  await mkdir(join(dir, '.git'), { recursive: true })
}

export { seedWorkspaceDir }
