import { constants, cpSync, existsSync } from 'node:fs'
import { join } from 'node:path'

/** What the app was called up to version 0.8.9, and so the folder it kept its files in. */
export const OLD_NAME = 'Projection Mapper'

const KEPT = ['autosave.pmap', 'effects.json', 'models']

/** Takes over the files from under the old name, once. The old folder stays as it is. */
export function adoptOldFiles(from: string, to: string): void {
  if (KEPT.some((name) => existsSync(join(to, name)))) return
  for (const name of KEPT.filter((name) => existsSync(join(from, name)))) {
    try {
      cpSync(join(from, name), join(to, name), { recursive: true, mode: constants.COPYFILE_FICLONE })
    } catch (e) {
      console.warn(`${name} could not be taken over`, e)
    }
  }
}
