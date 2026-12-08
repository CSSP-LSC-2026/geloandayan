// Optional Linux browser runner for network-restricted workspaces. The browser
// comes from npm, so no external browser CDN download is needed.
import { spawnSync, execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { brotliDecompressSync } from 'node:zlib'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import chromium from '@sparticuz/chromium'

if (process.platform !== 'linux' || process.arch !== 'x64') {
  console.error(
    'The portable runner needs Linux x64. Elsewhere, run: npx playwright install chromium && npm run test:e2e',
  )
  process.exit(1)
}
const require = createRequire(import.meta.url)
const root = join(require.resolve('@sparticuz/chromium'), '../..')
const temp = mkdtempSync(join(tmpdir(), 'scrapbook-browser-'))
try {
  const archive = brotliDecompressSync(await readFile(join(root, 'bin/al2023.tar.br')))
  const archivePath = join(temp, 'libraries.tar')
  writeFileSync(archivePath, archive)
  execFileSync('tar', ['xf', archivePath, '-C', temp])
  const executablePath = await chromium.executablePath()
  const result = spawnSync(
    process.execPath,
    [require.resolve('@playwright/test/cli'), 'test', ...process.argv.slice(2)],
    {
      stdio: 'inherit',
      env: {
        ...process.env,
        PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH: executablePath,
        LD_LIBRARY_PATH: `${join(temp, 'lib')}${process.env.LD_LIBRARY_PATH ? `:${process.env.LD_LIBRARY_PATH}` : ''}`,
      },
    },
  )
  process.exitCode = result.status ?? 1
} finally {
  rmSync(temp, { recursive: true, force: true })
}
