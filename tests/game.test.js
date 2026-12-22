// 게임 통합(작업 3.1) 시험: src/game.js(상태 전환·프레임 순서·카메라·고정 간격 시계), src/input.js(키 입력 변환),
// 60초 헤드리스 실행, 봇으로 title→clear 흐름, 그리고 index.html·main.js 의 정적 연결.
// 진짜 네 모듈(2.1~2.3 + world)을 이어 붙인 stepGame 을 부른다. 가짜 모듈은 없다.
// 시험은 stepGame 이 돌려준 world 를 받아 쓴다 — 새 게임이면 새 객체이기 때문이다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import {
  newGame, stepGame, centerCamera, pauseIfPlaying, MAX_CATCHUP_STEPS, advanceClock, runFrame, presentFrame,
} from '../src/game.js'
import { KEY_MAP, PREVENT_DEFAULT_CODES, emptyInput, createInput, handleKeyEvent } from '../src/input.js'
import { createEntity } from '../src/world.js'
import { WAVES } from '../src/enemies.js'
import { DT, GROUND_Y, PLAYER, SCREEN_WIDTH, CAMERA_MAX_X, STATUSES, SCORE } from '../src/config.js'

const NONE = Object.freeze({
  left: false, right: false, down: false,
  jumpPressed: false, punchPressed: false, kickPressed: false,
  startPressed: false, pausePressed: false, mutePressed: false,
})
const inp = (over = {}) => ({ ...NONE, ...over })
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps

/** playing 상태로 바로 시작하는 world. player 필드는 props 로 덮어쓴다 */
function playing(props = {}) {
  const world = newGame()
  world.status = 'playing'
  Object.assign(world.player, props)
  return world
}

function grunt(props = {}) {
  return createEntity({ kind: 'grunt', x: 400, w: 28, h: 52, hp: 30, ...props })
}

/** frames 번 stepGame 을 부른다. 함수를 넘기면 번호(0부터)로 입력을 만든다. 돌려준 world 를 돌려준다 */
function run(world, frames, make = NONE) {
  for (let i = 0; i < frames; i++) world = stepGame(world, typeof make === 'function' ? make(i) : make, DT)
  return world
}

/** 모든 필드를 채운 world. status 만 정한다 */
function busy(status) {
  const world = newGame()
  world.status = status
  world.player.x = 1000
  world.enemies.push(grunt({ x: 1400 }), grunt({ x: 1450 }))
  world.projectiles.push({ id: 999999, x: 1200, y: 270, vx: -180, vy: 0, w: 10, h: 10, damage: 6, dead: false })
  world.events.push({ type: 'hit', x: 1, y: 2 })
  world.score = 1200
  world.lives = 2
  world.time = 33
  world.cameraX = 900
  return world
}

const count = (events, type) => events.filter((e) => e.type === type).length

// ── N. newGame ───────────────────────────────────────────────
test('N1 newGame 은 title world 다: player 가 채워지고 나머지는 시작값이다', () => {
  const world = newGame()
  assert.equal(world.status, 'title')
  const p = world.player
  assert.equal(p.kind, 'player')
  assert.equal(p.x, 80)
  assert.equal(p.y, 300)
  assert.equal(p.hp, 100)
  assert.equal(p.maxHp, 100)
  assert.equal(p.state, 'idle')
  assert.equal(p.attack, null)
  assert.deepEqual(world.enemies, [])
  assert.deepEqual(world.projectiles, [])
  assert.deepEqual(world.events, [])
  assert.equal(world.score, 0)
  assert.equal(world.lives, 3)
  assert.equal(world.cameraX, 0)
  assert.equal(world.time, 0)
  assert.equal(world.bossSpawned, false)
})

test('N2 newGame 을 두 번 부르면 world·player·배열 어느 것도 공유하지 않는다', () => {
  const a = newGame()
  const b = newGame()
  assert.notEqual(a, b)
  assert.notEqual(a.player, b.player)
  assert.notEqual(a.player.id, b.player.id)
  for (const key of ['enemies', 'projectiles', 'events']) assert.notEqual(a[key], b[key], key)
})

// ── F. 프레임 순서 ───────────────────────────────────────────
test('F1 title·paused·clear·gameover 에서는 1~4 를 모두 건너뛴다(60갱신 동안 world 불변)', () => {
  for (const status of ['title', 'paused', 'clear', 'gameover']) {
    const world = busy(status)
    const before = structuredClone(world)
    const after = run(world, 60, inp({ right: true, punchPressed: true, jumpPressed: true }))
    assert.equal(after, world, status + ': 같은 world')
    assert.deepEqual(after, before, status + ': 내용 불변')
  }
})

test('F2 1 → 3: 플레이어 공격이 켜지는 같은 갱신에 hit 이 나온다', () => {
  let world = playing({ x: 200 })
  world.enemies.push(grunt({ x: 236, facing: -1 }))
  let activeAt = -1
  let hitAt = -1
  for (let i = 0; i < 30 && (activeAt < 0 || hitAt < 0); i++) {
    world = stepGame(world, i === 0 ? inp({ punchPressed: true }) : NONE, DT)
    if (activeAt < 0 && world.player.attack?.active === true) activeAt = i
    if (hitAt < 0 && count(world.events, 'hit') > 0) hitAt = i
    world.events.length = 0
  }
  assert.ok(activeAt >= 0, '공격이 켜진다')
  assert.equal(hitAt, activeAt, '판정이 같은 갱신에 일어난다')
})

test('F3 2 → 3: 적 공격이 켜지는 같은 갱신에 playerHurt 가 나온다', () => {
  let world = playing({ x: 200 })
  world.enemies.push(grunt({ x: 230, facing: -1 }))
  let activeAt = -1
  let hurtAt = -1
  for (let i = 0; i < 80 && (activeAt < 0 || hurtAt < 0); i++) {
    world = stepGame(world, NONE, DT)
    if (activeAt < 0 && world.enemies.some((e) => e.attack?.active === true)) activeAt = i
    if (hurtAt < 0 && count(world.events, 'playerHurt') > 0) hurtAt = i
    world.events.length = 0
  }
  assert.ok(activeAt >= 0, '적 공격이 켜진다')
  assert.equal(hurtAt, activeAt, '판정이 같은 갱신에 일어난다')
  assert.ok(world.player.hp < PLAYER.hp)
})

test('F4 1 → 2: 플레이어가 먼저 움직여 300 을 넘은 같은 갱신에 웨이브가 나온다', () => {
  let world = playing({ x: 299 })
  world = stepGame(world, NONE, DT)
  assert.equal(world.enemies.length, 0, '입력 없이 x=299 에서는 안 나온다')
  world = stepGame(world, inp({ right: true }), DT)
  assert.ok(world.player.x >= 300)
  assert.equal(world.enemies.filter((e) => e.kind === 'grunt').length, 2, '넘는 갱신에 바로 나온다')
})

