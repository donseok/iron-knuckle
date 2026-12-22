import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveCombat, getBodyBox, boxesOverlap } from '../src/combat.js'
import { createWorld, createEntity, nextId } from '../src/world.js'
import { DT, PLAYER, ENEMIES, SCORE, STATES } from '../src/config.js'

// player.js·enemies.js 를 불러오지 않는다 — 가짜 world 와 손으로 만든 attack·projectile 만 쓴다.

// ── 고정 장면 ────────────────────────────────────────────────
// 플레이어  (100, 300), 28x56 → 몸 {86, 244, 28, 56}, 중앙 (100, 272)
// 앉은 플레이어                → 몸 {86, 264, 28, 36}, 중앙 (100, 282)
// grunt·thrower (140, 300), 30x56 → 몸 {125, 244, 30, 56}, 중앙 (140, 272)
// boss          (140, 300), 48x80 → 몸 {116, 220, 48, 80}, 중앙 (140, 260)
const SIZE = { grunt: { w: 30, h: 56 }, thrower: { w: 30, h: 56 }, boss: { w: 48, h: 80 } }

function makeWorld() {
  const world = createWorld()
  world.status = 'playing'
  return world
}

function addPlayer(world, props = {}) {
  const player = createEntity({ kind: 'player', x: 100, y: 300, w: PLAYER.w, h: PLAYER.h, hp: PLAYER.hp, maxHp: PLAYER.hp, ...props })
  world.player = player
  return player
}

function addEnemy(world, kind, props = {}) {
  const enemy = createEntity({ kind, x: 140, y: 300, ...SIZE[kind], hp: ENEMIES[kind].hp, maxHp: ENEMIES[kind].hp, ...props })
  world.enemies.push(enemy)
  return enemy
}

function makeAttack(box, over = {}) {
  return { id: nextId(), box, damage: 10, knockback: 100, active: true, hitIds: [], ...over }
}

/** 몸 한가운데에 걸치는 10x10 상자 */
function boxInside(entity) {
  return { x: entity.x - 5, y: entity.y - entity.h / 2 - 5, w: 10, h: 10 }
}

function addProjectile(world, over = {}) {
  const projectile = { id: nextId(), x: 90, y: 272, vx: 100, vy: 0, w: 10, h: 10, damage: 6, dead: false, ...over }
  world.projectiles.push(projectile)
  return projectile
}

/** 플레이어를 향해 왼쪽을 보고 몸 한가운데에 활성 공격을 둔 grunt */
function addStriker(world, player, over = {}, attackOver = {}) {
  return addEnemy(world, 'grunt', { facing: -1, attack: makeAttack(boxInside(player), { damage: 8, ...attackOver }), ...over })
}

function step(world, frames = 1) {
  for (let i = 0; i < frames; i++) resolveCombat(world, DT)
}

const types = (world) => world.events.map((e) => e.type)
const countEvents = (world, type) => types(world).filter((t) => t === type).length
const near = (a, b) => Math.abs(a - b) < 1e-9

// ── 순수 함수: boxesOverlap ──────────────────────────────────
test('boxesOverlap — 겹치면 true', () => {
  assert.equal(boxesOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 }), true)
  assert.equal(boxesOverlap({ x: 0, y: 0, w: 20, h: 20 }, { x: 5, y: 5, w: 4, h: 4 }), true)
  assert.equal(boxesOverlap({ x: 5, y: 5, w: 4, h: 4 }, { x: 0, y: 0, w: 20, h: 20 }), true)
  assert.equal(boxesOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 9, y: 0, w: 10, h: 10 }), true)
  assert.equal(boxesOverlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 9, w: 10, h: 10 }), true)
})

test('boxesOverlap — 변이 맞닿기만 하면 false', () => {
  const a = { x: 0, y: 0, w: 10, h: 10 }
  for (const [x, y] of [[10, 0], [-10, 0], [0, 10], [0, -10], [10, 10], [10, -10], [-10, 10], [-10, -10]]) {
    assert.equal(boxesOverlap(a, { x, y, w: 10, h: 10 }), false, `b=(${x}, ${y})`)
  }
})

test('boxesOverlap — 떨어져 있으면 false, 인자 순서와 무관, 입력을 바꾸지 않는다', () => {
  const a = Object.freeze({ x: 0, y: 0, w: 10, h: 10 })
  // 한 축만 떨어진 경우를 축마다 따로 본다(나머지 축은 겹침)
  const apart = [[15, 0], [-15, 0], [0, 15], [0, -15], [30, 30]]
  for (const [x, y] of apart) {
    const b = Object.freeze({ x, y, w: 10, h: 10 })
    assert.equal(boxesOverlap(a, b), false, `b=(${x}, ${y})`)
    assert.equal(boxesOverlap(b, a), false, `역순 b=(${x}, ${y})`)
  }
  const c = Object.freeze({ x: 5, y: 5, w: 10, h: 10 })
  assert.equal(boxesOverlap(a, c), boxesOverlap(c, a))
  assert.deepEqual(a, { x: 0, y: 0, w: 10, h: 10 })
})

// ── 순수 함수: getBodyBox ────────────────────────────────────
test('getBodyBox — 서 있는 엔티티는 발 중앙 기준으로 위쪽에 h 만큼', () => {
  const grunt = createEntity({ kind: 'grunt', x: 140, y: 300, w: 30, h: 56, hp: 30 })
  assert.deepEqual(getBodyBox(grunt), { x: 125, y: 244, w: 30, h: 56 })
  assert.deepEqual(getBodyBox({ ...grunt, y: 250 }), { x: 125, y: 194, w: 30, h: 56 })
  const boss = createEntity({ kind: 'boss', x: 140, y: 300, w: 48, h: 80, hp: 300 })
  assert.deepEqual(getBodyBox(boss), { x: 116, y: 220, w: 48, h: 80 })
})

test('getBodyBox — 앉은 플레이어는 높이 36, 발 위치는 그대로', () => {
  const player = createEntity({ kind: 'player', x: 100, y: 300, w: 28, h: 56, hp: 100, state: 'crouch' })
  const box = getBodyBox(player)
  assert.deepEqual(box, { x: 86, y: 264, w: 28, h: 36 })
  assert.equal(box.y + box.h, 300)
})

