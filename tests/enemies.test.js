import { test } from 'node:test'
import assert from 'node:assert/strict'
import { WAVES, updateEnemies } from '../src/enemies.js'
import { createWorld, createEntity, nextId } from '../src/world.js'
import { DT, GROUND_Y, WORLD_WIDTH, PLAYER, ENEMIES } from '../src/config.js'

const SIZE = { grunt: [28, 52], thrower: [28, 52], boss: [60, 80] }

/** 2.1 없이 만드는 가짜 world */
function setup(playerX = 100, over = {}) {
  const world = createWorld()
  world.status = 'playing'
  world.player = createEntity({ kind: 'player', x: playerX, w: PLAYER.w, h: PLAYER.h, hp: PLAYER.hp })
  Object.assign(world, over)
  return world
}

function run(world, frames) {
  for (let i = 0; i < frames; i++) updateEnemies(world, DT)
}

function addEnemy(world, kind, over = {}) {
  const [w, h] = SIZE[kind]
  const e = createEntity({ kind, x: 400, w, h, hp: ENEMIES[kind].hp, ...over })
  world.enemies.push(e)
  return e
}

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg ?? ''} ${a} != ${b}`)
const counts = (world) => [
  world.enemies.filter((e) => e.kind === 'grunt').length,
  world.enemies.filter((e) => e.kind === 'thrower').length,
]
const events = (world, type) => world.events.filter((e) => e.type === type)

// ── 등장 ─────────────────────────────────────────────────────
test('W1 WAVES 표가 spec 과 같고 바꿀 수 없다', () => {
  assert.deepEqual(WAVES.map((w) => [w.at, w.grunt, w.thrower]), [
    [300, 2, 0], [800, 2, 1], [1300, 3, 0], [1800, 2, 2], [2300, 3, 1],
  ])
  assert.ok(Object.isFrozen(WAVES))
  assert.ok(WAVES.every(Object.isFrozen))
})

test('W2 기준 직전에는 없고 기준에서 정해진 종류와 수가 등장한다', () => {
  for (const [at, grunt, thrower] of [[300, 2, 0], [800, 2, 1], [1300, 3, 0], [1800, 2, 2], [2300, 3, 1]]) {
    const world = setup(at - 0.5)
    run(world, 1) // 앞선 웨이브를 소진한다
    world.enemies.length = 0
    run(world, 1)
    assert.equal(world.enemies.length, 0, `직전 ${at}`)
    world.player.x = at
    run(world, 1)
    assert.deepEqual(counts(world), [grunt, thrower], `기준 ${at}`)
  }
})

test('W3 cameraX+680 부터 40 간격, 지면, grunt 먼저, 크기와 hp', () => {
  const world = setup(800, { cameraX: 480 })
  run(world, 1)
  // 300 웨이브(grunt 2) 다음에 800 웨이브(grunt 2, thrower 1)
  const list = world.enemies.slice(2)
  assert.deepEqual(list.map((e) => e.kind), ['grunt', 'grunt', 'thrower'])
  assert.deepEqual(list.map((e) => e.x), [1160, 1200, 1240])
  for (const e of list) {
    assert.equal(e.y, GROUND_Y)
    assert.deepEqual([e.w, e.h], SIZE[e.kind])
    assert.equal(e.hp, ENEMIES[e.kind].hp)
    assert.equal(e.maxHp, ENEMIES[e.kind].hp)
  }
  assert.equal(new Set(world.enemies.map((e) => e.id)).size, 5)
})

test('W4 각 기준은 한 번만 작동한다', () => {
  const world = setup(300)
  run(world, 1)
  assert.equal(world.enemies.length, 2)
  run(world, 5)
  assert.equal(world.enemies.length, 2)
  world.enemies.length = 0
  run(world, 1)
  world.player.x = 100
  run(world, 1)
  world.player.x = 350
  run(world, 1)
  assert.equal(world.enemies.length, 0)
})

test('W5 새 world 에서는 다시 등장하고 world 끼리 영향이 없다', () => {
  const a = setup(300)
  run(a, 1)
  const b = setup(100)
  run(b, 1)
  assert.equal(b.enemies.length, 0)
  b.player.x = 300
  run(b, 1)
  assert.equal(b.enemies.length, 2)
  const c = setup(300)
  run(c, 1)
  assert.equal(c.enemies.length, 2)
  assert.equal(a.enemies.length, 2)
})

test('W6 기준을 한 번에 여럿 넘으면 모두 등장한다', () => {
  const world = setup(1300)
  run(world, 1)
  assert.deepEqual(counts(world), [7, 1])
})

// ── grunt ────────────────────────────────────────────────────
test('G1 70px/s 로 다가오고 facing 이 플레이어 쪽', () => {
  for (const [px, ex, facing] of [[100, 400, -1], [700, 400, 1]]) {
    const world = setup(px)
    const e = addEnemy(world, 'grunt', { x: ex, facing: -facing })
    run(world, 60)
    near(e.x, ex + facing * 70)
    assert.equal(e.facing, facing)
    assert.equal(e.state, 'walk')
  }
})

test('G2 36 밖에서는 공격하지 않고 36 에서 멈춰 준비한다', () => {
  const world = setup(100)
  const e = addEnemy(world, 'grunt', { x: 136.5 })
  run(world, 1)
  near(e.x, 136)
  assert.equal(e.state, 'walk')
  run(world, 1)
  assert.equal(e.state, 'windup')
  near(e.x, 136)
  assert.equal(e.attack, null)
  run(world, 24)
  assert.equal(e.state, 'punch')

  // 정확히 36 이면 첫 프레임부터 준비한다
  const w2 = setup(100)
  const e2 = addEnemy(w2, 'grunt', { x: 136 })
  run(w2, 25)
  assert.equal(e2.state, 'punch')

  // 36.5 에 고정하면(플레이어가 계속 물러남) 공격하지 않는다
  const w3 = setup(100)
  const e3 = addEnemy(w3, 'grunt', { x: 136.5 })
  for (let i = 0; i < 60; i++) {
    w3.player.x = e3.x - 36 - 70 * DT - 0.5
    run(w3, 1)
    assert.equal(e3.attack, null)
    assert.equal(e3.state, 'walk')
  }
})

test('G3 0.4초 준비, 0.1초 active, 1.0초 대기', () => {
  const world = setup(100)
  const e = addEnemy(world, 'grunt', { x: 130 })
  run(world, 1) // 0 프레임: 준비 시작
  const seen = []
  for (let n = 1; n <= 114; n++) {
    run(world, 1)
    seen[n] = e.attack?.active === true
  }
  assert.equal(seen[23], false)
  assert.equal(seen[24], true)
  assert.equal(seen[29], true)
  assert.equal(seen[30], false)
  // 0.5 + 1.0 = 1.5초(90프레임)에 다시 준비, 그로부터 0.4초 뒤 active
  assert.equal(seen[113], false)
  assert.equal(seen[114], true)
  assert.equal(seen.filter(Boolean).length, 7)
})

test('G3b 시작한 공격은 플레이어가 멀어져도 끝까지 한다', () => {
  const world = setup(100)
  const e = addEnemy(world, 'grunt', { x: 130 })
  run(world, 1)
  world.player.x = 600
  run(world, 24)
  assert.equal(e.state, 'punch')
  near(e.x, 130)
  run(world, 66) // 90 프레임째: 다시 판단하고 걷는다
  assert.equal(e.state, 'walk')
})

test('G4 공격마다 새 id 와 빈 hitIds, damage·knockback·상자(좌우)', () => {
  for (const [px, facing] of [[100, -1], [160, 1]]) {
    const world = setup(px)
    const e = addEnemy(world, 'grunt', { x: 130 })
    run(world, 25)
    const first = e.attack
    assert.equal(first.damage, ENEMIES.grunt.damage)
    assert.equal(first.knockback, 120)
    assert.deepEqual(first.hitIds, [])
    assert.deepEqual(first.box, { x: facing === 1 ? 144 : 130 - 14 - 24, y: GROUND_Y - 30 - 8, w: 24, h: 16 })
    first.hitIds.push(1)
    run(world, 6)
    assert.equal(e.attack, null)
    run(world, 84)
    assert.notEqual(e.attack, first)
    assert.notEqual(e.attack.id, first.id)
    assert.deepEqual(e.attack.hitIds, [])
  }
})

// ── thrower ──────────────────────────────────────────────────
test('T1 180 미만이면 물러나고 240 초과면 다가가며 양끝에서는 정지', () => {
  for (const [ex, dir] of [[279, 1], [280, 0], [340, 0], [341, -1]]) {
    const world = setup(100)
    const e = addEnemy(world, 'thrower', { x: ex })
    run(world, 1)
    near(e.x, ex + dir * 60 * DT, `x=${ex}`)
    assert.equal(e.state, dir === 0 ? 'idle' : 'walk', `x=${ex}`)
    assert.equal(e.facing, -1)
  }
})

test('T2 2.0초마다 투사체 1발과 throw 이벤트 1개', () => {
  const world = setup(100)
  addEnemy(world, 'thrower', { x: 300 })
  run(world, 119)
  assert.equal(world.projectiles.length, 0)
  assert.equal(events(world, 'throw').length, 0)
  run(world, 1)
  assert.equal(world.projectiles.length, 1)
  assert.equal(events(world, 'throw').length, 1)
  run(world, 119)
  assert.equal(events(world, 'throw').length, 1)
  run(world, 1)
  assert.equal(events(world, 'throw').length, 2)
})

test('T3 투사체 크기·속도·방향·시작 위치·damage·id', () => {
  for (const [px, ex, facing] of [[500, 300, 1], [300, 500, -1]]) {
    const world = setup(px)
    const e = addEnemy(world, 'thrower', { x: ex })
    run(world, 120)
    const p = world.projectiles[0]
    near(p.x, e.x + facing * 14)
    assert.deepEqual([p.y, p.vx, p.vy, p.w, p.h, p.damage, p.dead], [GROUND_Y - 44, facing * 180, 0, 10, 10, ENEMIES.thrower.projectileDamage, false])
    const x0 = p.x
    run(world, 1)
    near(p.x, x0 + facing * 3)
    assert.equal(p.y, GROUND_Y - 44)
    run(world, 119)
    assert.equal(new Set(world.projectiles.map((q) => q.id)).size, world.projectiles.length)
    assert.ok(world.projectiles.length >= 1)
  }
})

test('T4 화면 밖에서는 타이머가 흐르지 않는다', () => {
  for (const [cameraX, x] of [[0, 641], [500, 499]]) {
    const world = setup(x === 641 ? 441 : 699, { cameraX })
    const e = addEnemy(world, 'thrower', { x })
    run(world, 300)
    assert.equal(world.projectiles.length, 0, `x=${x}`)
    e.x = x === 641 ? 640 : 500
    world.player.x = x === 641 ? 440 : 700
    run(world, 119)
    assert.equal(world.projectiles.length, 0)
    run(world, 1)
    assert.equal(events(world, 'throw').length, 1)
  }
})

test('T5 후퇴는 월드 끝에서 멈추고, 움직이지 않는 적은 자르지 않는다', () => {
  const world = setup(100, { cameraX: 2560 })
  world.bossSpawned = true
  run(world, 1) // 웨이브 소진
  world.enemies.length = 0
  world.player.x = 3100
  const e = addEnemy(world, 'thrower', { x: 3185 })
  run(world, 10)
  assert.equal(e.x, WORLD_WIDTH - 14)
  const still = addEnemy(world, 'thrower', { x: 3300 })
  run(world, 1)
  assert.equal(still.x, 3300)
})

// ── boss ─────────────────────────────────────────────────────
/** 웨이브를 소진하고 적을 치운 world */
function clearedWorld(playerX) {
  const world = setup(playerX)
  run(world, 1)
  world.enemies.length = 0
  return world
}

test('B1 x>=2800 이고 적이 없으면 x=3100 에 보스가 한 번 나온다', () => {
  const world = clearedWorld(2800)
  assert.equal(world.bossSpawned, false)
  run(world, 1)
  assert.equal(world.enemies.length, 1)
  const b = world.enemies[0]
  assert.deepEqual([b.kind, b.x, b.y, b.w, b.h, b.hp, b.maxHp], ['boss', 3100, GROUND_Y, 60, 80, ENEMIES.boss.hp, ENEMIES.boss.hp])
  assert.equal(world.bossSpawned, true)
  assert.deepEqual(events(world, 'bossSpawn'), [{ type: 'bossSpawn', x: 3100, y: GROUND_Y }])
})

test('B2 적이 남아 있거나 x<2800 이면 없고, 제거 뒤에도 다시 나오지 않는다', () => {
  const low = clearedWorld(2799.9)
  run(low, 1)
  assert.equal(low.enemies.length, 0)
  assert.equal(low.bossSpawned, false)

  const busy = setup(2800)
  run(busy, 3)
  assert.equal(busy.enemies.filter((e) => e.kind === 'boss').length, 0)
  assert.equal(busy.bossSpawned, false)

  const world = clearedWorld(2800)
  run(world, 1)
  world.enemies.length = 0
  run(world, 3)
  assert.equal(world.enemies.length, 0)
  assert.equal(events(world, 'bossSpawn').length, 1)
})

test('B2b 적이 딱 한 마리만 남아 있어도 보스는 나오지 않고, 그 적이 빠진 뒤에 나온다', () => {
  const world = clearedWorld(2800)
  const last = addEnemy(world, 'grunt', { x: 2600 })
  run(world, 1)
  assert.equal(world.bossSpawned, false)
  assert.deepEqual(world.enemies, [last])

  world.enemies.length = 0
  run(world, 1)
  assert.equal(world.bossSpawned, true)
  assert.equal(world.enemies.filter((e) => e.kind === 'boss').length, 1)
})

/** player x=100, 보스 x=400 (왼쪽을 본다) */
function bossFight(hp = ENEMIES.boss.hp, x = 400, playerX = 100) {
  const world = setup(playerX)
  world.bossSpawned = true
  const b = addEnemy(world, 'boss', { x, hp, maxHp: ENEMIES.boss.hp })
  return { world, b }
}

/** n 번째 갱신까지 돌린다 */
const until = (ctx, n) => {
  ctx.n ??= 0
  run(ctx.world, n - ctx.n)
  ctx.n = n
}

test('B3 준비 뒤 돌진과 내려치기를 번갈아 쓴다', () => {
  const ctx = bossFight()
  const { b } = ctx
  until(ctx, 167)
  assert.equal(b.attack, null)
  assert.equal(b.x, 400)
  assert.equal(b.state, 'windup')
  assert.equal(b.facing, -1)
  until(ctx, 168) // 2.0 + 0.8초
  assert.equal(b.attack.active, true)
  assert.equal(b.attack.knockback, 260)
  assert.equal(b.state, 'walk')
  near(b.x, 400 - 220 * DT)
  until(ctx, 215)
  assert.equal(b.attack.active, true)
  near(b.x, 400 - 176)
  until(ctx, 216)
  assert.equal(b.attack, null)
  near(b.x, 224)
  until(ctx, 383)
  assert.equal(b.attack, null)
  until(ctx, 384) // 내려치기
  assert.equal(b.attack.knockback, 200)
  assert.equal(b.state, 'punch')
  near(b.x, 224)
  until(ctx, 395)
  assert.equal(b.attack.active, true)
  until(ctx, 396)
  assert.equal(b.attack, null)
  until(ctx, 564)
  assert.equal(b.attack.knockback, 260)
})

test('B4 상자·damage·새 id, 월드 끝에서 돌진 종료', () => {
  const ctx = bossFight()
  const { b } = ctx
  until(ctx, 168)
  const charge = b.attack
  assert.equal(charge.damage, ENEMIES.boss.damage)
  assert.deepEqual(charge.hitIds, [])
  near(charge.box.x, b.x - 60) // 왼쪽을 본다: 몸 중심(30) 앞에 돌진 상자 30
  assert.deepEqual([charge.box.y, charge.box.w, charge.box.h], [GROUND_Y - 70, 60, 60])
  charge.hitIds.push(1)
  until(ctx, 384)
  const slam = b.attack
  assert.notEqual(slam.id, charge.id)
  assert.deepEqual(slam.hitIds, [])
  assert.equal(slam.damage, ENEMIES.boss.damage)
  near(slam.box.x, b.x - 86) // 몸 중심(30) 앞에 내려치기 상자 56
  assert.deepEqual([slam.box.y, slam.box.w, slam.box.h], [GROUND_Y - 60, 86, 60])

  const edge = bossFight(ENEMIES.boss.hp, 100, 40)
  until(edge, 200)
  assert.equal(edge.b.x, 30)
  assert.equal(edge.b.attack, null)
})

test('B5 hp 50% 이하(같음 포함)는 간격 1.3초', () => {
  const one = bossFight(ENEMIES.boss.hp / 2 + 1)
  until(one, 126)
  assert.equal(one.b.attack, null)
  until(one, 168)
  assert.ok(one.b.attack)
  const two = bossFight(ENEMIES.boss.hp / 2)
  until(two, 125)
  assert.equal(two.b.attack, null)
  until(two, 126)
  assert.ok(two.b.attack)
})

test('B6 2페이즈 행동마다 투사체 3발과 throw, 1페이즈에는 없다', () => {
  const one = bossFight(ENEMIES.boss.hp / 2 + 1)
  until(one, 600)
  assert.equal(one.world.projectiles.length, 0)
  assert.equal(events(one.world, 'throw').length, 0)

  const two = bossFight(ENEMIES.boss.hp / 2)
  until(two, 125)
  assert.equal(two.world.projectiles.length, 0)
  until(two, 126)
  const shots = two.world.projectiles
  assert.deepEqual(shots.map((p) => p.vy), [-60, 0, 60])
  for (const p of shots) {
    assert.deepEqual([p.x, p.y, p.vx, p.w, p.h, p.damage, p.dead], [370, GROUND_Y - 44, -180, 10, 10, ENEMIES.boss.damage, false])
  }
  assert.equal(new Set(shots.map((p) => p.id)).size, 3)
  assert.equal(events(two.world, 'throw').length, 1)
  until(two, 299)
  assert.equal(events(two.world, 'throw').length, 1)
  until(two, 300) // 내려치기도 3발
  assert.equal(events(two.world, 'throw').length, 2)
  assert.equal(two.world.projectiles.filter((p) => p.x > 150).length, 3)
})

test('B7 hurt 여도 타이머와 돌진이 끊기지 않고 state 가 복귀한다', () => {
  const ctx = bossFight()
  const { b } = ctx
  const hit = () => Object.assign(b, { state: 'hurt', stateTime: 0, vx: 500 })
  until(ctx, 150)
  hit()
  until(ctx, 151)
  assert.equal(b.state, 'windup')
  assert.equal(b.x, 400)
  until(ctx, 168)
  assert.equal(b.attack.active, true)
  const attack = b.attack
  until(ctx, 190)
  hit()
  until(ctx, 191)
  assert.equal(b.state, 'walk')
  assert.equal(b.attack, attack)
  near(b.x, 400 - 220 * DT * 24)
  until(ctx, 216)
  assert.equal(b.attack, null)
  near(b.x, 224)
})

// ── hurt · 제거 · 규약 ───────────────────────────────────────
/** 2.3 이 하는 피격 표시 */
const hurt = (e, vx = 0) => Object.assign(e, { state: 'hurt', stateTime: 0, vx })

test('H1 grunt 는 hurt 0.3초 동안 공격을 버리고 미끄러진 뒤 idle 로 복귀한다', () => {
  const world = setup(100)
  const e = addEnemy(world, 'grunt', { x: 130 })
  run(world, 25)
  assert.ok(e.attack)
  hurt(e, 120)
  run(world, 1)
  assert.equal(e.attack, null)
  run(world, 16)
  assert.equal(e.state, 'hurt')
  near(e.x, 141)
  assert.equal(e.vx, 0)
  run(world, 1)
  assert.equal(e.state, 'idle')
  run(world, 1)
  assert.equal(e.state, 'walk')
  // 다시 접근해 처음부터 준비한다
  run(world, 4)
  near(e.x, 136)
  assert.equal(e.attack, null)
  run(world, 23)
  assert.equal(e.attack, null)
  run(world, 3)
  assert.equal(e.state, 'punch')
})

test('H2 thrower 의 투척 타이머는 hurt 동안 멈춘다', () => {
  const world = setup(100)
  const e = addEnemy(world, 'thrower', { x: 300 })
  run(world, 100)
  hurt(e)
  run(world, 17)
  assert.equal(e.state, 'hurt')
  run(world, 1)
  assert.equal(e.state, 'idle')
  run(world, 19)
  assert.equal(world.projectiles.length, 0)
  run(world, 1)
  assert.equal(world.projectiles.length, 1)
})

test('R1 dead 인 적은 0.6초에 제거되고 그동안 공격하지 않는다', () => {
  const world = setup(100)
  const e = addEnemy(world, 'grunt', { x: 130 })
  run(world, 25)
  Object.assign(e, { dead: true, state: 'down', vx: 200 })
  run(world, 1)
  assert.equal(e.attack, null)
  assert.equal(e.vx, 0)
  run(world, 35)
  assert.deepEqual(world.enemies, [e])
  assert.equal(e.state, 'down')
  assert.equal(e.x, 130)
  assert.equal(e.attack, null)
  run(world, 1)
  assert.equal(world.enemies.length, 0)
})

test('R1b down 인 적은 AI 와 이동이 멈춘다', () => {
  const world = setup(100)
  const e = addEnemy(world, 'grunt', { x: 400, state: 'down', vx: 50 })
  run(world, 60)
  assert.equal(e.x, 400)
  assert.equal(e.state, 'down')
  assert.equal(e.attack, null)
})

test('R2 dead 이거나 월드 밖으로 나간 투사체는 제거하고 걸친 것은 남긴다', () => {
  const world = setup(100)
  const shot = (over) => ({ id: nextId(), x: 500, y: 270, vx: 0, vy: 0, w: 10, h: 10, damage: 6, dead: false, ...over })
  const keep = [
    shot(), shot({ x: -5 }), shot({ x: WORLD_WIDTH + 5 }), shot({ y: GROUND_Y + 5 }), shot({ y: -5 }),
    shot({ x: -8, vx: 180 }), // 이동 뒤에는 걸친다
  ]
  const drop = [
    shot({ dead: true }), shot({ x: -6 }), shot({ x: WORLD_WIDTH + 6 }), shot({ y: GROUND_Y + 6 }), shot({ y: -6 }),
    shot({ x: -3, vx: -180 }), // 이동 뒤에 완전히 나간다
  ]
  world.projectiles.push(...drop, ...keep)
  run(world, 1)
  assert.deepEqual(world.projectiles.map((p) => p.id), keep.map((p) => p.id))
})

test('O1 playing 이 아니면 아무것도 바뀌지 않고 타이머도 흐르지 않는다', () => {
  for (const status of ['title', 'paused', 'clear', 'gameover']) {
    const world = setup(100)
    addEnemy(world, 'thrower', { x: 300 })
    run(world, 100)
    world.status = status
    world.player.x = 2900
    world.projectiles.push({ id: nextId(), x: -100, y: 270, vx: 180, vy: 0, w: 10, h: 10, damage: 6, dead: true })
    const before = structuredClone(world)
    run(world, 200)
    assert.deepEqual(world, before, status)
    world.status = 'playing'
    world.player.x = 100
    world.projectiles.length = 0
    run(world, 19)
    assert.equal(world.projectiles.length, 0, status)
    run(world, 1)
    assert.equal(world.projectiles.length, 1, status)
  }
  const none = createWorld()
  none.status = 'playing'
  updateEnemies(none, DT)
  assert.equal(none.enemies.length, 0)
})

/** 세 종류가 모두 오래 움직이는 world */
function busy() {
  const world = setup(100)
  world.bossSpawned = true
  addEnemy(world, 'grunt', { x: 300 })
  addEnemy(world, 'thrower', { x: 320 })
  addEnemy(world, 'boss', { x: 500, hp: 100, maxHp: 300 })
  return world
}

test('O2 player, hp·dead·invuln, score·lives·status 를 바꾸지 않는다', () => {
  const world = busy()
  const player = structuredClone(world.player)
  const owned = () => world.enemies.map((e) => [e.hp, e.maxHp, e.dead, e.invuln])
  const before = owned()
  for (let i = 0; i < 900; i++) {
    run(world, 1)
    assert.ok(world.enemies.every((e) => e.state !== 'hurt' && e.state !== 'down'))
  }
  assert.deepEqual(world.player, player)
  assert.deepEqual(owned(), before)
  assert.deepEqual([world.score, world.lives, world.status], [0, 3, 'playing'])
})

test('O3 같은 입력이면 같은 결과, 반환값 없음, stateTime 증가', () => {
  const strip = (w) => JSON.parse(JSON.stringify(w, (k, v) => (k === 'id' ? 0 : v)))
  const a = busy()
  const b = busy()
  assert.equal(updateEnemies(a, DT), undefined)
  updateEnemies(b, DT)
  run(a, 600)
  run(b, 600)
  assert.deepEqual(strip(a), strip(b))

  const world = setup(100)
  const e = addEnemy(world, 'grunt', { x: 400 })
  run(world, 1) // idle → walk: 0 으로
  assert.equal(e.stateTime, 0)
  run(world, 30)
  near(e.stateTime, 30 * DT)
})

test('R1c dead 인 적의 state 는 건드리지 않는다(down 으로 바꾸는 것은 2.3)', () => {
  const world = setup(100)
  const e = addEnemy(world, 'grunt', { x: 400, dead: true })
  run(world, 10)
  assert.equal(e.state, 'idle')
})

// ── 준비 동작 ────────────────────────────────────────────────
test('P1 grunt 의 준비 0.4초는 windup, 판정은 punch, 대기는 idle 로 드러난다', () => {
  const world = setup(100)
  const e = addEnemy(world, 'grunt', { x: 130 })
  const seen = []
  for (let n = 0; n <= 60; n++) {
    run(world, 1)
    seen[n] = e.state
  }
  assert.deepEqual([...new Set(seen.slice(0, 24))], ['windup'])
  assert.deepEqual([...new Set(seen.slice(24, 30))], ['punch'])
  assert.deepEqual([...new Set(seen.slice(30))], ['idle'])
})

test('P2 보스의 대기는 idle, 준비 0.8초는 windup 으로 드러난다', () => {
  const ctx = bossFight()
  const seen = []
  for (let n = 1; n <= 168; n++) {
    until(ctx, n)
    seen[n] = ctx.b.state
  }
  assert.deepEqual([...new Set(seen.slice(1, 120))], ['idle'])
  assert.deepEqual([...new Set(seen.slice(120, 168))], ['windup'])
  assert.equal(seen[168], 'walk')
})

test('B8 보스 상자는 오른쪽을 볼 때 몸 중심에서 시작하고 여러 프레임에 걸쳐 커지지 않는다', () => {
  const world = setup(700)
  world.bossSpawned = true
  const b = addEnemy(world, 'boss', { x: 400 })
  const widths = new Set()
  for (let i = 0; i < 168 + 40; i++) {
    run(world, 1)
    if (!b.attack) continue
    assert.equal(b.facing, 1)
    near(b.attack.box.x, b.x)
    widths.add(b.attack.box.w)
  }
  assert.deepEqual([...widths], [60])
})