test('F5 2 → 4: 등장 위치는 직전 갱신의 cameraX 기준이다', () => {
  let world = playing({ x: 799 })
  world.cameraX = 479
  world = stepGame(world, inp({ right: true }), DT)
  assert.ok(world.enemies.length > 0)
  assert.ok(near(world.enemies[0].x, 479 + 680), 'x=' + world.enemies[0].x)
  assert.ok(near(world.cameraX, world.player.x - 320), '카메라는 갱신 뒤 값')
})

test('F6 1·3 → 4: 카메라는 갱신된 player.x 기준이다', () => {
  let world = playing({ x: 1000 })
  world = stepGame(world, inp({ right: true }), DT)
  assert.ok(world.player.x > 1000)
  assert.ok(near(world.cameraX, world.player.x - 320), 'cameraX=' + world.cameraX)
})

test('F7 time 은 playing 갱신마다 dt 씩만 늘고 그 밖의 status·전환 갱신에서는 불변이다', () => {
  const world = playing()
  assert.ok(near(run(world, 30).time, 30 * DT))
  for (const status of ['title', 'paused', 'clear', 'gameover']) {
    const w = busy(status)
    assert.equal(run(w, 10).time, 33, status)
  }
  // 전환 갱신: title+Enter, paused+P
  const t = stepGame(busy('title'), inp({ startPressed: true }), DT)
  assert.equal(t.time, 33, 'title+Enter')
  const p = stepGame(busy('paused'), inp({ pausePressed: true }), DT)
  assert.equal(p.time, 33, 'paused+P')
  const q = stepGame(busy('playing'), inp({ pausePressed: true }), DT)
  assert.equal(q.time, 33, 'playing+P')
  const c = stepGame(busy('clear'), inp({ startPressed: true }), DT)
  assert.equal(c.time, 0, 'clear+Enter 는 새 게임')
})

test('F8 stepGame 은 events 를 비우지 않고 배열도 바꾸지 않는다', () => {
  let world = playing({ x: 200 })
  world.enemies.push(grunt({ x: 236, facing: -1 }))
  const events = world.events
  world = run(world, 8, (i) => (i === 0 ? inp({ punchPressed: true }) : NONE))
  assert.equal(world.events, events, '같은 배열 객체')
  assert.ok(count(world.events, 'punch') >= 1, 'punch 가 남아 있다')
  assert.ok(count(world.events, 'hit') >= 1, 'hit 이 남아 있다')
})

test('F9 presentFrame 은 draw → play → 비우기 순이고 같은 배열을 비운다', () => {
  const world = playing()
  const events = world.events
  events.push({ type: 'hit', x: 1, y: 2 }, { type: 'punch', x: 3, y: 4 })
  const log = []
  presentFrame(
    world,
    (w) => log.push(['draw', w === world, w.events.length]),
    (ev) => log.push(['play', ev === events, ev.length]),
  )
  assert.deepEqual(log, [['draw', true, 2], ['play', true, 2]])
  assert.equal(world.events, events, '배열을 바꾸지 않는다')
  assert.equal(world.events.length, 0)
})

test('F10 combat 이 clear 로 바꾼 갱신에도 카메라와 time 이 갱신되고 다음 갱신은 아무것도 바꾸지 않는다', () => {
  let world = playing({ x: 200 })
  world.bossSpawned = true
  world.enemies.push(createEntity({ kind: 'boss', x: 236, facing: -1, w: 60, h: 80, hp: 1, maxHp: 300 }))
  let cleared = false
  for (let i = 0; i < 60 && !cleared; i++) {
    world.cameraX = 999 // 카메라가 이 갱신에서 다시 계산되는지 보려고 일부러 틀린 값을 둔다
    const before = world.time
    world = stepGame(world, i === 0 ? inp({ punchPressed: true }) : NONE, DT)
    if (world.status === 'clear') {
      cleared = true
      assert.ok(near(world.cameraX, centerCamera(world.player.x)), 'cameraX=' + world.cameraX)
      assert.ok(near(world.time, before + DT), 'time')
    }
  }
  assert.ok(cleared, '보스가 쓰러져 clear 가 된다')
  const snapshot = structuredClone(world)
  const next = stepGame(world, inp({ right: true, punchPressed: true }), DT)
  assert.equal(next, world)
  assert.deepEqual(next, snapshot)
})

test('F11 dt 를 2 * DT 로 주면 time 이 2 * DT 늘고 플레이어도 그만큼 움직인다(dt 를 고정값으로 쓰지 않는다)', () => {
  const world = stepGame(playing(), NONE, 2 * DT)
  assert.ok(near(world.time, 2 * DT), 'time=' + world.time)
  const moved = stepGame(playing({ x: 500 }), inp({ right: true }), 2 * DT)
  assert.ok(near(moved.player.x, 500 + PLAYER.speed * 2 * DT, 1e-6), 'x=' + moved.player.x)
  // 적의 이동(2.2)과 무적 시간 감소(2.3)에도 같은 dt 가 간다
  const scene = playing({ x: 200, invuln: 1 })
  scene.enemies.push(grunt({ x: 600, facing: -1 }))
  const after = stepGame(scene, NONE, 2 * DT)
  assert.ok(near(after.enemies[0].x, 600 - 70 * 2 * DT, 1e-6), 'grunt x=' + after.enemies[0].x)
  assert.ok(near(after.player.invuln, 1 - 2 * DT, 1e-9), 'invuln=' + after.player.invuln)
})

// ── S. status 전환과 새 게임 ─────────────────────────────────
test('S1 title + Enter → 같은 world 가 playing 이 된다. 전환 갱신에는 움직이지 않는다', () => {
  const world = busy('title')
  const before = structuredClone(world)
  const after = stepGame(world, inp({ startPressed: true, right: true }), DT)
  assert.equal(after, world, '같은 world 객체')
  assert.equal(after.status, 'playing')
  assert.deepEqual({ ...after, status: 'title' }, before, 'status 외 필드 그대로(player.x 포함)')
  // title 에서 전환을 일으키지 않는 입력
  const others = [
    { pausePressed: true }, { punchPressed: true }, { kickPressed: true }, { jumpPressed: true },
    { mutePressed: true }, { left: true }, { right: true }, { down: true },
  ]
  for (const over of others) {
    const w = busy('title')
    const snap = structuredClone(w)
    assert.deepEqual(stepGame(w, inp(over), DT), snap, JSON.stringify(over))
    assert.equal(w.status, 'title')
  }
})

test('S2 playing + P → paused, paused + P → playing(같은 world). 전환 갱신에는 움직이지 않는다', () => {
  let world = playing({ x: 500 })
  const same = world
  world = stepGame(world, inp({ pausePressed: true, right: true }), DT)
  assert.equal(world, same)
  assert.equal(world.status, 'paused')
  assert.equal(world.player.x, 500)
  world = stepGame(world, inp({ pausePressed: true, right: true }), DT)
  assert.equal(world, same)
  assert.equal(world.status, 'playing')
  assert.equal(world.player.x, 500, '해제 갱신에도 움직이지 않는다')
  world = stepGame(world, inp({ right: true }), DT)
  assert.ok(world.player.x > 500, '다음 갱신부터 움직인다')
})