test('getBodyBox — 앉지 않은 플레이어와 앉은 적은 높이 56 그대로', () => {
  for (const state of STATES.filter((s) => s !== 'crouch')) {
    const player = createEntity({ kind: 'player', x: 100, y: 300, w: 28, h: 56, hp: 100, state })
    assert.deepEqual(getBodyBox(player), { x: 86, y: 244, w: 28, h: 56 }, 'state=' + state)
  }
  const grunt = createEntity({ kind: 'grunt', x: 140, y: 300, w: 30, h: 56, hp: 30, state: 'crouch' })
  assert.deepEqual(getBodyBox(grunt), { x: 125, y: 244, w: 30, h: 56 })
})

test('getBodyBox — 새 객체를 돌려주고 엔티티를 바꾸지 않는다', () => {
  const player = Object.freeze(createEntity({ kind: 'player', x: 100, y: 300, w: 28, h: 56, hp: 100, state: 'crouch' }))
  const first = getBodyBox(player)
  const second = getBodyBox(player)
  assert.notEqual(first, second)
  assert.deepEqual(first, second)
  assert.equal(player.h, 56)
})

// ── 플레이어 공격 → 적 ───────────────────────────────────────
test('활성 공격이 겹치면 명중한다 — hp 감소, hitIds 기록, hit 이벤트', () => {
  const world = makeWorld()
  const grunt = addEnemy(world, 'grunt')
  const player = addPlayer(world, { attack: makeAttack(boxInside(grunt)) })
  step(world)
  assert.equal(grunt.hp, ENEMIES.grunt.hp - 10)
  assert.deepEqual(player.attack.hitIds, [grunt.id])
  assert.deepEqual(world.events, [{ type: 'hit', x: 140, y: 272 }])
  assert.equal(world.score, 0)
})

test('active 가 false 거나 attack 이 null 이면 맞지 않는다', () => {
  const world = makeWorld()
  const grunt = addEnemy(world, 'grunt')
  const player = addPlayer(world, { attack: makeAttack(boxInside(grunt), { active: false }) })
  step(world, 3)
  assert.equal(grunt.hp, ENEMIES.grunt.hp)
  assert.deepEqual(player.attack.hitIds, [])
  assert.deepEqual(world.events, [])
  assert.equal(world.score, 0)

  player.attack = null
  step(world)
  assert.equal(grunt.hp, ENEMIES.grunt.hp)
  assert.deepEqual(world.events, [])
})

test('공격 상자는 변이 맞닿기만 하면 빗나가고 1px 겹치면 맞는다(적 몸 {125,244,30,56})', () => {
  const cases = [
    ['왼쪽 맞닿음', { x: 105, y: 250, w: 20, h: 10 }, false],
    ['왼쪽 1px', { x: 106, y: 250, w: 20, h: 10 }, true],
    ['위 맞닿음', { x: 130, y: 234, w: 10, h: 10 }, false],
    ['위 1px', { x: 130, y: 234, w: 10, h: 11 }, true],
    ['아래 맞닿음', { x: 130, y: 300, w: 10, h: 10 }, false],
    ['아래 1px', { x: 130, y: 299, w: 10, h: 10 }, true],
    ['오른쪽 맞닿음', { x: 155, y: 250, w: 10, h: 10 }, false],
    ['오른쪽 1px', { x: 154, y: 250, w: 10, h: 10 }, true],
  ]
  for (const [name, box, hit] of cases) {
    const world = makeWorld()
    const grunt = addEnemy(world, 'grunt')
    addPlayer(world, { attack: makeAttack(box) })
    step(world)
    assert.equal(grunt.hp, hit ? ENEMIES.grunt.hp - 10 : ENEMIES.grunt.hp, name)
  }
})

test('같은 공격이 여러 프레임 겹쳐도 피해는 한 번이다', () => {
  const world = makeWorld()
  const grunt = addEnemy(world, 'grunt')
  const player = addPlayer(world, { attack: makeAttack(boxInside(grunt)) })
  step(world, 10)
  assert.equal(grunt.hp, ENEMIES.grunt.hp - 10)
  assert.equal(countEvents(world, 'hit'), 1)
  assert.equal(player.attack.hitIds.length, 1)
})

test('같은 공격이 보스에게도 한 번만 들어간다(보스는 attack 취소가 없어 hitIds 만이 막는다)', () => {
  const world = makeWorld()
  const boss = addEnemy(world, 'boss')
  addPlayer(world, { attack: makeAttack(boxInside(boss)) })
  step(world, 10)
  assert.equal(boss.hp, ENEMIES.boss.hp - 10)
  assert.equal(countEvents(world, 'hit'), 1)
})

test('hitIds 에 이미 있는 대상은 맞지 않는다', () => {
  const world = makeWorld()
  const grunt = addEnemy(world, 'grunt')
  addPlayer(world, { attack: makeAttack(boxInside(grunt), { hitIds: [grunt.id] }) })
  step(world)
  assert.equal(grunt.hp, ENEMIES.grunt.hp)
  assert.deepEqual(world.events, [])
})

test('새 공격(새 id·새 hitIds)은 같은 대상을 다시 때린다', () => {
  const world = makeWorld()
  const grunt = addEnemy(world, 'grunt')
  const player = addPlayer(world, { attack: makeAttack(boxInside(grunt)) })
  step(world)
  assert.equal(grunt.hp, ENEMIES.grunt.hp - 10)
  step(world, 5)
  assert.equal(grunt.hp, ENEMIES.grunt.hp - 10)
  player.attack = makeAttack(boxInside(grunt))
  step(world)
  assert.equal(grunt.hp, ENEMIES.grunt.hp - 20)
  assert.equal(countEvents(world, 'hit'), 2)
})

test('한 공격이 여러 적을 동시에 때린다', () => {
  const world = makeWorld()
  const grunt = addEnemy(world, 'grunt')
  const thrower = addEnemy(world, 'thrower', { x: 150 })
  const far = addEnemy(world, 'grunt', { x: 400 })
  const player = addPlayer(world, { attack: makeAttack(boxInside(grunt)) })
  step(world)
  assert.equal(grunt.hp, ENEMIES.grunt.hp - 10)
  assert.equal(thrower.hp, 10)
  assert.equal(far.hp, ENEMIES.grunt.hp)
  assert.deepEqual(player.attack.hitIds, [grunt.id, thrower.id])
  assert.deepEqual(world.events, [{ type: 'hit', x: 140, y: 272 }, { type: 'hit', x: 150, y: 272 }])
})

