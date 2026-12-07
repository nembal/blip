// Release checks: the committed dist/ is what a fresh build produces, the repo
// carries no third-party game names, and every package export resolves.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const sh = (cmd) => execSync(cmd, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] }).toString()

test('committed dist matches a fresh build', () => {
  sh('npm run build')
  // --ignored too: a built file that .gitignore hides would never be committed.
  assert.equal(sh('git status --porcelain --ignored --untracked-files=all dist'), '')
  // and nothing under dist/ is ignored, so a newly built file cannot be left out.
  const ignored = readFileSync(new URL('../.gitignore', import.meta.url), 'utf8').split('\n').filter((l) => /^\/?dist\b/.test(l.trim()))
  assert.deepEqual(ignored, [])
})

test('forbidden names appear nowhere in tracked files', () => {
  // -I skips binary files: compressed media can hold those letters by chance.
  const hits = sh("git grep -n -I -i -E 'gta|leonida|rockstar|mapgenie' -- . ':!test/package.test.mjs' || true")
  assert.equal(hits, '')
})

test('every export path in package.json exists', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const targets = Object.entries(pkg.exports)
  assert.ok(targets.length > 0)
  for (const [key, entry] of targets) {
    const target = typeof entry === 'string' ? entry : entry.default
    // "./dist/*" maps a directory: check the directory and one real file under it.
    const path = target.includes('*') ? target.slice(0, target.indexOf('*')) : target
    assert.ok(statSync(new URL(`../${path}`, import.meta.url)), `${key} -> ${target}`)
    if (target.includes('*')) assert.ok(statSync(new URL('../dist/blip-day.json', import.meta.url)).isFile())
  }
  assert.equal(pkg.version, '6.0.0')
})

test('the files list ships everything a git or npm install needs', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  for (const f of ['src', 'dist', 'LICENSE', 'NOTICE.md', 'README.md']) {
    assert.ok(pkg.files.includes(f), `files lists ${f}`)
    assert.ok(statSync(new URL(`../${f}`, import.meta.url)), `${f} exists`)
  }
})

test('every JavaScript export has a types condition pointing at a .d.ts that exists', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const js = Object.entries(pkg.exports).filter(([, e]) => (typeof e === 'string' ? e : e.default).endsWith('.mjs'))
  assert.deepEqual(js.map(([k]) => k), ['.', './overlays', './player-marker', './interact', './details', './sketch'])
  for (const [key, entry] of js) {
    assert.equal(typeof entry, 'object', `${key} uses conditions`)
    assert.equal(Object.keys(entry)[0], 'types', `${key}: types comes first`)
    assert.equal(entry.types, entry.default.replace(/\.mjs$/, '.d.ts'))
    assert.ok(statSync(new URL(`../${entry.types}`, import.meta.url)).size > 0, entry.types)
  }
  assert.equal(pkg.types, pkg.exports['.'].types)
})

test('the Palette type lists every PALETTE_KEYS key', async () => {
  const { PALETTE_KEYS } = await import('../src/index.mjs')
  const dts = readFileSync(new URL('../src/index.d.ts', import.meta.url), 'utf8')
  const body = dts.match(/export interface Palette \{([\s\S]*?)\n\}/)[1]
  const keys = [...body.matchAll(/^\s*(\w+)\??: string/gm)].map((m) => m[1])
  assert.deepEqual(keys, PALETTE_KEYS)
})

test('npm test runs the test files one at a time (the build test rewrites dist/)', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.match(pkg.scripts.test, /--test-concurrency=1/)
  assert.doesNotMatch(pkg.scripts.test, /\btest\/?$/, "bare test/ directory is not accepted by Node 22")
  assert.match(pkg.scripts.demo, /localhost|127\.0\.0\.1/)
  assert.match(pkg.scripts.demo, /serve@\d+/)
})