test('S3 paused 에서 Enter·Z·방향·Space 는 효과 없고, playing 에서 Enter 는 전환·초기화 없이 정상 갱신이다', () => {
  const world = busy('paused')
  const before = structuredClone(world)
  const after = run(world, 120, (i) => [
    inp({ startPressed: true }), inp({ punchPressed: true }), inp({ left: true }),
    inp({ right: true }), inp({ down: true }), inp({ jumpPressed: true }), inp({ mutePressed: true }),
  ][i % 7])
  assert.equal(after, world)
  assert.deepEqual(after, before)

  const p = playing({ x: 500 })
  const w = stepGame(p, inp({ startPressed: true }), DT)
  assert.equal(w, p, '새 게임으로 바뀌지 않는다')
  assert.equal(w.status, 'playing')
  assert.equal(w.player.x, 500)
  assert.ok(near(w.time, DT), '정상 갱신이 일어났다')
})

test('S4 전환 표 전수: 5 status × {Enter, P, 둘 다, 없음}', () => {
  // [현재 status][입력] = [다음 status, 새 world 인가]
  const table = {
    title: { enter: ['playing', false], p: ['title', false], both: ['playing', false], none: ['title', false] },
    playing: { enter: ['playing', false], p: ['paused', false], both: ['paused', false], none: ['playing', false] },
    paused: { enter: ['paused', false], p: ['playing', false], both: ['playing', false], none: ['paused', false] },
    clear: { enter: ['playing', true], p: ['clear', false], both: ['playing', true], none: ['clear', false] },
    gameover: { enter: ['playing', true], p: ['gameover', false], both: ['playing', true], none: ['gameover', false] },
  }
  const inputs = {
    enter: inp({ startPressed: true }),
    p: inp({ pausePressed: true }),
    both: inp({ startPressed: true, pausePressed: true }),
    none: NONE,
  }
  assert.deepEqual(Object.keys(table).sort(), [...STATUSES].sort())
  for (const [status, row] of Object.entries(table)) {
    for (const [name, [next, fresh]] of Object.entries(row)) {
      const world = busy(status)
      const after = stepGame(world, inputs[name], DT)
      assert.equal(after.status, next, status + ' + ' + name)
      assert.equal(after !== world, fresh, status + ' + ' + name + ': 새 world 여부')
    }
  }
})

function assertFreshGame(world, label) {
  assert.equal(world.status, 'playing', label)
  assert.equal(world.score, 0, label)
  assert.equal(world.lives, 3, label)
  assert.deepEqual(world.enemies, [], label)
  assert.deepEqual(world.projectiles, [], label)
  assert.deepEqual(world.events, [], label)
  assert.equal(world.bossSpawned, false, label)
  assert.equal(world.cameraX, 0, label)
  assert.equal(world.time, 0, label)
  const p = world.player
  assert.equal(p.kind, 'player', label)
  assert.equal(p.x, 80, label)
  assert.equal(p.y, GROUND_Y, label)
  assert.equal(p.hp, 100, label)
  assert.equal(p.state, 'idle', label)
  assert.equal(p.attack, null, label)
  assert.equal(p.invuln, 0, label)
}

test('S5 clear + Enter → 새 world 에서 새 게임이 시작되고 옛 world 는 그대로다', () => {
  const old = busy('clear')
  old.bossSpawned = true
  old.projectiles.push({ id: 999998, x: 1300, y: 270, vx: -180, vy: 0, w: 10, h: 10, damage: 6, dead: false })
  old.enemies.push(grunt({ x: 1500 }))
  old.events.push({ type: 'clear', x: 1, y: 2 })
  const oldPlayer = old.player
  const snapshot = structuredClone(old)
  const fresh = stepGame(old, inp({ startPressed: true }), DT)
  assert.notEqual(fresh, old)
  assertFreshGame(fresh, 'clear')
  assert.notEqual(fresh.player, oldPlayer)
  assert.notEqual(fresh.player.id, oldPlayer.id)
  assert.deepEqual(old, snapshot, '옛 world 는 바뀌지 않았다')
  assert.equal(old.status, 'clear')
  assert.equal(old.score, 1200)
})

test('S6 gameover + Enter → 새 게임. 그 밖의 입력은 효과 없고 Enter 는 한 번만 먹는다', () => {
  for (const over of [{ pausePressed: true }, { punchPressed: true }, { left: true }, { right: true }, { mutePressed: true }]) {
    const w = busy('gameover')
    const snap = structuredClone(w)
    assert.deepEqual(stepGame(w, inp(over), DT), snap, JSON.stringify(over))
  }
  const old = busy('gameover')
  const fresh = stepGame(old, inp({ startPressed: true }), DT)
  assert.notEqual(fresh, old)
  assertFreshGame(fresh, 'gameover')
  assert.equal(old.status, 'gameover')
  // 다음 갱신은 일반 playing 갱신: 같은 world, 한 번 더 Enter 를 눌러도 또 새 게임이 되지 않는다
  const next = stepGame(fresh, inp({ startPressed: true }), DT)
  assert.equal(next, fresh)
  assert.equal(next.status, 'playing')
  assert.ok(near(next.time, DT))
})

test('S7 새 게임에서 웨이브가 다시 등장한다(world 별 등장 기록 함정)', () => {
  let world = newGame()
  world = stepGame(world, inp({ startPressed: true }), DT)
  world.player.x = 300
  world = stepGame(world, NONE, DT)
  assert.equal(world.enemies.filter((e) => e.kind === 'grunt').length, 2, '첫 게임에서 웨이브 발동')
  world.status = 'gameover'
  world = stepGame(world, inp({ startPressed: true }), DT)
  assert.equal(world.status, 'playing')
  assert.equal(world.enemies.length, 0)
  world.player.x = 300
  world = stepGame(world, NONE, DT)
  assert.equal(world.enemies.filter((e) => e.kind === 'grunt').length, 2, '새 게임에서 웨이브가 다시 나온다')
})

test('S8 pauseIfPlaying 은 playing 일 때만 paused 로 바꾼다', () => {
  const world = playing()
  pauseIfPlaying(world)
  assert.equal(world.status, 'paused')
  for (const status of ['title', 'paused', 'clear', 'gameover']) {
    const w = busy(status)
    pauseIfPlaying(w)
    assert.equal(w.status, status)
  }
})

// ── C. 카메라 ────────────────────────────────────────────────
test('C1 centerCamera 는 min(2560, max(0, x - 320)) 이고 반올림하지 않는다', () => {
  const table = [[0, 0], [100, 0], [320, 0], [321, 1], [1000, 680], [2880, 2560], [2881, 2560], [3186, 2560]]
  for (const [x, expected] of table) assert.equal(centerCamera(x), expected, 'x=' + x)
  assert.ok(near(centerCamera(1000.4), 680.4), '반올림 없음')
  assert.equal(SCREEN_WIDTH / 2, 320)
  assert.equal(CAMERA_MAX_X, 2560)
})