test('적의 hp 는 0 아래로 내려가지 않는다', () => {
  const world = makeWorld()
  const thrower = addEnemy(world, 'thrower')
  addPlayer(world, { attack: makeAttack(boxInside(thrower), { damage: 50 }) })
  step(world)
  assert.equal(thrower.hp, 0)
})

test('hp 가 1 남으면 처치되지 않는다 — 0 이 되어야 dead 다', () => {
  const world = makeWorld()
  const grunt = addEnemy(world, 'grunt', { hp: 11 })
  addPlayer(world, { attack: makeAttack(boxInside(grunt)) })
  step(world)
  assert.equal(grunt.hp, 1)
  assert.equal(grunt.dead, false)
  assert.equal(grunt.state, 'hurt')
  assert.equal(world.score, 0)
  assert.deepEqual(types(world), ['hit'])
})

test('명중한 일반 적은 공격자 방향으로 밀리고 hurt 가 되며 공격이 취소된다', () => {
  const scene = (facing, enemyProps = {}) => {
    const world = makeWorld()
    const grunt = addEnemy(world, 'grunt', {
      state: 'walk', stateTime: 0.5, vx: 0,
      attack: makeAttack({ x: 500, y: 0, w: 5, h: 5 }), ...enemyProps,
    })
    addPlayer(world, { facing, attack: makeAttack(boxInside(grunt), { knockback: 180 }) })
    step(world)
    return grunt
  }
  const right = scene(1)
  assert.equal(right.vx, 180)
  assert.equal(right.state, 'hurt')
  assert.equal(right.stateTime, 0)
  assert.equal(right.attack, null)

  assert.equal(scene(-1).vx, -180)

  const again = scene(1, { state: 'hurt', stateTime: 0.2 })
  assert.equal(again.state, 'hurt')
  assert.equal(again.stateTime, 0)
})

test('때릴 수 있는 쪽만 맞는다 — 적끼리·플레이어 자신·투사체가 적을 맞히지 않는다', () => {
  // (a) 적의 활성 공격이 다른 적의 몸에 겹쳐도 그 적은 그대로
  const a = makeWorld()
  addPlayer(a)
  const victim = addEnemy(a, 'grunt', { x: 300 })
  const striker = addEnemy(a, 'grunt', { x: 400, attack: makeAttack(boxInside(victim)) })
  step(a)
  assert.equal(victim.hp, ENEMIES.grunt.hp)
  assert.deepEqual(striker.attack.hitIds, [])
  assert.deepEqual(a.events, [])

  // (b) 플레이어의 공격 상자가 플레이어 자기 몸에 겹쳐도 그대로
  const b = makeWorld()
  const player = addPlayer(b)
  player.attack = makeAttack(boxInside(player))
  step(b)
  assert.equal(player.hp, 100)
  assert.equal(player.invuln, 0)
  assert.deepEqual(player.attack.hitIds, [])
  assert.deepEqual(b.events, [])

  // (c) 투사체가 적의 몸에 겹쳐도 적은 그대로이고 투사체는 살아 있다
  const c = makeWorld()
  addPlayer(c)
  const target = addEnemy(c, 'grunt', { x: 300 })
  const projectile = addProjectile(c, { x: 300, y: 272 })
  step(c)
  assert.equal(target.hp, ENEMIES.grunt.hp)
  assert.equal(projectile.dead, false)
  assert.deepEqual(c.events, [])
})

test('이미 처치된(dead) 적과 dead 인 플레이어는 맞지 않는다', () => {
  const world = makeWorld()
  const corpse = addEnemy(world, 'grunt', { dead: true, hp: 0, state: 'down' })
  const player = addPlayer(world, { attack: makeAttack(boxInside(corpse)) })
  step(world, 3)
  assert.equal(corpse.hp, 0)
  assert.deepEqual(world.events, [])
  assert.equal(world.score, 0)
  assert.deepEqual(player.attack.hitIds, [])

  // dead 인 플레이어는 적의 공격도 투사체도 맞지 않는다(CONTRACT: dead 가 아닐 때만 맞는다)
  const w2 = makeWorld()
  const ghost = addPlayer(w2, { dead: true })
  const striker = addStriker(w2, ghost)
  const projectile = addProjectile(w2)
  step(w2)
  assert.equal(ghost.hp, 100)
  assert.deepEqual(striker.attack.hitIds, [])
  assert.equal(projectile.dead, false)
  assert.deepEqual(w2.events, [])
})

test('invuln 이 남은 적은 맞지 않고 hitIds 에도 남지 않는다', () => {
  const world = makeWorld()
  const grunt = addEnemy(world, 'grunt', { invuln: 1 })
  const player = addPlayer(world, { attack: makeAttack(boxInside(grunt)) })
  step(world)
  assert.equal(grunt.hp, ENEMIES.grunt.hp)
  assert.deepEqual(player.attack.hitIds, [])
  assert.deepEqual(world.events, [])
})

// ── 보스 예외 ────────────────────────────────────────────────
test('보스는 맞아도 hp 만 줄고 넉백·hurt·공격 취소가 없다', () => {
  const world = makeWorld()
  const bossAttack = makeAttack({ x: 500, y: 0, w: 5, h: 5 })
  const boss = addEnemy(world, 'boss', { vx: 50, state: 'punch', stateTime: 0.2, attack: bossAttack })
  addPlayer(world, { facing: 1, attack: makeAttack(boxInside(boss), { knockback: 180 }) })
  step(world)
  assert.equal(boss.hp, ENEMIES.boss.hp - 10)
  assert.equal(boss.vx, 50)
  assert.equal(boss.state, 'punch')
  assert.equal(boss.stateTime, 0.2)
  assert.equal(boss.attack, bossAttack)
  assert.deepEqual(world.events, [{ type: 'hit', x: 140, y: 260 }])
})

test('보스의 공격은 맞은 같은 프레임에도 플레이어에게 들어간다', () => {
  const world = makeWorld()
  const player = addPlayer(world)
  const boss = addEnemy(world, 'boss', { facing: -1, attack: makeAttack(boxInside(player), { damage: 15 }) })
  player.attack = makeAttack(boxInside(boss))
  step(world)
  assert.equal(boss.hp, ENEMIES.boss.hp - 10)
  assert.equal(player.hp, 85)
  assert.deepEqual(types(world), ['hit', 'playerHurt'])
})

