// 모듈을 따로 만들면서 생긴 어긋남을 잡는 시험. 가짜 world 가 아니라 실제 모듈을 함께 돌린다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, createEntity } from '../src/world.js'
import { createPlayer, updatePlayer } from '../src/player.js'
import { updateEnemies } from '../src/enemies.js'
import { resolveCombat } from '../src/combat.js'
import { drawWorld } from '../src/render.js'
import { newGame, stepGame } from '../src/game.js'
import { createInput, handleKeyEvent } from '../src/input.js'
import { createBot, NONE, inp } from './bot.js'
import { DT, GROUND_Y, PLAYER, ENEMIES } from '../src/config.js'

const INPUT = Object.freeze({
  left: false, right: false, down: false, jumpPressed: false, punchPressed: false, kickPressed: false,
})

/** 규격의 몸 상자. 앉은 플레이어만 높이가 PLAYER.crouchH 다 */
function bodyBox(e) {
  const h = e.kind === 'player' && e.state === 'crouch' ? PLAYER.crouchH : e.h
  return { x: e.x - e.w / 2, y: e.y - h, w: e.w, h }
}
const shotBox = (p) => ({ x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h })
/** 변이 맞닿기만 한 경우는 겹침이 아니다 */
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** thrower 한 마리와 마주 선 플레이어를 6초 돌려 투사체가 몸에 닿은 프레임 수를 센다 */
function framesHitByShots(input) {
  const world = createWorld()
  world.status = 'playing'
  world.player = createPlayer()
  world.player.x = 200 // 첫 등장 기준(300) 앞이라 다른 적은 나오지 않는다
  world.enemies.push(createEntity({ kind: 'thrower', x: 400, y: GROUND_Y, w: 28, h: 52, hp: ENEMIES.thrower.hp }))
  let hits = 0
  let shots = 0
  for (let i = 0; i < 360; i++) {
    updatePlayer(world, input, DT)
    updateEnemies(world, DT)
    shots += world.events.filter((e) => e.type === 'throw').length
    for (const p of world.projectiles) if (overlap(shotBox(p), bodyBox(world.player))) hits++
    world.events.length = 0
  }
  assert.ok(shots >= 2, '투사체가 날아오지 않았다')
  return hits
}

test('서 있으면 thrower 의 투사체에 맞는다', () => {
  assert.ok(framesHitByShots(INPUT) > 0)
})

test('앉으면 thrower 의 투사체가 머리 위로 지나간다', () => {
  assert.equal(framesHitByShots({ ...INPUT, down: true }), 0)
})

// ── 4.1: 플레이 테스트에서 찾은 결함과 시험 항목 ─────────────────
/** 그리기 호출을 [색, 좌표] 문자열로 적는 가짜 ctx */
function drawLog(world) {
  const log = []
  const props = {}
  const ctx = new Proxy({}, {
    get: (_, key) => (key in props ? props[key] : (...args) => log.push(`${String(key)} ${args.join()} ${props.fillStyle}`)),
    set: (_, key, value) => { props[key] = value; return true },
  })
  drawWorld(ctx, world)
  return log
}

/** 플레이어 하나와 적들이 선 playing world. bossSpawned 를 세워 보스가 저절로 나오지 않게 한다 */
function arena(playerX, ...enemies) {
  const world = createWorld()
  world.status = 'playing'
  world.player = createPlayer()
  world.player.x = playerX
  world.bossSpawned = true
  world.enemies.push(...enemies)
  return world
}
const SIZES = { grunt: [28, 52], thrower: [28, 52], boss: [60, 80] }
const enemy = (kind, x, over = {}) => createEntity({
  kind, x, y: GROUND_Y, w: SIZES[kind][0], h: SIZES[kind][1], hp: ENEMIES[kind].hp, ...over,
})

/**
 * 실제 2.1·2.2·2.3 을 규격 순서로 한 번 돌리고 이번 갱신의 playerHurt 수를 돌려준다.
 * 플레이어 x 가 웨이브 기준을 넘어도 장면의 적만 남긴다(웨이브는 이 시험의 대상이 아니다).
 */
function tick(world, input = INPUT) {
  const cast = world.enemies.slice()
  updatePlayer(world, input, DT)
  updateEnemies(world, DT)
  world.enemies = world.enemies.filter((e) => cast.includes(e))
  resolveCombat(world, DT)
  const hurts = world.events.filter((e) => e.type === 'playerHurt').length
  world.events.length = 0
  return hurts
}