test('C2 stepGame 뒤 cameraX 는 centerCamera(player.x) 다(왼쪽 끝·중앙·오른쪽 끝)', () => {
  for (const x of [14, 1000, 3186]) {
    const world = stepGame(playing({ x }), NONE, DT)
    assert.equal(world.cameraX, centerCamera(world.player.x), 'x=' + x)
  }
})

test('C3 어느 위치에서도 플레이어가 화면 밖으로 나가지 않는다', () => {
  for (let x = 14; x <= 3186; x += 13) {
    const world = stepGame(playing({ x }), NONE, DT)
    const screenX = world.player.x - world.cameraX
    assert.ok(screenX >= 0 && screenX <= 640, 'x=' + x + ' screenX=' + screenX)
    assert.ok(world.cameraX >= 0 && world.cameraX <= 2560)
  }
  const last = stepGame(playing({ x: 3186 }), NONE, DT)
  assert.ok(last.player.x - last.cameraX <= 640)
})

test('C4 player 가 null 이어도 던지지 않고 cameraX 는 그대로다', () => {
  const world = newGame()
  world.status = 'playing'
  world.player = null
  world.cameraX = 123
  assert.doesNotThrow(() => stepGame(world, inp({ right: true }), DT))
  assert.equal(world.cameraX, 123)
})

// ── I. 입력 ──────────────────────────────────────────────────
/** 이벤트 모양 객체를 만들어 handleKeyEvent 에 넘긴다. preventDefault 호출 횟수를 함께 돌려준다 */
function fire(input, type, code, over = {}) {
  let prevented = 0
  const event = {
    type, code, key: '', repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
    preventDefault() { prevented++ },
    ...over,
  }
  const handled = handleKeyEvent(input, event)
  return { handled, prevented }
}
const down = (input, code, over) => fire(input, 'keydown', code, over)
const up = (input, code, over) => fire(input, 'keyup', code, over)

const PRESSED = { Space: 'jumpPressed', KeyZ: 'punchPressed', KeyX: 'kickPressed', KeyP: 'pausePressed', Enter: 'startPressed', KeyM: 'mutePressed' }
const HOLD = { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'down' }

test('I1 KEY_MAP 은 표의 9개와 정확히 같고 동결이다. PREVENT_DEFAULT_CODES 는 정확히 5개다', () => {
  assert.deepEqual({ ...KEY_MAP }, {
    ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'down',
    KeyZ: 'punch', KeyX: 'kick', Space: 'jump', KeyP: 'pause', Enter: 'start', KeyM: 'mute',
  })
  assert.ok(Object.isFrozen(KEY_MAP))
  assert.ok(Object.isFrozen(PREVENT_DEFAULT_CODES))
  assert.deepEqual([...PREVENT_DEFAULT_CODES].sort(), ['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space'])
})

test('I2 event.code 로만 판정한다(한글 입력 상태의 key 값과 무관)', () => {
  for (const key of ['ㅋ', 'z', 'Z']) {
    const keys = createInput()
    down(keys, 'KeyZ', { key })
    assert.equal(keys.sample().punchPressed, true, 'key=' + key)
  }
  const keys = createInput()
  down(keys, 'KeyA', { key: 'z' })
  assert.deepEqual(keys.sample(), NONE, 'code 가 KeyA 면 key 가 z 여도 무반응')
  assert.doesNotThrow(() => handleKeyEvent(keys, { type: 'keydown', key: 'z', preventDefault() {} }))
  assert.doesNotThrow(() => handleKeyEvent(keys, { type: 'keydown', code: 'Unknown', preventDefault() {} }))
  assert.equal(handleKeyEvent(keys, { type: 'keydown', key: 'z', preventDefault() {} }), false)
  assert.equal(down(keys, 'Unknown').handled, false)
  assert.deepEqual(keys.sample(), NONE)
})

test('I3 left·right·down 은 누르는 동안만 true 이고 Pressed 를 만들지 않는다', () => {
  for (const [code, field] of Object.entries(HOLD)) {
    const keys = createInput()
    assert.equal(keys.sample()[field], false)
    down(keys, code)
    for (let i = 0; i < 3; i++) assert.equal(keys.sample()[field], true, code + ' 누르는 동안')
    up(keys, code)
    assert.equal(keys.sample()[field], false, code + ' 뗀 뒤')
  }
  const keys = createInput()
  down(keys, 'ArrowLeft')
  down(keys, 'ArrowRight')
  down(keys, 'ArrowDown')
  assert.deepEqual(keys.sample(), inp({ left: true, right: true, down: true }), 'hold 키는 Pressed 가 아니다')
})

test('I4 Pressed 6종은 sample 한 번에서만 true 이고 계속 눌러도 되풀이되지 않는다', () => {
  for (const [code, field] of Object.entries(PRESSED)) {
    const keys = createInput()
    down(keys, code)
    assert.equal(keys.sample()[field], true, code + ' 첫 sample')
    assert.equal(keys.sample()[field], false, code + ' 둘째 sample')
    down(keys, code, { repeat: true })
    assert.equal(keys.sample()[field], false, code + ' 자동 반복')
    down(keys, code)
    assert.equal(keys.sample()[field], false, code + ' repeat 표시 없는 중복 keydown')
    keys.keyDown(code, true)
    assert.equal(keys.sample()[field], false, code + ' keyDown(code, true)')
    up(keys, code)
    down(keys, code)
    assert.equal(keys.sample()[field], true, code + ' 뗐다 다시 누르면 새 입력')
  }
})

test('I4b Pressed 키의 자동 반복 keydown 은 새 입력이 아니다: 포커스를 잃어 reset 된 뒤 반복이 와도 무시한다', () => {
  for (const [code, field] of Object.entries(PRESSED)) {
    const keys = createInput()
    down(keys, code)
    keys.reset() // 창이 포커스를 잃었다가 돌아왔고 키는 계속 눌려 있다
    down(keys, code, { repeat: true })
    assert.deepEqual(keys.sample(), NONE, code + ': 반복은 무시')
    down(keys, code, { repeat: true })
    assert.deepEqual(keys.sample(), NONE, code + ': 반복이 이어져도 무시')
    down(keys, code)
    assert.deepEqual(keys.sample(), inp({ [field]: true }), code + ': 반복 표시 없는 keydown 은 새 입력')
  }
})

test('I4c hold 키는 reset 뒤 자동 반복 keydown 으로 눌림이 되살아난다: 포커스가 돌아오면 뗐다 누르지 않아도 움직인다', () => {
  for (const [code, field] of Object.entries(HOLD)) {
    const keys = createInput()
    down(keys, code)
    keys.reset() // 창이 포커스를 잃었다가 돌아왔고 키는 계속 눌려 있다 — 브라우저는 반복 keydown 만 보낸다
    assert.deepEqual(keys.sample(), NONE, code + ': reset 직후에는 눌려 있지 않다')
    down(keys, code, { repeat: true })
    assert.deepEqual(keys.sample(), inp({ [field]: true }), code + ': 반복 keydown 이 눌림을 되살린다')
    assert.deepEqual(keys.sample(), inp({ [field]: true }), code + ': 누르고 있는 동안 계속 true')
    up(keys, code)
    assert.deepEqual(keys.sample(), NONE, code + ': 떼면 false')
  }
})