test('일반 적은 맞으면 같은 프레임의 자기 공격이 취소된다', () => {
  const world = makeWorld()
  const player = addPlayer(world)
  const grunt = addStriker(world, player, { x: 140 })
  player.attack = makeAttack(boxInside(grunt), { damage: 10 })
  step(world)
  assert.equal(grunt.hp, ENEMIES.grunt.hp - 10)
  assert.equal(grunt.attack, null)
  assert.equal(player.hp, 100)
  assert.equal(player.invuln, 0)
  assert.deepEqual(types(world), ['hit'])
})

// ── 처치·점수 ────────────────────────────────────────────────
test('grunt 를 처치하면 dead·down·점수·enemyDown 이 생기고 status 는 그대로다', () => {
  const world = makeWorld()
  const grunt = addEnemy(world, 'grunt', { hp: 10, state: 'walk', stateTime: 0.7, attack: makeAttack({ x: 500, y: 0, w: 5, h: 5 }) })
  addPlayer(world, { attack: makeAttack(boxInside(grunt)) })
  step(world)
  assert.equal(grunt.hp, 0)
  assert.equal(grunt.dead, true)
  assert.equal(grunt.state, 'down')
  assert.equal(grunt.stateTime, 0)
  assert.equal(grunt.attack, null)
  assert.equal(world.score, SCORE.grunt)
  assert.equal(world.score, 100)
  assert.deepEqual(world.events, [{ type: 'hit', x: 140, y: 272 }, { type: 'enemyDown', x: 140, y: 272 }])
  assert.equal(world.status, 'playing')
})

test('thrower 점수 150 이 기존 점수에 더해진다', () => {
  const world = makeWorld()
  world.score = 500
  const thrower = addEnemy(world, 'thrower')
  addPlayer(world, { attack: makeAttack(boxInside(thrower), { damage: 20 }) })
  step(world)
  assert.equal(thrower.dead, true)
  assert.equal(world.score, 500 + SCORE.thrower)
  assert.equal(world.score, 650)
})

test('한 공격이 둘을 처치하면 점수를 합산한다', () => {
  const world = makeWorld()
  const grunt = addEnemy(world, 'grunt', { hp: 10 })
  addEnemy(world, 'thrower', { x: 150, hp: 10 })
  addPlayer(world, { attack: makeAttack(boxInside(grunt)) })
  step(world)
  assert.equal(world.score, SCORE.grunt + SCORE.thrower)
  assert.equal(countEvents(world, 'enemyDown'), 2)
})

test('점수는 처치 1회당 한 번만 오른다', () => {
  const world = makeWorld()
  const grunt = addEnemy(world, 'grunt', { hp: 10 })
  const player = addPlayer(world, { attack: makeAttack(boxInside(grunt)) })
  step(world)
  assert.equal(world.score, SCORE.grunt)
  const eventCount = world.events.length

  step(world, 10) // 같은 공격이 시체에 계속 겹친다
  player.attack = makeAttack(boxInside(grunt)) // 새 공격이 시체에 겹친다
  step(world, 3)
  assert.equal(world.score, SCORE.grunt)
  assert.equal(world.events.length, eventCount)
  assert.equal(grunt.hp, 0)
  assert.equal(grunt.state, 'down')
  assert.equal(grunt.dead, true)
})

test('처치된 적의 공격은 무효다', () => {
  // (a) 같은 프레임에 처치되면 그 프레임의 공격이 플레이어에게 닿지 않는다
  const a = makeWorld()
  const player = addPlayer(a)
  const grunt = addStriker(a, player, { hp: 10 })
  player.attack = makeAttack(boxInside(grunt))
  step(a)
  assert.equal(grunt.dead, true)
  assert.equal(player.hp, 100)
  assert.equal(player.invuln, 0)
  assert.equal(types(a).includes('playerHurt'), false)

  // (b) dead 인 적이 활성 attack 을 들고 있어도(직접 세팅) 맞히지 못한다
  const b = makeWorld()
  const target = addPlayer(b)
  const corpse = addStriker(b, target, { dead: true, hp: 0, state: 'down' })
  step(b, 3)
  assert.equal(target.hp, 100)
  assert.deepEqual(corpse.attack.hitIds, [])
  assert.deepEqual(b.events, [])
})

test('적과 투사체를 배열에서 빼지 않는다', () => {
  const world = makeWorld()
  const player = addPlayer(world)
  const killed = addEnemy(world, 'grunt', { hp: 10 })
  const survivor = addEnemy(world, 'thrower', { x: 300 })
  const corpse = addEnemy(world, 'grunt', { x: 500, dead: true, hp: 0 })
  const spent = addProjectile(world, { x: 700, dead: true })
  const hitter = addProjectile(world, { x: 90, y: 272 })
  player.attack = makeAttack(boxInside(killed))
  const enemies = world.enemies
  const projectiles = world.projectiles
  step(world, 3)
  assert.equal(world.enemies, enemies)
  assert.equal(world.projectiles, projectiles)
  assert.deepEqual(world.enemies, [killed, survivor, corpse])
  assert.equal(world.enemies[0], killed)
  assert.equal(world.enemies[1], survivor)
  assert.equal(world.enemies[2], corpse)
  assert.equal(world.projectiles.length, 2)
  assert.equal(world.projectiles[0], spent)
  assert.equal(world.projectiles[1], hitter)
  assert.equal(hitter.dead, true)
})

// ── 플레이어 피격(근접) ──────────────────────────────────────
test('적의 공격이 맞으면 피해·넉백·hurt·무적·이벤트가 생긴다', () => {
  const world = makeWorld()
  const player = addPlayer(world, { attack: makeAttack({ x: 0, y: 0, w: 5, h: 5 }), state: 'punch', stateTime: 0.1 })
  const grunt = addStriker(world, player, { facing: -1 }, { damage: 8, knockback: 100 })
  const gruntAttack = grunt.attack
  step(world)
  assert.equal(player.hp, 92)
  assert.equal(player.vx, -100)
  assert.equal(player.state, 'hurt')
  assert.equal(player.stateTime, 0)
  assert.equal(player.attack, null)
  assert.equal(player.invuln, 0.8)
  assert.equal(player.x, 100)
  assert.equal(player.y, 300)
  assert.deepEqual(world.events, [{ type: 'playerHurt', x: 100, y: 272 }])
  assert.deepEqual(gruntAttack.hitIds, [player.id])
  assert.equal(grunt.attack, gruntAttack)

  // 공격자가 오른쪽을 보면 오른쪽으로 밀린다
  const w2 = makeWorld()
  const p2 = addPlayer(w2)
  addStriker(w2, p2, { facing: 1 }, { knockback: 100 })
  step(w2)
  assert.equal(p2.vx, 100)

  // 이미 hurt 였어도 stateTime 은 0 으로 돌아간다
  const w3 = makeWorld()
  const p3 = addPlayer(w3, { state: 'hurt', stateTime: 0.2 })
  addStriker(w3, p3)
  step(w3)
  assert.equal(p3.state, 'hurt')
  assert.equal(p3.stateTime, 0)
  assert.equal(p3.hp, 92)
})

