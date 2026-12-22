import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, createEntity, nextId } from '../src/world.js'
import { GROUND_Y, PLAYER } from '../src/config.js'

test('createWorld 는 world 의 모든 필드를 기본값으로 돌려준다', () => {
  assert.deepEqual(createWorld(), {
    time: 0,
    status: 'title',
    player: null,
    enemies: [],
    projectiles: [],
    events: [],
    score: 0,
    lives: PLAYER.lives,
    cameraX: 0,
    bossSpawned: false,
  })
})

test('createWorld 는 부를 때마다 배열을 새로 만든다', () => {
  const a = createWorld(), b = createWorld()
  a.enemies.push({}); a.projectiles.push({}); a.events.push({})
  assert.deepEqual([b.enemies, b.projectiles, b.events], [[], [], []])
})

test('createEntity 는 entity 의 모든 필드를 기본값으로 채운다', () => {
  const e = createEntity({ kind: 'grunt' })
  assert.equal(typeof e.id, 'number')
  const { id, ...rest } = e
  assert.deepEqual(rest, {
    kind: 'grunt',
    x: 0, y: GROUND_Y, vx: 0, vy: 0, w: 0, h: 0,
    facing: 1, hp: 0, maxHp: 0,
    state: 'idle', stateTime: 0,
    attack: null, invuln: 0, dead: false,
  })
})

test('createEntity 는 넘긴 값을 기본값보다 앞세운다', () => {
  const e = createEntity({ kind: 'boss', id: 'b1', x: 2900, facing: -1, hp: 300, maxHp: 400, state: 'walk', w: 48, h: 80 })
  assert.equal(e.id, 'b1')
  assert.equal(e.x, 2900)
  assert.equal(e.facing, -1)
  assert.equal(e.hp, 300)
  assert.equal(e.maxHp, 400)
  assert.equal(e.state, 'walk')
  assert.deepEqual([e.w, e.h], [48, 80])
})

test('createEntity 는 maxHp 를 주지 않으면 hp 와 같게 둔다', () => {
  assert.equal(createEntity({ kind: 'grunt', hp: 30 }).maxHp, 30)
})

test('createEntity 는 엔티티마다 다른 id 를 붙인다', () => {
  const ids = new Set(Array.from({ length: 50 }, () => createEntity({ kind: 'grunt' }).id))
  assert.equal(ids.size, 50)
})

test('createEntity 는 규격 밖의 kind·state·facing 을 거부한다', () => {
  assert.throws(() => createEntity({}), TypeError)
  assert.throws(() => createEntity({ kind: 'dragon' }), TypeError)
  assert.throws(() => createEntity({ kind: 'grunt', state: 'fly' }), TypeError)
  assert.throws(() => createEntity({ kind: 'grunt', facing: 0 }), TypeError)
})

test('createEntity 는 규격에 없는 필드를 받지 않는다', () => {
  assert.throws(() => createEntity({ kind: 'grunt', speed: 70 }), TypeError)
})

test('nextId 는 겹치지 않는 양의 정수를 늘려 가며 돌려준다', () => {
  const a = nextId(), b = nextId()
  assert.ok(Number.isInteger(a) && a > 0)
  assert.ok(b > a)
})

test('브라우저 전용 객체 없이 Node 에서 불러온다', () => {
  assert.equal(typeof globalThis.window, 'undefined')
  assert.equal(typeof globalThis.document, 'undefined')
  assert.equal(typeof createWorld, 'function')
})