test('I5 두 sample 사이에 눌렀다 뗀 키도 Pressed 가 한 번 true 이고 hold 필드는 false 다', () => {
  const keys = createInput()
  down(keys, 'KeyZ')
  up(keys, 'KeyZ')
  down(keys, 'ArrowLeft')
  up(keys, 'ArrowLeft')
  const first = keys.sample()
  assert.equal(first.punchPressed, true)
  assert.equal(first.left, false)
  assert.equal(keys.sample().punchPressed, false)
})

test('I6 reset 뒤 sample 은 전부 false 이고 눌려 있던 키의 keyup 은 무해하다', () => {
  const keys = createInput()
  for (const code of Object.keys(KEY_MAP)) down(keys, code)
  keys.reset()
  assert.deepEqual(keys.sample(), NONE)
  assert.doesNotThrow(() => { for (const code of Object.keys(KEY_MAP)) up(keys, code) })
  assert.deepEqual(keys.sample(), NONE)
  down(keys, 'KeyZ')
  assert.equal(keys.sample().punchPressed, true, 'reset 뒤 새로 누르면 입력된다')
})

test('I7 sample 은 정확히 9개 boolean 필드이고 호출마다 새 객체다. emptyInput 도 같은 모양이다', () => {
  const fields = ['left', 'right', 'down', 'jumpPressed', 'punchPressed', 'kickPressed', 'startPressed', 'pausePressed', 'mutePressed']
  const keys = createInput()
  const a = keys.sample()
  const b = keys.sample()
  assert.notEqual(a, b)
  for (const sample of [a, b, emptyInput()]) {
    assert.deepEqual(Object.keys(sample).sort(), [...fields].sort())
    for (const f of fields) assert.equal(typeof sample[f], 'boolean', f)
  }
  assert.deepEqual(emptyInput(), NONE)
  assert.notEqual(emptyInput(), emptyInput())
})

test('I8 keydown 에서 방향키 4개와 Space 만 preventDefault 한다(자동 반복 포함). keyup 은 호출하지 않는다', () => {
  for (const code of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']) {
    const keys = createInput()
    assert.ok(down(keys, code).prevented > 0, code)
    assert.ok(down(keys, code, { repeat: true }).prevented > 0, code + ' 자동 반복')
    assert.equal(up(keys, code).prevented, 0, code + ' keyup')
  }
  for (const code of ['KeyZ', 'KeyX', 'KeyP', 'KeyM', 'Enter', 'KeyA', 'Tab', 'F5', 'Escape']) {
    const keys = createInput()
    assert.equal(down(keys, code).prevented, 0, code)
    assert.equal(down(keys, code, { repeat: true }).prevented, 0, code + ' 자동 반복')
    assert.equal(up(keys, code).prevented, 0, code + ' keyup')
  }
})

test('I9 ctrl·meta·alt 조합은 입력으로 치지 않고 막지도 않는다. shift 는 상관없다. keyup 은 수정키와 무관하다', () => {
  for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
    for (const code of ['ArrowLeft', 'Space', 'KeyZ', 'Enter', 'KeyP']) {
      const keys = createInput()
      const result = down(keys, code, { [modifier]: true })
      assert.equal(result.prevented, 0, modifier + '+' + code + ' 는 막지 않는다')
      assert.equal(result.handled, false, modifier + '+' + code)
      assert.deepEqual(keys.sample(), NONE, modifier + '+' + code + ' 는 입력이 아니다')
    }
  }
  const shifted = createInput()
  const result = down(shifted, 'ArrowLeft', { shiftKey: true })
  assert.ok(result.prevented > 0)
  assert.equal(shifted.sample().left, true, 'shift 는 처리한다')
  down(shifted, 'KeyZ', { shiftKey: true })
  assert.equal(shifted.sample().punchPressed, true)

  // 수정키를 누른 채 뗀 keyup 도 키를 뗀 것으로 처리한다
  const keys = createInput()
  down(keys, 'ArrowLeft')
  assert.equal(keys.sample().left, true)
  up(keys, 'ArrowLeft', { ctrlKey: true })
  assert.equal(keys.sample().left, false, 'left 가 눌린 채 남지 않는다')
})

test('I10 createInput 인스턴스는 서로 독립이다', () => {
  const a = createInput()
  const b = createInput()
  down(a, 'ArrowRight')
  down(a, 'KeyZ')
  assert.deepEqual(b.sample(), NONE)
  assert.equal(a.sample().right, true)
  a.reset()
  down(b, 'KeyX')
  assert.equal(b.sample().kickPressed, true)
  assert.equal(a.sample().kickPressed, false)
})

test('I11 진짜 입력 → 시계 → stepGame 연결: Enter 로 시작, Z·Space 는 이벤트 1개, 따라잡기에도 한 번만', () => {
  const keys = createInput()
  const state = { world: newGame(), acc: 0 }
  const frame = (elapsed) => runFrame(state, elapsed, () => keys.sample())

  down(keys, 'Enter')
  frame(DT)
  assert.equal(state.world.status, 'playing')

  down(keys, 'KeyZ')
  frame(5 * DT) // 5회 따라잡기
  assert.equal(count(state.world.events, 'punch'), 1, 'Z 를 눌러 punch 이벤트 1개')
  up(keys, 'KeyZ')
  for (let i = 0; i < 30; i++) frame(DT) // 펀치가 끝날 때까지(한 프레임에 한 갱신씩)

  state.world.events.length = 0
  down(keys, 'Space')
  frame(5 * DT)
  assert.equal(count(state.world.events, 'jump'), 1, 'Space 로 jump 이벤트 1개')

  // 키를 누른 채 따라잡아도 Pressed 는 첫 갱신 하나다: P 가 4번 갱신에 걸쳐도 한 번만 전환된다
  const before = state.world.status
  down(keys, 'KeyP')
  frame(4 * DT)
  assert.equal(before, 'playing')
  assert.equal(state.world.status, 'paused', '4갱신 따라잡기에서 P 가 한 번만 먹는다')
})

test('I11b 갱신이 0회인 프레임에서는 Pressed 가 소비되지 않는다', () => {
  const keys = createInput()
  const state = { world: playing(), acc: 0 }
  down(keys, 'KeyZ')
  assert.equal(runFrame(state, 0.5 * DT, () => keys.sample()), 0)
  assert.equal(count(state.world.events, 'punch'), 0)
  assert.equal(runFrame(state, 0.5 * DT, () => keys.sample()), 1)
  assert.equal(count(state.world.events, 'punch'), 1, '입력이 사라지지 않고 첫 갱신에서 쓰인다')
})