test('같은 공격이 무적이 끝난 뒤까지 겹쳐도 한 번만 들어간다', () => {
  const world = makeWorld()
  const player = addPlayer(world)
  addStriker(world, player)
  step(world, 200)
  assert.equal(player.hp, 92)
  assert.equal(countEvents(world, 'playerHurt'), 1)
})

test('활성이 아니거나 변이 맞닿기만 하면 플레이어를 못 맞힌다(몸 오른쪽 끝 114)', () => {
  const run = (box, over = {}) => {
    const world = makeWorld()
    const player = addPlayer(world)
    addEnemy(world, 'grunt', { facing: -1, attack: makeAttack(box, { damage: 8, ...over }) })
    step(world)
    return player.hp
  }
  assert.equal(run({ x: 100, y: 260, w: 10, h: 10 }, { active: false }), 100)
  assert.equal(run({ x: 114, y: 260, w: 10, h: 10 }), 100)
  assert.equal(run({ x: 113, y: 260, w: 10, h: 10 }), 92)
})

test('무적 중에는 피해가 없고 hitIds 에도 남지 않는다', () => {
  const world = makeWorld()
  const player = addPlayer(world, { invuln: 0.5 })
  const grunt = addStriker(world, player)
  step(world)
  assert.equal(player.hp, 100)
  assert.deepEqual(world.events, [])
  assert.deepEqual(grunt.attack.hitIds, [])
  assert.equal(player.state, 'idle')
})

test('무적은 감소한 뒤 0 이 되는 프레임부터 풀린다', () => {
  // (a) invuln 이 DT 면 같은 프레임에 0 이 되어 그 프레임에 맞는다(① 가 ③ 보다 먼저)
  const a = makeWorld()
  const pa = addPlayer(a, { invuln: DT })
  addStriker(a, pa)
  step(a)
  assert.equal(pa.hp, 92)
  assert.equal(pa.invuln, 0.8)

  // (b) 2 * DT 면 그 프레임엔 못 맞고 DT 가 남으며, 다음 프레임에 맞는다
  const b = makeWorld()
  const pb = addPlayer(b, { invuln: 2 * DT })
  addStriker(b, pb)
  step(b)
  assert.equal(pb.hp, 100)
  assert.equal(pb.invuln, DT)
  step(b)
  assert.equal(pb.hp, 92)
  assert.equal(pb.invuln, 0.8)
})

test('무적이 끝나면 다시 맞는다(0.8초 ≈ 48프레임)', () => {
  const world = makeWorld()
  const player = addPlayer(world)
  addStriker(world, player) // A: frame 0 에 맞힌다
  const b = addStriker(world, player) // B: 무적 동안 계속 겹친 채 기다린다
  step(world)
  assert.equal(player.hp, 92)
  assert.equal(player.invuln, 0.8)

  let hitFrame = null
  for (let f = 1; f <= 80 && hitFrame === null; f++) {
    step(world)
    if (player.hp !== 92) hitFrame = f
    else assert.deepEqual(b.attack.hitIds, [], 'frame ' + f)
  }
  assert.ok(hitFrame === 48 || hitFrame === 49, 'hitFrame=' + hitFrame)
  assert.equal(player.hp, 84)
  assert.equal(player.invuln, 0.8)
  assert.deepEqual(b.attack.hitIds, [player.id])
})

test('invuln 은 프레임마다 dt 만큼 줄고 0 에서 멈춘다(플레이어·살아 있는 적·dead 적 모두)', () => {
  const world = makeWorld()
  const player = addPlayer(world, { invuln: 0.5 })
  const alive = addEnemy(world, 'grunt', { x: 400, invuln: 0.3 })
  const corpse = addEnemy(world, 'grunt', { x: 500, invuln: 0.2, dead: true, hp: 0 })
  step(world)
  assert.ok(near(player.invuln, 0.5 - DT), 'player ' + player.invuln)
  assert.ok(near(alive.invuln, 0.3 - DT), 'alive ' + alive.invuln)
  assert.ok(near(corpse.invuln, 0.2 - DT), 'corpse ' + corpse.invuln)

  player.invuln = 0.001
  alive.invuln = 0
  step(world)
  assert.equal(player.invuln, 0)
  assert.equal(alive.invuln, 0)
  step(world)
  assert.equal(player.invuln, 0)

  player.invuln = 0.1
  alive.invuln = 0.2
  resolveCombat(world, 0.5)
  assert.equal(player.invuln, 0)
  assert.equal(alive.invuln, 0)
})

test('앉으면 머리 높이의 공격을 피한다', () => {
  const run = (state, box) => {
    const world = makeWorld()
    const player = addPlayer(world, { state })
    addEnemy(world, 'grunt', { facing: -1, attack: makeAttack(box, { damage: 8 }) })
    step(world)
    return player.hp
  }
  const head = { x: 100, y: 244, w: 20, h: 20 } // 위 244 ~ 아래 264
  assert.equal(run('idle', head), 92)
  assert.equal(run('crouch', head), 100) // 아래 끝 264 가 앉은 몸 위 264 에 맞닿기만 한다
  assert.equal(run('crouch', { ...head, h: 21 }), 92)
  const low = { x: 100, y: 265, w: 20, h: 4 }
  assert.equal(run('crouch', low), 92)
  assert.equal(run('idle', low), 92)
})

test('앉은 채 맞으면 이벤트는 앉은 몸 중앙에서 난다', () => {
  const crouched = makeWorld()
  const pc = addPlayer(crouched, { state: 'crouch' })
  addEnemy(crouched, 'grunt', { facing: -1, attack: makeAttack({ x: 95, y: 275, w: 10, h: 10 }, { damage: 8 }) })
  step(crouched)
  assert.equal(pc.hp, 92)
  assert.deepEqual(crouched.events, [{ type: 'playerHurt', x: 100, y: 282 }])

  const standing = makeWorld()
  const ps = addPlayer(standing)
  addStriker(standing, ps)
  step(standing)
  assert.deepEqual(standing.events, [{ type: 'playerHurt', x: 100, y: 272 }])
})

