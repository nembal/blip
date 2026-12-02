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
  const hits = sh("git grep -n -i -E 'gta|leonida|rockstar|mapgenie' -- . ':!docs' ':!test/package.test.mjs' || true")
  assert.equal(hits, '')
})

test('every export path in package.json exists', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const targets = Object.entries(pkg.exports)
  assert.ok(targets.length > 0)
  for (const [key, target] of targets) {
    // "./dist/*" maps a directory: check the directory and one real file under it.
    const path = target.includes('*') ? target.slice(0, target.indexOf('*')) : target
    assert.ok(statSync(new URL(`../${path}`, import.meta.url)), `${key} -> ${target}`)
    if (target.includes('*')) assert.ok(statSync(new URL('../dist/blip-day.json', import.meta.url)).isFile())
  }
  assert.equal(pkg.version, '0.2.0')
})

test('the files list ships everything a git or npm install needs', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  for (const f of ['src', 'dist', 'LICENSE', 'NOTICE.md', 'README.md']) {
    assert.ok(pkg.files.includes(f), `files lists ${f}`)
    assert.ok(statSync(new URL(`../${f}`, import.meta.url)), `${f} exists`)
  }
})
