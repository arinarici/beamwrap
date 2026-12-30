// Runs the parts at the same time.
import { spawn } from 'node:child_process'

const run = (file) =>
  new Promise((done) => {
    const child = spawn(process.execPath, [`tests/e2e/${file}.mjs`])
    let output = ''
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => (output += d))
    child.on('close', (code) => {
      console.log(`${file}\n${output}`)
      done(code)
    })
  })

const codes = await Promise.all(['mapping', 'content', 'layout', 'surface', 'groups', 'shaders', 'order', 'texture', 'export', 'saving', 'about', 'renamed', 'sound', 'react', 'stretch', 'games'].map(run))
process.exitCode = codes.some(Boolean) ? 1 : 0