for (const [kind, x] of [['grunt', 236], ['boss', 280]]) {
  test(`D1 ${kind} 의 준비 동작(windup)은 idle 과 다르게 그려진다`, () => {
    const world = arena(200, enemy(kind, x))
    const e = world.enemies[0]
    for (let i = 0; i < 300 && e.state !== 'windup'; i++) tick(world)
    assert.equal(e.state, 'windup')
    const windup = drawLog(world)
    e.state = 'idle'
    assert.notDeepEqual(windup, drawLog(world))
  })
}

test('D2 보스와 겹쳐 서 있어도 맞는다(왼쪽·오른쪽 끝, 양방향)', () => {
  const safe = []
  for (const [bossX, offsets] of [
    [1500, [-16, 0, 2, 16]],
    [3170, [-16, 0, 2, 16]], // 오른쪽 끝(플레이어 3186 까지)
    [30, [-16, 0, 2, 16]], // 왼쪽 끝(플레이어 14 까지)
  ]) {
    for (const offset of offsets) {
      for (const facing of [1, -1]) {
        const world = arena(bossX + offset, enemy('boss', bossX, { facing }))
        let hurts = 0
        for (let i = 0; i < 600; i++) hurts += tick(world)
        if (hurts === 0) safe.push(`boss ${bossX} facing ${facing} offset ${offset}`)
      }
    }
  }
  assert.deepEqual(safe, [])
})

/** 보스를 n 번째(0 돌진, 1 내려치기) 준비 동작 첫 갱신까지 돌린다. 그동안 플레이어는 멀리 있다 */
function bossAtWindup(n) {
  const world = arena(200, enemy('boss', 1500))
  const boss = world.enemies[0]
  let seen = 0
  let before = boss.state
  for (let i = 0; i < 1200; i++) {
    world.player.x = boss.x - 600
    tick(world)
    if (boss.state === 'windup' && before !== 'windup' && seen++ === n) return { world, boss }
    before = boss.state
  }
  assert.fail('준비 동작이 오지 않았다')
}

for (const [n, name] of [[0, '돌진'], [1, '내려치기']]) {
  test(`D2 보스 ${name}: 등 뒤 20px 이상은 그 휘두름에 맞지 않는다`, () => {
    for (const behind of [20, 40]) {
      const { world, boss } = bossAtWindup(n)
      world.player.x = boss.x - boss.facing * behind
      let hurts = 0
      for (let i = 0; i < 48 + 48; i++) hurts += tick(world) // 준비 0.8초 + 행동(최대 0.8초)
      assert.equal(hurts, 0, `behind ${behind}`)
    }
  })

  test(`회피 보스 ${name}: 80px 에서 준비 동작을 보고 0.25초 뒤 물러나면 안 맞고, 가만히 있으면 맞는다`, () => {
    for (const [retreat, expectHit] of [[true, false], [false, true]]) {
      const { world, boss } = bossAtWindup(n)
      const facing = boss.facing
      world.player.x = boss.x + facing * 80
      const away = facing === 1 ? { ...INPUT, right: true } : { ...INPUT, left: true }
      let hurts = 0
      for (let i = 1; i < 48 + 48; i++) hurts += tick(world, retreat && i >= 15 ? away : INPUT)
      assert.equal(hurts > 0, expectHit, retreat ? '물러남' : '가만히')
    }
  })
}

test('회피 grunt: 36px 에서 준비 동작을 보고 0.25초 뒤 물러나면 안 맞고, 가만히 있으면 맞는다', () => {
  for (const [retreat, expectHit] of [[true, false], [false, true]]) {
    const world = arena(200, enemy('grunt', 236))
    let hurts = tick(world)
    assert.equal(world.enemies[0].state, 'windup')
    for (let i = 1; i < 90; i++) hurts += tick(world, retreat && i >= 15 ? { ...INPUT, left: true } : INPUT)
    assert.equal(hurts > 0, expectHit, retreat ? '물러남' : '가만히')
  }
})

