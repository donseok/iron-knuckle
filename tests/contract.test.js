import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as config from '../src/config.js'
import { createWorld, createEntity } from '../src/world.js'

const doc = readFileSync(new URL('../docs/CONTRACT.md', import.meta.url), 'utf8')

/** 「기본 수치」 표의 `| `이름` | 값 |` 줄을 { 이름: 숫자 } 로 읽는다. 값은 정수·소수·음수·a/b 를 받는다 */
function contractValues() {
  const section = doc.split(/^## /m).find(s => s.startsWith('기본 수치'))
  assert.ok(section, 'CONTRACT.md 에 「## 기본 수치」 절이 없다')
  const values = {}
  for (const [, name, raw] of section.matchAll(/^\|\s*`([A-Z_][A-Za-z0-9_.]*)`\s*\|\s*([^|]+?)\s*\|/gm)) {
    const m = /^(-?\d+(?:\.\d+)?)(?:\s*\/\s*(\d+))?$/.exec(raw)
    assert.ok(m, name + ' 의 값을 숫자로 읽을 수 없다: ' + raw)
    values[name] = m[2] ? Number(m[1]) / Number(m[2]) : Number(m[1])
  }
  return values
}

/** config 의 숫자 상수를 PLAYER.hp · ENEMIES.grunt.hp 꼴의 이름으로 편다 */
function configValues() {
  const out = {}
  const walk = (prefix, value) => {
    if (typeof value === 'number') out[prefix] = value
    else if (value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [k, v] of Object.entries(value)) walk(prefix + '.' + k, v)
    }
  }
  for (const [name, value] of Object.entries(config)) walk(name, value)
  return out
}

test('config.js 의 모든 숫자 상수가 CONTRACT.md 표와 같은 값이다', () => {
  assert.deepEqual(contractValues(), configValues())
})

test('CONTRACT.md 가 모듈별 함수 이름과 인자를 적고 있다', () => {
  for (const signature of [
    'createWorld()', 'createEntity(props)', 'nextId()',
    'createPlayer()', 'updatePlayer(world, input, dt)',
    'updateEnemies(world, dt)',
    'resolveCombat(world, dt)',
    'drawWorld(ctx, world)', 'initAudio()', 'playEvents(events)',
  ]) assert.ok(doc.includes('`' + signature + '`'), signature + ' 가 CONTRACT.md 에 없다')
})

test('CONTRACT.md 가 world·entity 의 모든 필드를 적고 있다', () => {
  const fields = [...Object.keys(createWorld()), ...Object.keys(createEntity({ kind: 'player' }))]
  for (const field of new Set(fields)) assert.ok(doc.includes('`' + field + '`'), field + ' 가 CONTRACT.md 에 없다')
})

test('CONTRACT.md 가 열거 값을 모두 적고 있다', () => {
  for (const name of ['KINDS', 'STATES', 'STATUSES', 'EVENT_TYPES']) {
    for (const value of config[name]) assert.ok(doc.includes(value), name + ' 의 ' + value + ' 가 CONTRACT.md 에 없다')
  }
})

test('npm test 는 규격대로 node --test 다(폴더 인자는 Node 21·22 에서 실패한다)', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.scripts.test, 'node --test')
})