// ── L. 고정 간격 시계 ────────────────────────────────────────
test('L1 advanceClock 표', () => {
  // 31 * DT 는 부동소수 나눗셈이 30.999999999999996 이 되는 값이다(오차 흡수가 없으면 한 칸 모자라게 센다).
  // 3 * DT - 1e-12 는 정수배보다 아주 조금 모자란 값이라 나머지가 음수가 되지 않는지 본다
  const table = [[DT, 1], [DT * 0.999, 0], [3 * DT, 3], [3 * DT - 1e-12, 3], [5 * DT, 5], [6 * DT, 5], [31 * DT, 5], [10, 5], [0, 0]]
  for (const [elapsed, steps] of table) {
    const result = advanceClock(0, elapsed)
    assert.equal(result.steps, steps, 'elapsed=' + elapsed)
    assert.ok(result.acc >= 0 && result.acc < DT, 'acc=' + result.acc)
  }
  const overflow = advanceClock(0, 31 * DT)
  assert.ok(overflow.acc < 1e-9, '31 * DT 는 나머지가 없다: ' + overflow.acc)
  assert.equal(advanceClock(overflow.acc, 0.001 * DT).steps, 0, '나머지가 DT 근처로 남지 않는다')
})

test('L2 나머지가 누적된다: 0.4·DT 를 세 번 → steps [0, 0, 1]', () => {
  let acc = 0
  const steps = []
  for (let i = 0; i < 3; i++) {
    const r = advanceClock(acc, 0.4 * DT)
    steps.push(r.steps)
    acc = r.acc
  }
  assert.deepEqual(steps, [0, 0, 1])
  assert.ok(near(acc, 0.2 * DT), 'acc=' + acc)
})

test('L3 5회를 넘는 밀린 시간은 버린다(다음 프레임에 몰려오지 않는다)', () => {
  const first = advanceClock(0, 1)
  assert.equal(first.steps, 5)
  assert.ok(first.acc >= 0 && first.acc < DT)
  assert.equal(advanceClock(first.acc, DT).steps, 1)
})

test('L4 비정상 경과 시간(NaN, 음수, Infinity, undefined)은 0 으로 본다', () => {
  for (const bad of [NaN, -1, Infinity, -Infinity, undefined, null]) {
    const r = advanceClock(0, bad)
    assert.equal(r.steps, 0, String(bad))
    assert.ok(Number.isFinite(r.acc) && r.acc >= 0 && r.acc < DT, String(bad))
  }
  const r = advanceClock(0.5 * DT, NaN)
  assert.equal(r.steps, 0)
  assert.ok(near(r.acc, 0.5 * DT), '기존 나머지는 유지')
})

test('L5 60초를 어떤 주사율로 쪼개도 갱신은 3600 ± 2 번이다(드리프트 없음)', () => {
  const total = (chunks) => {
    let acc = 0
    let steps = 0
    for (const elapsed of chunks) {
      const r = advanceClock(acc, elapsed)
      steps += r.steps
      acc = r.acc
    }
    return steps
  }
  const fixed = (hz) => Array.from({ length: Math.round(60 * hz) }, () => 1 / hz)
  for (const hz of [60, 120, 144, 75]) {
    const steps = total(fixed(hz))
    assert.ok(Math.abs(steps - 3600) <= 2, hz + 'Hz: ' + steps)
  }
  assert.ok(Math.abs(total(Array.from({ length: 3600 }, () => 0.016667)) - 3600) <= 2, '16.667ms')
  const uneven = []
  let sum = 0
  for (let i = 0; sum < 60; i++) {
    const e = Math.min(i % 2 === 0 ? 0.010 : 0.025, 60 - sum)
    uneven.push(e)
    sum += e
  }
  const steps = total(uneven)
  assert.ok(Math.abs(steps - 3600) <= 2, '불규칙: ' + steps)
})

test('L6 느린 환경(10fps)에서는 프레임마다 정확히 5회이고 합계 500 이다', () => {
  let acc = 0
  let sum = 0
  for (let i = 0; i < 100; i++) {
    const r = advanceClock(acc, 0.1)
    assert.equal(r.steps, 5, 'frame ' + i)
    acc = r.acc
    sum += r.steps
  }
  assert.equal(sum, 500)
})

test('L7 runFrame: sample 은 갱신 횟수만큼만 부르고, 따라잡는 동안 Pressed 는 첫 갱신만 true 다', () => {
  // 갱신 0회: sample 을 부르지 않고 acc 만 쌓인다
  const idle = { world: playing(), acc: 0 }
  let calls = 0
  const steps0 = runFrame(idle, 0.5 * DT, () => { calls++; return NONE }, () => { calls += 100 })
  assert.equal(steps0, 0)
  assert.equal(calls, 0, 'sample·onInput 모두 부르지 않는다')
  assert.ok(near(idle.acc, 0.5 * DT), 'acc 가 갱신된다')

  // 갱신 n회: sample·onInput 이 정확히 n번
  for (const n of [1, 3, 5]) {
    const state = { world: playing(), acc: 0 }
    let samples = 0
    const seen = []
    const steps = runFrame(state, n * DT, () => { samples++; return NONE }, (i) => seen.push(i))
    assert.equal(steps, n)
    assert.equal(samples, n, 'sample ' + n + '번')
    assert.equal(seen.length, n, 'onInput ' + n + '번')
  }

  // 5회 따라잡기: 첫 sample 에서만 jumpPressed
  const state = { world: playing(), acc: 0 }
  let first = true
  const inputs = []
  runFrame(state, 5 * DT, () => {
    const i = inp({ jumpPressed: first })
    first = false
    return i
  }, (i) => inputs.push(i.jumpPressed))
  assert.deepEqual(inputs, [true, false, false, false, false])
  assert.equal(count(state.world.events, 'jump'), 1)

  // 새 게임이 일어나면 state.world 가 새 객체로 바뀐다
  const over = { world: busy('gameover'), acc: 0 }
  const old = over.world
  runFrame(over, DT, () => inp({ startPressed: true }))
  assert.notEqual(over.world, old)
  assert.equal(over.world.status, 'playing')
  assert.equal(old.status, 'gameover')
})

test('L8 MAX_CATCHUP_STEPS 는 5 이고 DT 는 1/60 이다', () => {
  assert.equal(MAX_CATCHUP_STEPS, 5)
  assert.equal(DT, 1 / 60)
})

// ── H. 60초(3600회) 헤드리스 실행 ─────────────────────────────
const WALK_SCRIPT = (step) => {
  const crouching = step >= 600 && step <= 660
  return inp({
    startPressed: step === 0,
    right: !crouching,
    down: crouching,
    punchPressed: step % 20 === 0,
    kickPressed: step % 45 === 0,
    jumpPressed: step % 90 === 17,
  })
}