// ── 투사체 ───────────────────────────────────────────────────
test('투사체가 맞으면 피해·dead·넉백·hurt·무적·이벤트가 생긴다', () => {
  const world = makeWorld()
  const player = addPlayer(world, { attack: makeAttack({ x: 0, y: 0, w: 5, h: 5 }) })
  const p = addProjectile(world)
  step(world)
  assert.equal(player.hp, 94)
  assert.equal(p.dead, true)
  assert.equal(player.vx, 120)
  assert.equal(player.state, 'hurt')
  assert.equal(player.stateTime, 0)
  assert.equal(player.attack, null)
  assert.equal(player.invuln, 0.8)
  assert.deepEqual(world.events, [{ type: 'playerHurt', x: 100, y: 272 }])
  assert.equal(world.projectiles.length, 1)
})

test('투사체 넉백은 투사체에서 멀어지는 쪽이고 같은 위치면 투사체 진행 방향을 따른다', () => {
  const run = (props) => {
    const world = makeWorld()
    const player = addPlayer(world)
    addProjectile(world, props)
    step(world)
    return player.vx
  }
  assert.equal(run({ x: 110, vx: -100 }), -120)
  assert.equal(run({ x: 90, vx: -100 }), 120)
  assert.equal(run({ x: 100, vx: -100 }), -120)
  assert.equal(run({ x: 100, vx: 100 }), 120)
  assert.equal(run({ x: 100, vx: 0 }), 120)
})

test('투사체 상자는 중심 기준이고 맞닿기만 하면 빗나간다(몸 {86,244,28,56})', () => {
  const run = (x, y) => {
    const world = makeWorld()
    const player = addPlayer(world)
    const p = addProjectile(world, { x, y })
    step(world)
    assert.equal(p.dead, player.hp < 100, `(${x}, ${y}) 의 dead 와 피해가 일치`)
    return p.dead
  }
  assert.equal(run(119, 272), false) // 상자 114~124: 오른쪽 끝 114 에 맞닿음
  assert.equal(run(118, 272), true)
  assert.equal(run(81, 272), false) // 76~86: 왼쪽 끝 86 에 맞닿음
  assert.equal(run(82, 272), true)
  assert.equal(run(100, 305), false) // 300~310: 발 300 에 맞닿음
  assert.equal(run(100, 304), true)
  assert.equal(run(100, 239), false) // 234~244: 머리 244 에 맞닿음
  assert.equal(run(100, 240), true)
})

test('dead 인 투사체는 맞히지 않는다', () => {
  const world = makeWorld()
  const player = addPlayer(world)
  addProjectile(world, { dead: true })
  step(world)
  assert.equal(player.hp, 100)
  assert.deepEqual(world.events, [])
})

test('무적 중 투사체는 피해 없이 살아서 지나가고, 무적이 끝나면 맞는다', () => {
  const world = makeWorld()
  const player = addPlayer(world, { invuln: 0.5 })
  const p = addProjectile(world)
  step(world)
  assert.equal(player.hp, 100)
  assert.equal(p.dead, false)
  assert.deepEqual(world.events, [])

  player.invuln = DT
  step(world)
  assert.equal(player.hp, 94)
  assert.equal(p.dead, true)
})

test('한 프레임에 투사체가 둘 겹쳐도 첫 번째만 맞는다', () => {
  const world = makeWorld()
  const player = addPlayer(world)
  const first = addProjectile(world)
  const second = addProjectile(world)
  step(world)
  assert.equal(player.hp, 94)
  assert.equal(first.dead, true)
  assert.equal(second.dead, false)
  assert.equal(countEvents(world, 'playerHurt'), 1)
})

test('투사체도 앉은 몸 상자로 판정한다', () => {
  const run = (state) => {
    const world = makeWorld()
    const player = addPlayer(world, { state })
    const p = addProjectile(world, { x: 100, y: 250 }) // 상자 245~255
    step(world)
    return [player.hp, p.dead]
  }
  assert.deepEqual(run('idle'), [94, true])
  assert.deepEqual(run('crouch'), [100, false]) // 앉은 몸은 264 부터
})

test('적 공격이 투사체보다 먼저 처리된다', () => {
  const world = makeWorld()
  const player = addPlayer(world)
  addStriker(world, player)
  const p = addProjectile(world)
  step(world)
  assert.equal(player.hp, 92)
  assert.equal(player.vx, -100)
  assert.equal(p.dead, false)
  assert.equal(countEvents(world, 'playerHurt'), 1)
})

// ── 목숨·gameover ────────────────────────────────────────────
test('목숨이 남아 있으면 그 자리에서 hp 100 으로 이어가고 2초 무적이다', () => {
  const world = makeWorld()
  world.lives = 3
  const player = addPlayer(world, { hp: 5 })
  addStriker(world, player)
  step(world)
  assert.equal(world.lives, 2)
  assert.equal(player.hp, 100)
  assert.equal(player.invuln, 2)
  assert.equal(player.state, 'hurt')
  assert.equal(world.status, 'playing')
  assert.equal(player.x, 100)
  assert.equal(player.y, 300)
  assert.equal(player.vx, -100)
  assert.equal(player.dead, false)
  assert.deepEqual(world.events, [{ type: 'playerHurt', x: 100, y: 272 }])
})

test('부활 뒤 2초(≈120프레임)가 지나야 다시 맞는다', () => {
  const world = makeWorld()
  world.lives = 3
  const player = addPlayer(world, { hp: 5 })
  addStriker(world, player) // A: 치명타
  const b = addStriker(world, player) // B: 기다린다
  step(world)
  assert.equal(player.hp, 100)
  assert.equal(player.invuln, 2)

  let hitFrame = null
  for (let f = 1; f <= 200 && hitFrame === null; f++) {
    step(world)
    if (player.hp !== 100) hitFrame = f
  }
  assert.ok(hitFrame === 120 || hitFrame === 121, 'hitFrame=' + hitFrame)
  assert.equal(player.hp, 92)
  assert.equal(player.invuln, 0.8)
  assert.equal(world.lives, 2)
  assert.deepEqual(b.attack.hitIds, [player.id])
})

