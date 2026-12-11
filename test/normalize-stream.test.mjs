import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'toolcall-id-guard-'))

const { apply, normalizeStream, synthesizeToolCallId } = await import('../index.js')

const collect = async (stream) => {
  const out = []
  for await (const chunk of stream) out.push(chunk)
  return out
}

test('synthesizes one id shared by deltas and the closing block', async () => {
  const fixes = []
  const source = [
    { type: 'tool-call-delta', index: 0, id: '', name: 'search', arguments: '{"q"' },
    { type: 'tool-call-delta', index: 0, id: '', arguments: ':"x"}' },
    { type: 'block-end', index: 0, block: { type: 'tool-call', id: '', name: 'search' } },
  ]
  const out = await collect(normalizeStream(source, { seed: 'seed', onFix: (info) => fixes.push(info) }))
  const id = out[0].id
  assert.match(id, /^call_[0-9a-f]{24}$/)
  assert.equal(out[1].id, id)
  assert.equal(out[2].block.id, id)
  assert.equal(fixes.length, 2)
  assert.equal(source[0].id, '')
  assert.equal(source[2].block.id, '')
})

test('keeps a real provider id and reuses it for the closing block', async () => {
  const fixes = []
  const source = [
    { type: 'tool-call-delta', index: 3, id: 'call_real', name: 'read', arguments: '{}' },
    { type: 'block-end', index: 3, block: { type: 'tool-call', id: '', name: 'read' } },
  ]
  const out = await collect(normalizeStream(source, { seed: 'seed', onFix: (info) => fixes.push(info) }))
  assert.equal(out[0].id, 'call_real')
  assert.equal(out[1].block.id, 'call_real')
  assert.equal(fixes.length, 1)
})

test('gives separate blocks separate ids', async () => {
  const source = [
    { type: 'tool-call-delta', index: 0, id: '', name: 'a', arguments: '{}' },
    { type: 'tool-call-delta', index: 1, id: '', name: 'b', arguments: '{}' },
  ]
  const out = await collect(normalizeStream(source, { seed: 'same-seed' }))
  assert.notEqual(out[0].id, out[1].id)
})

test('passes through non-tool-call chunks untouched', async () => {
  const source = [{ type: 'text-delta', text: 'hi' }, null, 'raw']
  const out = await collect(normalizeStream(source, { seed: 'seed' }))
  assert.deepEqual(out, source)
})

test('synthesizeToolCallId is deterministic per seed and index', () => {
  assert.equal(synthesizeToolCallId('s', 1), synthesizeToolCallId('s', 1))
  assert.notEqual(synthesizeToolCallId('s', 1), synthesizeToolCallId('s', 2))
})

test('apply registers a global llm/stream waterfall and reports mounted', async () => {
  const registered = []
  apply({
    on(event, handler, options) {
      registered.push({ event, handler, options })
    },
    logger: { info() {} },
  })
  assert.equal(registered.length, 1)
  assert.equal(registered[0].event, 'llm/stream')
  assert.deepEqual(registered[0].options, { global: true })
})