function assertSane(world, step) {
  const fail = (what) => assert.fail('step ' + step + ': ' + what)
  if (!STATUSES.includes(world.status)) fail('status ' + world.status)
  for (const key of ['time', 'cameraX', 'score', 'lives']) if (!Number.isFinite(world[key])) fail(key + ' ' + world[key])
  if (world.cameraX < 0 || world.cameraX > CAMERA_MAX_X) fail('cameraX ' + world.cameraX)
  if (world.score < 0) fail('score ' + world.score)
  if (world.lives < 0 || world.lives > 3) fail('lives ' + world.lives)
  const p = world.player
  if (p.x < 14 || p.x > 3186) fail('player.x ' + p.x)
  if (p.hp < 0 || p.hp > p.maxHp) fail('player.hp ' + p.hp)
  for (const e of [p, ...world.enemies]) {
    for (const key of ['x', 'y', 'vx', 'vy', 'w', 'h', 'hp']) if (!Number.isFinite(e[key])) fail(e.kind + '.' + key + ' ' + e[key])
    if (e.y > GROUND_Y + 1e-9) fail(e.kind + '.y ' + e.y)
  }
  for (const pr of world.projectiles) {
    for (const key of ['x', 'y', 'vx', 'vy']) if (!Number.isFinite(pr[key])) fail('projectile.' + key)
  }
  if (new Set(world.enemies.map((e) => e.id)).size !== world.enemies.length) fail('적 id 중복')
}

/** 스크립트 입력으로 정확히 3600번 stepGame 을 부르고 요약을 돌려준다. presentFrame 처럼 매 갱신 뒤 events 를 모아 비운다 */
function runScript(sane) {
  let world = newGame()
  const seen = { playingSteps: 0, maxEnemies: 0, punch: 0, jump: 0, calls: 0 }
  for (let step = 0; step < 3600; step++) {
    const wasPlaying = world.status === 'playing'
    world = stepGame(world, WALK_SCRIPT(step), DT)
    seen.calls++
    if (wasPlaying) seen.playingSteps++
    seen.maxEnemies = Math.max(seen.maxEnemies, world.enemies.length)
    seen.punch += count(world.events, 'punch')
    seen.jump += count(world.events, 'jump')
    world.events.length = 0
    if (sane) assertSane(world, step)
  }
  return { world, seen }
}

test('H1 stepGame 을 정확히 3600번(60초) 부려도 던지지 않고 매 갱신 불변식이 지켜진다', () => {
  const { world, seen } = runScript(true)
  assert.equal(seen.calls, 3600)
  assert.ok(STATUSES.includes(world.status))
})

test('H2 같은 스크립트를 두 번 돌리면 결과가 같다(난수·시계 없음)', () => {
  const summary = ({ world }) => ({
    status: world.status, score: world.score, lives: world.lives, time: world.time,
    x: world.player.x, hp: world.player.hp, enemies: world.enemies.length,
  })
  assert.deepEqual(summary(runScript(false)), summary(runScript(false)))
})

test('H3 빈 실행이 아니다: 시작해서 적이 나오고 punch·jump 가 일어나며 time 이 playing 갱신 수와 맞는다', () => {
  const { world, seen } = runScript(false)
  assert.ok(seen.playingSteps >= 1, 'playing 갱신 ' + seen.playingSteps)
  assert.ok(seen.maxEnemies >= 1, '적이 한 번은 있었다')
  assert.ok(seen.punch >= 1, 'punch')
  assert.ok(seen.jump >= 1, 'jump')
  assert.ok(near(world.time, seen.playingSteps * DT, 1e-6), 'time=' + world.time + ' steps=' + seen.playingSteps)
})

// ── P. 끝에서 끝까지 흐름 ────────────────────────────────────
/** 봇: 월드를 고치지 않고 입력만 만든다. 가장 가까운 살아 있는 적에게 접근해 15갱신마다 펀치 */
function bot(world, step) {
  if (step === 0) return inp({ startPressed: true })
  const p = world.player
  let target = null
  for (const e of world.enemies) {
    if (!e.dead && (target === null || Math.abs(e.x - p.x) < Math.abs(target.x - p.x))) target = e
  }
  if (target === null) return inp({ right: true })
  const dx = target.x - p.x
  const dir = dx >= 0 ? 1 : -1
  if (Math.abs(dx) > 40 || p.facing !== dir) return inp({ right: dir === 1, left: dir === -1 })
  return inp({ punchPressed: step % 15 === 0 })
}

test('P1 봇이 title 에서 보스를 쓰러뜨려 clear 까지 간다. 이어서 Enter 로 새 게임', () => {
  let world = newGame()
  const events = []
  let step = 0
  for (; step < 20000 && world.status !== 'clear'; step++) {
    world = stepGame(world, bot(world, step), DT)
    events.push(...world.events)
    world.events.length = 0
  }
  assert.equal(world.status, 'clear', step + '갱신 안에 clear')
  const wave = WAVES.reduce((sum, w) => sum + w.grunt * SCORE.grunt + w.thrower * SCORE.thrower, 0)
  assert.equal(world.score, wave + SCORE.boss, '웨이브 전원 + 보스 점수')
  const total = WAVES.reduce((sum, w) => sum + w.grunt + w.thrower, 0)
  assert.equal(count(events, 'bossSpawn'), 1)
  assert.equal(count(events, 'clear'), 1)
  assert.equal(count(events, 'enemyDown'), total + 1)
  assert.ok(world.lives >= 1)
  assert.equal(world.bossSpawned, true)

  const again = stepGame(world, inp({ startPressed: true }), DT)
  assert.notEqual(again, world)
  assertFreshGame(again, 'clear 뒤 재시작')
})

test('P2 가만히 서 있으면 gameover 가 되고 Enter 로 새 게임이 시작된다(점수가 있어도 초기화)', () => {
  for (const score of [0, 1200]) {
    let world = newGame()
    world = stepGame(world, inp({ startPressed: true }), DT)
    world.player.x = 300 // 장면 설치: 첫 웨이브가 바로 나오는 자리
    world.score = score
    const events = []
    let step = 0
    for (; step < 6000 && world.status !== 'gameover'; step++) {
      world = stepGame(world, NONE, DT)
      events.push(...world.events)
      world.events.length = 0
    }
    assert.equal(world.status, 'gameover', step + '갱신 안에 gameover')
    assert.equal(world.lives, 0)
    assert.equal(count(events, 'gameover'), 1)
    assert.equal(world.score, score, '무입력이라 점수가 변하지 않는다')

    const old = world
    world = stepGame(world, inp({ startPressed: true }), DT)
    assert.notEqual(world, old)
    assertFreshGame(world, 'gameover 뒤 재시작 score=' + score)
    world.player.x = 300
    world = stepGame(world, NONE, DT)
    assert.equal(world.enemies.filter((e) => e.kind === 'grunt').length, 2, '새 게임에서 적이 다시 나온다')
  }
})

// ── W. 정적 연결(파일 내용 검사 — 실제 동작은 npm run smoke 가 본다) ──
const read = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8')
const count_ = (text, re) => (text.match(re) ?? []).length