test('마지막 목숨을 잃으면 gameover 다', () => {
  const world = makeWorld()
  world.lives = 1
  const player = addPlayer(world, { hp: 5, attack: makeAttack({ x: 0, y: 0, w: 5, h: 5 }) })
  addStriker(world, player)
  const bystanderAttack = makeAttack({ x: 500, y: 0, w: 5, h: 5 })
  const bystander = addEnemy(world, 'grunt', { x: 400, attack: bystanderAttack })
  step(world)
  assert.equal(bystander.attack, bystanderAttack) // gameover 가 다른 적을 건드리지 않는다
  assert.equal(world.lives, 0)
  assert.equal(player.hp, 0)
  assert.equal(player.state, 'down')
  assert.equal(player.attack, null)
  assert.equal(player.dead, false)
  assert.equal(player.x, 100)
  assert.equal(player.y, 300)
  assert.equal(player.vx, -100)
  assert.equal(world.status, 'gameover')
  assert.deepEqual(world.events, [
    { type: 'playerHurt', x: 100, y: 272 },
    { type: 'gameover', x: 100, y: 272 },
  ])
})

test('목숨 3개는 세 번째 치명타에서 gameover 가 된다', () => {
  const world = makeWorld()
  const player = addPlayer(world)
  const grunt = addEnemy(world, 'grunt', { facing: -1 })
  const rounds = [[2, 'playing'], [1, 'playing'], [0, 'gameover']]
  for (const [lives, status] of rounds) {
    player.hp = 5
    grunt.attack = makeAttack(boxInside(player), { damage: 8 })
    step(world)
    assert.equal(world.lives, lives)
    assert.equal(world.status, status)
    if (status === 'playing') {
      for (let i = 0; i < 300 && player.invuln > 0; i++) step(world)
      assert.equal(player.invuln, 0)
    }
  }
  assert.equal(countEvents(world, 'gameover'), 1)
  assert.equal(countEvents(world, 'playerHurt'), 3)
})

test('lives 는 0 아래로 내려가지 않는다', () => {
  const world = makeWorld()
  world.lives = 0
  const player = addPlayer(world, { hp: 5 })
  addStriker(world, player)
  step(world)
  assert.equal(world.lives, 0)
  assert.equal(world.status, 'gameover')
  assert.equal(player.hp, 0)
})

// ── 보스 처치와 승패 우선 ────────────────────────────────────
test('보스를 처치하면 clear 가 된다', () => {
  const world = makeWorld()
  const boss = addEnemy(world, 'boss', { hp: 10, vx: 50, state: 'punch', stateTime: 0.3, attack: makeAttack({ x: 500, y: 0, w: 5, h: 5 }) })
  addPlayer(world, { attack: makeAttack(boxInside(boss), { knockback: 180 }) })
  step(world)
  assert.equal(boss.hp, 0)
  assert.equal(boss.dead, true)
  assert.equal(boss.state, 'down')
  assert.equal(boss.stateTime, 0)
  assert.equal(boss.attack, null)
  assert.equal(boss.vx, 50)
  assert.equal(world.score, SCORE.boss)
  assert.equal(world.score, 2000)
  assert.equal(world.status, 'clear')
  assert.deepEqual(world.events, [
    { type: 'hit', x: 140, y: 260 },
    { type: 'enemyDown', x: 140, y: 260 },
    { type: 'clear', x: 140, y: 260 },
  ])
})

test('같은 프레임에 gameover 가 될 일이 있어도 clear 가 이긴다', () => {
  const world = makeWorld()
  world.lives = 1
  const player = addPlayer(world, { hp: 5 })
  const boss = addEnemy(world, 'boss', { hp: 10 })
  const grunt = addStriker(world, player, { x: 60, facing: 1 })
  player.attack = makeAttack(boxInside(boss))
  step(world)
  assert.equal(world.status, 'clear')
  assert.equal(player.hp, 5)
  assert.equal(world.lives, 1)
  assert.equal(player.invuln, 0)
  assert.equal(player.state, 'idle')
  assert.equal(types(world).includes('playerHurt'), false)
  assert.equal(types(world).includes('gameover'), false)
  assert.deepEqual(grunt.attack.hitIds, [])
})

test('clear 가 된 프레임에는 투사체도 처리하지 않는다', () => {
  const world = makeWorld()
  const player = addPlayer(world)
  const boss = addEnemy(world, 'boss', { hp: 10 })
  const p = addProjectile(world)
  player.attack = makeAttack(boxInside(boss))
  step(world)
  assert.equal(world.status, 'clear')
  assert.equal(p.dead, false)
  assert.equal(player.hp, 100)
  assert.equal(types(world).includes('playerHurt'), false)
})

test('한 공격이 보스와 grunt 를 동시에 처치하면 배열 순서와 상관없이 둘 다 처리된다', () => {
  for (const bossFirst of [true, false]) {
    const world = makeWorld()
    const player = addPlayer(world)
    const boss = createEntity({ kind: 'boss', x: 140, y: 300, ...SIZE.boss, hp: 10, maxHp: 300 })
    const grunt = createEntity({ kind: 'grunt', x: 140, y: 300, ...SIZE.grunt, hp: 10, maxHp: 30 })
    world.enemies.push(...(bossFirst ? [boss, grunt] : [grunt, boss]))
    player.attack = makeAttack(boxInside(boss))
    step(world)
    const name = bossFirst ? '[boss, grunt]' : '[grunt, boss]'
    assert.equal(world.score, SCORE.boss + SCORE.grunt, name)
    assert.equal(countEvents(world, 'enemyDown'), 2, name)
    assert.equal(countEvents(world, 'clear'), 1, name)
    assert.equal(world.status, 'clear', name)
    assert.equal(boss.dead && grunt.dead, true, name)
  }
})

test('보스가 둘 동시에 처치돼도 clear 는 한 번만 나온다', () => {
  const world = makeWorld()
  const player = addPlayer(world)
  const first = addEnemy(world, 'boss', { hp: 10, maxHp: 300 })
  addEnemy(world, 'boss', { hp: 10, maxHp: 300, x: 145 })
  player.attack = makeAttack(boxInside(first))
  step(world)
  assert.equal(world.status, 'clear')
  assert.equal(world.score, 2 * SCORE.boss)
  assert.equal(countEvents(world, 'enemyDown'), 2)
  assert.equal(countEvents(world, 'clear'), 1)
})

