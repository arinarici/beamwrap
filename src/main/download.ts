import { createHash } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import { dirname } from 'node:path'
import { once } from 'node:events'
import { net } from 'electron'

/** Downloads to a file that only appears once it is complete and, where the checksum is known, undamaged. */
export async function download(url: string, target: string, sha256: string | undefined, onBytes: (count: number) => void): Promise<void> {
  const partial = `${target}.part`
  await mkdir(dirname(target), { recursive: true })
  const response = await net.fetch(url)
  if (!response.ok || !response.body) throw new Error(`Server answered ${response.status}`)
  const hash = createHash('sha256')
  const out = createWriteStream(partial)
  try {
    const failed = once(out, 'error').then(([e]) => Promise.reject(e))
    failed.catch(() => {})
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      hash.update(chunk)
      if (!out.write(chunk)) await Promise.race([once(out, 'drain'), failed])
      onBytes(chunk.length)
    }
    out.end()
    await Promise.race([once(out, 'close'), failed])
    if (sha256 && hash.digest('hex') !== sha256) throw new Error('The download was damaged')
    await rename(partial, target)
  } finally {
    out.destroy()
    await rm(partial, { force: true })
  }
}
