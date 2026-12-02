import test from 'node:test'
import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import { createStyle } from '../src/index.mjs'

test('every font stack the style uses has glyphs for Latin ranges', () => {
  const stacks = new Set(createStyle().layers.flatMap((l) => l.layout?.['text-font'] ?? []))
  assert.deepEqual([...stacks].sort(), ['Nunito Black', 'Nunito Bold', 'Nunito Bold Italic'])
  for (const s of stacks) for (const r of ['0-255', '256-511', '8192-8447'])
    assert.ok(statSync(`dist/fonts/${s}/${r}.pbf`).size > 0, `${s} ${r}`)
})

test('label fields use name:en / name:latin only (no local-script fallback)', () => {
  const fields = createStyle().layers.filter((l) => l.layout?.['text-field']).map((l) => JSON.stringify(l.layout['text-field']))
  assert.ok(fields.length > 0)
  for (const f of fields) {
    assert.ok(!f.includes('"name_en"'), f)
    assert.ok(!f.includes('"name"'), f)
    assert.ok(f.includes('name:en') && f.includes('name:latin'), f)
  }
})

test('the OFL licence ships beside the glyphs', () => {
  assert.ok(statSync('dist/fonts/OFL.txt').size > 0)
})