// ── 상태와 안전 ──────────────────────────────────────────────
test('status 가 playing 이 아니면 아무것도 하지 않는다', () => {
  const scene = (status) => {
    const world = makeWorld()
    world.status = status
    world.events.push({ type: 'jump', x: 1, y: 2 })
    const player = addPlayer(world, { invuln: 0 })
    const target = addEnemy(world, 'grunt', { x: 140, invuln: 0 })
    player.attack = makeAttack(boxInside(target))
    addEnemy(world, 'grunt', { x: 60, invuln: 0.3, facing: 1, attack: makeAttack(boxInside(player), { damage: 8 }) })
    addEnemy(world, 'grunt', { x: 500, invuln: 0.2, dead: true, hp: 0 })
    addProjectile(world)
    return world
  }
  // 장면이 풍부한지 — playing 이면 실제로 무언가 바뀐다
  const live = scene('playing')
  const liveBefore = structuredClone(live)
  step(live)
  assert.notDeepEqual(live, liveBefore)

  for (const status of ['title', 'paused', 'clear', 'gameover']) {
    const world = scene(status)
    const before = structuredClone(world)
    step(world, 2)
    assert.deepEqual(world, before, 'status=' + status)
  }
})

test('world.player 가 null 이어도 던지지 않고 적 invuln 만 줄인다', () => {
  const world = makeWorld()
  const enemy = addEnemy(world, 'grunt', { invuln: 0.5, facing: -1, attack: makeAttack({ x: 90, y: 250, w: 20, h: 20 }) })
  const p = addProjectile(world)
  assert.equal(world.player, null)
  assert.doesNotThrow(() => step(world))
  assert.ok(near(enemy.invuln, 0.5 - DT))
  assert.deepEqual(enemy.attack.hitIds, [])
  assert.equal(p.dead, false)
  assert.deepEqual(world.events, [])
})

test('반환값이 없고 기존 events 를 지우지 않으며 같은 배열에 덧붙인다', () => {
  const world = makeWorld()
  const events = world.events
  const first = { type: 'jump', x: 1, y: 2 }
  events.push(first)
  const grunt = addEnemy(world, 'grunt')
  addPlayer(world, { attack: makeAttack(boxInside(grunt)) })
  assert.equal(resolveCombat(world, DT), undefined)
  assert.equal(world.events, events)
  assert.equal(world.events[0], first)
  assert.deepEqual(types(world), ['jump', 'hit'])
})

test('규격이 허락하지 않은 필드는 바꾸지 않는다', () => {
  const ENTITY_KEEP = ['id', 'kind', 'x', 'y', 'vy', 'w', 'h', 'facing', 'maxHp']
  const PROJECTILE_KEEP = ['id', 'x', 'y', 'vx', 'vy', 'w', 'h', 'damage']
  const ATTACK_KEEP = ['id', 'box', 'damage', 'knockback', 'active']
  const pick = (obj, keys) => structuredClone(Object.fromEntries(keys.map((k) => [k, obj[k]])))

  // 적 명중·보스 명중·처치·플레이어 부활이 한 장면에 섞인다
  const world = makeWorld()
  world.time = 12.5
  world.cameraX = 300
  world.bossSpawned = true
  const player = addPlayer(world, { hp: 5 })
  const striker = addStriker(world, player, { x: 60, facing: 1 })
  const grunt = addEnemy(world, 'grunt', { x: 140 })
  const thrower = addEnemy(world, 'thrower', { x: 150, hp: 10 })
  const boss = addEnemy(world, 'boss', { x: 145, attack: makeAttack({ x: 500, y: 0, w: 5, h: 5 }) })
  const far = addEnemy(world, 'grunt', { x: 900, facing: -1, vx: -70, state: 'walk', stateTime: 0.5 })
  const farProjectile = addProjectile(world, { x: 2000 })
  player.attack = makeAttack(boxInside(grunt), { knockback: 150 })

  const entities = [player, striker, grunt, thrower, boss, far]
  const attacks = [player.attack, striker.attack, boss.attack]
  const entityBefore = entities.map((e) => pick(e, ENTITY_KEEP))
  const attackBefore = attacks.map((a) => pick(a, ATTACK_KEEP))
  const projectileBefore = pick(farProjectile, PROJECTILE_KEEP)
  const farBefore = structuredClone(far)

  step(world)
  assert.equal(world.lives, 2) // 이 장면에서 실제로 부활까지 일어났다
  assert.equal(thrower.dead, true)
  assert.equal(grunt.hp, ENEMIES.grunt.hp - 10)
  assert.equal(boss.hp, ENEMIES.boss.hp - 10)
  assert.deepEqual(entities.map((e) => pick(e, ENTITY_KEEP)), entityBefore)
  assert.deepEqual(attacks.map((a) => pick(a, ATTACK_KEEP)), attackBefore)
  assert.deepEqual(pick(farProjectile, PROJECTILE_KEEP), projectileBefore)
  assert.deepEqual(far, farBefore)
  assert.equal(world.time, 12.5)
  assert.equal(world.cameraX, 300)
  assert.equal(world.bossSpawned, true)

  // 아무도 맞지 않는 프레임: 플레이어·적의 state·stateTime·vx 도 그대로(stateTime += dt 를 하지 않는다)
  const quiet = makeWorld()
  const walker = addPlayer(quiet, { state: 'walk', stateTime: 0.5, vx: 70, facing: -1 })
  const idler = addEnemy(quiet, 'thrower', { x: 600, state: 'walk', stateTime: 0.25, vx: 30 })
  const walkerBefore = structuredClone(walker)
  const idlerBefore = structuredClone(idler)
  step(quiet, 5)
  assert.deepEqual(walker, walkerBefore)
  assert.deepEqual(idler, idlerBefore)

  // 투사체 피격
  const w2 = makeWorld()
  const p2 = addPlayer(w2)
  const projectile = addProjectile(w2)
  const projectileBefore2 = pick(projectile, PROJECTILE_KEEP)
  const playerBefore2 = pick(p2, ENTITY_KEEP)
  step(w2)
  assert.equal(projectile.dead, true)
  assert.deepEqual(pick(projectile, PROJECTILE_KEEP), projectileBefore2)
  assert.deepEqual(pick(p2, ENTITY_KEEP), playerBefore2)
})

test('적의 무적도 플레이어 공격보다 먼저 줄어, 0 이 되는 프레임에 맞는다', () => {
  const world = makeWorld()
  const player = addPlayer(world)
  const enemy = addEnemy(world, 'grunt', { invuln: DT })
  player.attack = makeAttack(boxInside(enemy))
  step(world)
  assert.equal(enemy.invuln, 0)
  assert.equal(enemy.hp, ENEMIES.grunt.hp - 10)
  assert.deepEqual(player.attack.hitIds, [enemy.id])
})