test('W1 index.html: 캔버스 하나, 모듈 스크립트 하나, 파비콘, 화면 맞춤 CSS', () => {
  const html = read('index.html')
  assert.match(html, /<html lang="ko">/)
  assert.equal(count_(html, /<canvas\b/g), 1)
  assert.match(html, /<canvas id="game" width="640" height="360"/)
  assert.equal(count_(html, /<script\b/g), 1)
  assert.match(html, /<script type="module" src="\.\/src\/main\.js"/)
  assert.match(html, /<link rel="icon" href="data:,">/)
  assert.match(html, /image-rendering:\s*pixelated/)
  assert.match(html, /aspect-ratio/)
  assert.match(html, /min\(100vw/)
})

test('W2 src/main.js: 연결에 필요한 것이 모두 있고 쓰면 안 되는 것은 없다', () => {
  const src = read('src/main.js')
  for (const needle of [
    './game.js', './input.js', './render.js', './audio.js', './config.js',
    'keydown', 'keyup', 'blur', 'visibilitychange', 'requestAnimationFrame',
    'initAudio', 'setMuted', 'pauseIfPlaying', 'runFrame', 'presentFrame', 'imageSmoothingEnabled', '__game',
  ]) assert.ok(src.includes(needle), needle + ' 가 있다')
  for (const banned of ['event.key', 'keyCode', 'Math.random', 'Date.now', 'fetch(']) {
    assert.ok(!src.includes(banned), banned + ' 를 쓰지 않는다')
  }
  assert.match(src, /Object\.freeze\(\{\s*snapshot\s*\}\)/, '시험 훅은 동결된 snapshot 하나뿐이다')
  assert.match(src, /structuredClone\(/, 'snapshot 은 복제본을 준다')
  assert.match(src, /^window\.__game = Object\.freeze\(\{ snapshot \}\)$/m, '시험 훅은 조건 없이 항상 설치한다')
  assert.match(src, /imageSmoothingEnabled\s*=\s*false/, '보간을 끈다')
  assert.match(src, /canvas\.width\s*=\s*SCREEN_WIDTH\s*$/m, 'canvas 는 640×360 으로 유지한다')
  assert.match(src, /canvas\.height\s*=\s*SCREEN_HEIGHT\s*$/m)
  assert.match(src, /presentFrame\([\s\S]*?\},\s*playEvents\)/, '마무리에서 playEvents 로 소리를 낸다')
  // 그리기는 갱신 횟수와 무관하게 매 프레임 한 번: presentFrame 호출이 조건문 안에 있지 않다
  assert.ok(!/if\s*\([^)]*steps[^)]*\)\s*\{?\s*presentFrame/.test(src), 'steps 로 그리기를 건너뛰지 않는다')
})

test('W2b 소리는 첫 키 입력 뒤에만 시작하고, 탭을 벗어나면 일시정지하되 자동 재개하지 않는다', () => {
  const src = read('src/main.js')
  assert.equal(count_(src, /initAudio\(/g), 1, 'initAudio 호출은 한 곳')
  assert.ok(src.indexOf("'keydown'") >= 0 && src.indexOf("'keydown'") < src.indexOf('initAudio('), 'keydown 처리 안에서만 부른다')
  const start = src.indexOf("'visibilitychange'")
  assert.ok(start >= 0)
  const handler = src.slice(start, src.indexOf('})', start))
  assert.ok(handler.includes('pauseIfPlaying'), 'hidden 이면 일시정지')
  assert.ok(handler.includes('keys.reset()'), '눌린 키를 비운다')
  assert.ok(/lastTs\s*=\s*null/.test(handler), '시계를 비운다')
  assert.ok(!/status\s*=/.test(handler), '돌아와도 status 를 바꾸지 않는다(자동 재개 없음)')

  // 창이 포커스를 잃으면 눌린 키만 비운다(일시정지하지 않는다)
  const blurAt = src.indexOf("'blur'")
  assert.ok(blurAt >= 0)
  const blurHandler = src.slice(blurAt, src.indexOf('})', blurAt))
  assert.ok(blurHandler.includes('keys.reset()'), 'blur 는 눌린 키를 비운다')
  assert.ok(!blurHandler.includes('pauseIfPlaying'), 'blur 는 일시정지하지 않는다')

  // 소리: 반복이 아닌 모든 keydown 에서 부르고(멱등), M 은 muted 를 뒤집어 그대로 setMuted 에 넘긴다
  assert.match(src, /if \(!event\.repeat\) \{\s*initAudio\(\)/, '반복이 아닌 keydown 마다 initAudio')
  assert.match(src, /if \(input\.mutePressed\) \{\s*muted = !muted\s*setMuted\(muted\)/, 'M 은 음소거를 토글하고 setMuted 에 반영한다')
  assert.match(src, /^  presentFrame\(/m, '그리기는 조건 없이 매 프레임 부른다')
})

test('W3 index.html·main.js·game.js·input.js 가 가져오는 상대 경로 파일이 모두 있다', () => {
  assert.ok(existsSync(new URL('../src/main.js', import.meta.url)))
  for (const file of ['src/main.js', 'src/game.js', 'src/input.js']) {
    const src = read(file)
    const paths = [...src.matchAll(/from\s+'(\.[^']+)'/g)].map((m) => m[1])
    for (const rel of paths) assert.ok(existsSync(new URL('../src/' + rel, import.meta.url)), file + ' → ' + rel)
  }
  assert.ok(count_(read('src/main.js'), /from\s+'\.\//g) >= 5)
})

test('W4 game.js·input.js 는 Node 에서 불러와지고 브라우저·난수·시계를 쓰지 않는다', async () => {
  await import('../src/game.js')
  await import('../src/input.js')
  for (const file of ['src/game.js', 'src/input.js']) {
    const src = read(file)
    for (const re of [/\bwindow\b/, /\bdocument\b/, /Math\.random/, /\bDate\b/, /\bperformance\b/, /requestAnimationFrame/]) {
      assert.ok(!re.test(src), file + ' 에 ' + re + ' 가 있다')
    }
  }
  const game = read('src/game.js')
  assert.ok(!/from\s+'\.\/(render|audio)\.js'/.test(game), 'game.js 는 그리기·소리를 직접 가져오지 않는다')
})

test('W5 package.json 과 README', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.scripts.start, 'node scripts/serve.mjs')
  assert.equal(typeof pkg.scripts.smoke, 'string')
  assert.ok(pkg.scripts.smoke.length > 0)
  // 'node --test tests/' 는 Node 22 에서 디렉터리를 모듈로 읽어 실패한다. 인자 없이 tests/*.test.js 를 찾게 한다
  assert.equal(pkg.scripts.test, 'node --test')
  assert.deepEqual(Object.keys(pkg.scripts).sort(), ['smoke', 'start', 'test'], '스크립트를 늘리지 않는다')
  assert.equal(pkg.dependencies, undefined)
  assert.equal(pkg.devDependencies, undefined)
  const readme = read('README.md')
  assert.ok(readme.includes('npm start'))
  assert.ok(readme.includes('127.0.0.1:8080'))
})

test('W6 외부 요청이 없다(주소·XMLHttpRequest·WebSocket·@import)', () => {
  for (const file of ['index.html', 'src/main.js', 'src/game.js', 'src/input.js']) {
    const src = read(file)
    assert.ok(!/https?:\/\//.test(src), file + ' 에 http(s) 주소')
    assert.ok(!/(src|href)\s*=\s*["']\/\//.test(src), file + ' 에 // 로 시작하는 src·href')
    for (const banned of ['XMLHttpRequest', 'WebSocket', '@import']) assert.ok(!src.includes(banned), file + ' 에 ' + banned)
  }
})
