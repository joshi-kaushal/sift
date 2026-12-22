// Build an upload directory from reviewed Git objects, never the live working tree.
import { execFileSync } from 'node:child_process'
import console from 'node:console'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, URL } from 'node:url'

const cwd = fileURLToPath(new URL('../', import.meta.url))
const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
const revision = git('rev-parse', '--verify', 'HEAD')
const inputs = [
  'railway.json',
  'infrastructure/docker/Dockerfile',
  '.dockerignore',
  'package.json',
  'package-lock.json',
  'tsconfig.build.json',
  'LICENSE',
  'apps',
  'packages',
]
if (git('status', '--porcelain', '--', ...inputs))
  throw Error('Commit or review pending build changes before packaging.')
const tree = git('ls-tree', '-r', revision, '--', ...inputs)
const files = tree.split('\n').map((line) => {
  const [entry, path] = line.split('\t')
  if (!entry.startsWith('100644 blob ') || !path) throw Error('Unexpected Git entry')
  if (
    !inputs.includes(path) &&
    !/^(apps\/(api|web)|packages\/(shared|whatsapp-adapter))\/(package\.json|tsconfig\.json|src\/[\w-]+\.(ts|tsx|css))$/.test(
      path,
    ) &&
    !/^apps\/web\/(index\.html|vite\.config\.ts|public\/[\w-]+\.(png|jpg|svg|webmanifest|js))$/.test(
      path,
    )
  )
    throw Error('Review unexpected file before including it in Railway builds')
  return path
})
const root = join(cwd, '.local', 'builds')
mkdirSync(root, { recursive: true })
const output = mkdtempSync(join(root, 'sift-' + revision.slice(0, 10) + '-'))
const archive = output + '.zip'
git('archive', '--format=zip', '--output', archive, revision, '--', ...files)
const input = execFileSync('git', ['archive', '--format=tar', revision, '--', ...files], {
  cwd,
  maxBuffer: 32 * 1024 * 1024,
})
execFileSync('tar', ['-xf', '-', '-C', output], { cwd, input })
console.log('Packaged', files.length, 'tracked files from', revision.slice(0, 10))
console.log(output)