test('항목1 동시 입력: →+Z, →+Space, Space 직후 X, ↓+Z, ←+→', () => {
  /** 실제 input.js 로 키를 누르고 stepGame 에 넣는다 */
  function session() {
    const keys = createInput()
    let world = newGame()
    world.status = 'playing'
    const press = (code) => handleKeyEvent(keys, { type: 'keydown', code, preventDefault() {} })
    const step = () => (world = stepGame(world, keys.sample(), DT))
    return { press, step, player: () => world.player }
  }
  const a = session()
  a.press('ArrowRight'); a.press('KeyZ'); a.step()
  assert.equal(a.player().state, 'punch', '→+Z')
  const b = session()
  b.press('ArrowRight'); b.press('Space'); b.step()
  assert.equal(b.player().state, 'jump', '→+Space')
  assert.ok(b.player().vx > 0, '→+Space 는 앞으로 뛴다')
  b.press('KeyX'); b.step()
  assert.equal(b.player().state, 'jumpkick', 'Space→X')
  const c = session()
  c.press('ArrowDown'); c.step()
  c.press('KeyZ'); c.step()
  assert.equal(c.player().state, 'punch', '↓+Z')
  const d = session()
  const x = d.player().x
  d.press('ArrowLeft'); d.press('ArrowRight'); d.step(); d.step()
  assert.equal(d.player().x, x, '←+→ 는 멈춘다')
  assert.equal(d.player().state, 'idle')
})

test('항목2 월드 양끝: 왼쪽 14, 오른쪽 3186 에서 더 나가지 않는다', () => {
  for (const [start, key, end] of [[80, 'left', 14], [3100, 'right', 3186]]) {
    const world = arena(start)
    for (let i = 0; i < 120; i++) tick(world, { ...INPUT, [key]: true })
    assert.equal(world.player.x, end, key)
  }
})

/** 플레이어 몸에 멈춰 있는 투사체를 놓아 다음 갱신에 맞게 한다 */
function dropShot(world, id) {
  const p = world.player
  world.projectiles.push({ id, x: p.x, y: p.y - 30, vx: 0, vy: 0, w: 10, h: 10, damage: 6, dead: false })
}

test('항목2 점프 중 피격: hurt 로 바뀌었다가 착지해 idle 로 돌아온다', () => {
  const world = arena(200, enemy('boss', 900))
  tick(world, { ...INPUT, jumpPressed: true })
  for (let i = 0; i < 5; i++) tick(world)
  const p = world.player
  assert.ok(p.y < GROUND_Y)
  dropShot(world, 9001)
  assert.equal(tick(world), 1)
  assert.equal(p.state, 'hurt')
  for (let i = 0; i < 120; i++) tick(world)
  assert.equal(p.y, GROUND_Y)
  assert.equal(p.state, 'idle')
})

test('항목2 공격 중 피격: 진행하던 펀치가 취소된다', () => {
  const world = arena(200)
  tick(world, { ...INPUT, punchPressed: true })
  const p = world.player
  assert.ok(p.attack)
  dropShot(world, 9002)
  assert.equal(tick(world), 1)
  assert.equal(p.attack, null)
  assert.equal(p.state, 'hurt')
})

test('항목2 적 3마리가 같은 갱신에 때려도 hp 는 한 번만 준다', () => {
  const world = arena(200, enemy('grunt', 230), enemy('grunt', 232), enemy('grunt', 234))
  let hurts = 0
  for (let i = 0; i < 30; i++) hurts += tick(world)
  assert.equal(hurts, 1)
  assert.equal(world.player.hp, PLAYER.hp - ENEMIES.grunt.damage)
})

/** 새 게임 상태인지 */
function assertFresh(world) {
  assert.deepEqual(
    [world.status, world.score, world.lives, world.time, world.player.hp, world.player.x, world.enemies.length, world.projectiles.length, world.bossSpawned],
    ['playing', 0, PLAYER.lives, 0, PLAYER.hp, 80, 0, 0, false],
  )
}

/** title 에서 Enter 를 눌러 시작한 게임 */
const startedGame = () => stepGame(newGame(), inp({ startPressed: true }), DT)

test('항목5 gameover → Enter 를 3번 이어도 매번 새 게임이다', () => {
  let world = startedGame()
  for (let round = 0; round < 3; round++) {
    world.player.x = 300
    for (let i = 0; i < 5400 && world.status === 'playing'; i++) {
      world = stepGame(world, NONE, DT)
      world.events.length = 0
    }
    assert.equal(world.status, 'gameover', `${round + 1}번째`)
    world = stepGame(world, inp({ startPressed: true }), DT)
    assertFresh(world)
  }
})

test('항목5 clear → Enter 를 3번 이어도 매번 새 게임이고 다시 clear 된다', () => {
  let world = startedGame()
  for (let round = 0; round < 3; round++) {
    const bot = createBot()
    bot(world) // 첫 입력(Enter)은 이미 playing 이라 버린다
    for (let i = 0; i < 36000 && world.status === 'playing'; i++) {
      world = stepGame(world, bot(world), DT)
      world.events.length = 0
    }
    assert.equal(world.status, 'clear', `${round + 1}번째`)
    world = stepGame(world, inp({ startPressed: true }), DT)
    assertFresh(world)
  }
})
