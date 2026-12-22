import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { drawWorld, drawSprite, drawFarLayer, drawNearLayer, PARALLAX, CONTROLS } from '../src/render.js'
import { SPRITES, getSprite } from '../src/sprites.js'
import { createWorld, createEntity } from '../src/world.js'
import { KINDS, STATES, FACINGS, STATUSES, SCREEN_WIDTH, SCREEN_HEIGHT, GROUND_Y } from '../src/config.js'

const METHODS = ['fillRect', 'fillText', 'save', 'restore', 'translate', 'scale', 'beginPath', 'rect', 'arc', 'moveTo', 'lineTo', 'fill', 'stroke']
const PROPS = ['globalAlpha', 'fillStyle', 'strokeStyle', 'font', 'textAlign', 'textBaseline', 'lineWidth']

/** 변환 스택을 적용해 fillRect 를 화면 좌표+색으로, fillText 를 문자열로 적는 가짜 ctx */
function fakeCtx() {
  const log = { rects: [], texts: [], calls: [] }
  let m = { sx: 1, sy: 1, tx: 0, ty: 0 }
  const stack = []
  const props = {}
  const impl = {
    save: () => stack.push({ ...m }),
    restore: () => { m = stack.pop() ?? m },
    translate: (x, y) => { m.tx += x * m.sx; m.ty += y * m.sy },
    scale: (x, y) => { m.sx *= x; m.sy *= y },
    fillRect: (x, y, w, h) => {
      const x0 = m.tx + x * m.sx, x1 = m.tx + (x + w) * m.sx
      const y0 = m.ty + y * m.sy, y1 = m.ty + (y + h) * m.sy
      log.rects.push({ x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0), color: props.fillStyle })
    },
    fillText: (s) => log.texts.push(String(s)),
  }
  const ctx = new Proxy({}, {
    get(_, key) {
      if (PROPS.includes(key)) return props[key]
      if (!METHODS.includes(key)) throw new Error('허용 안 된 ctx 사용: ' + String(key))
      return (...args) => {
        if (args.some((a) => typeof a === 'number' && Number.isNaN(a))) throw new Error('NaN 인자: ' + key)
        log.calls.push([key, ...args, props.fillStyle])
        impl[key]?.(...args)
      }
    },
    set(_, key, value) {
      if (!PROPS.includes(key)) throw new Error('허용 안 된 ctx 속성: ' + String(key))
      props[key] = value
      return true
    },
  })
  return { ctx, log }
}

const BODY = { player: [28, 56], grunt: [28, 52], thrower: [28, 52], boss: [60, 80] }
function ent(kind, over = {}) {
  const [w, h] = BODY[kind]
  return createEntity({ kind, x: 200, y: GROUND_Y, w, h, hp: 100, ...over })
}
function world(over = {}) {
  return Object.assign(createWorld(), { status: 'playing', player: ent('player', { x: 120 }) }, over)
}
function draw(w) {
  const { ctx, log } = fakeCtx()
  drawWorld(ctx, w)
  return log
}
function sprite(kind, state, frameIndex, x, y, facing) {
  const { ctx, log } = fakeCtx()
  drawSprite(ctx, kind, state, frameIndex, x, y, facing)
  return log.rects
}
/** 그 kind 의 팔레트 색만 골라낸다(배경·HUD 와 겹치지 않는 색으로 센다) */
function spriteRects(log, kind) {
  const colors = new Set(Object.values(SPRITES[kind].palette))
  return log.rects.filter((r) => colors.has(r.color))
}
const bounds = (rects) => ({
  left: Math.min(...rects.map((r) => r.x)), right: Math.max(...rects.map((r) => r.x + r.w)),
  top: Math.min(...rects.map((r) => r.y)), bottom: Math.max(...rects.map((r) => r.y + r.h)),
})
const key = (r) => `${r.x},${r.y},${r.w},${r.h},${r.color}`

test('R1 모든 kind×state×facing 이 오류 없이 픽셀을 그린다', () => {
  for (const k of KINDS) for (const s of STATES) for (const f of FACINGS) {
    assert.ok(sprite(k, s, 0, 100, 300, f).length > 0, `${k} ${s} ${f}`)
  }
})

test('R2 다섯 status 의 drawWorld 가 world 를 바꾸지 않는다', () => {
  for (const status of STATUSES) {
    const w = world({
      status,
      enemies: [ent('grunt'), ent('thrower', { x: 300 }), ent('boss', { x: 500 })],
      projectiles: [{ id: 1, x: 250, y: 270, vx: -180, vy: 0, w: 10, h: 10, damage: 6, dead: false }],
      events: [{ type: 'punch', x: 1, y: 2 }],
      bossSpawned: true, cameraX: 37, time: 1.23, score: 500,
    })
    const before = structuredClone(w)
    draw(w)
    assert.deepEqual(w, before, status)
  }
  const title = createWorld()
  const before = structuredClone(title)
  assert.doesNotThrow(() => draw(title))
  assert.deepEqual(title, before)
  assert.doesNotThrow(() => draw(world({ player: null })))
})

test('R3 sprite 의 아래 중앙이 (x - cameraX, y) 에 온다', () => {
  for (const k of KINDS) {
    const frame = getSprite(k, 'idle')
    const { scale } = SPRITES[k]
    const cols = frame[0].length
    const xs = frame.flatMap((row) => [...row].flatMap((c, i) => (c === '.' ? [] : [i])))
    const log = draw(world({ player: null, enemies: k === 'player' ? [] : [ent(k, { x: 1000, y: 250 })], cameraX: 700 }))
    const rects = k === 'player'
      ? spriteRects(draw(world({ player: ent(k, { x: 1000, y: 250 }), cameraX: 700 })), k)
      : spriteRects(log, k)
    const own = new Set(sprite(k, 'idle', 0, 300, 250, 1).map(key))
    const mine = rects.filter((r) => own.has(key(r)))
    assert.equal(mine.length, own.size, k)
    const b = bounds(mine)
    assert.equal(b.bottom, 250, k)
    assert.equal(b.top, 250 - frame.length * scale, k)
    assert.equal(b.left, 300 - (cols * scale) / 2 + Math.min(...xs) * scale, k)
    assert.equal(b.right, 300 - (cols * scale) / 2 + (Math.max(...xs) + 1) * scale, k)
  }
})

test('R4 facing -1 은 x 기준 좌우 거울상이다', () => {
  for (const k of KINDS) {
    const right = sprite(k, 'punch', 0, 100, 300, 1)
    const left = sprite(k, 'punch', 0, 100, 300, -1)
    const mirrored = right.map((r) => ({ ...r, x: 200 - r.x - r.w }))
    assert.deepEqual(left.map(key).sort(), mirrored.map(key).sort(), k)
    assert.notDeepEqual(left.map(key).sort(), right.map(key).sort(), k)
  }
  const log = draw(world({ player: ent('player', { x: 100, facing: -1 }) }))
  const expected = sprite('player', 'idle', 0, 100, 300, -1).map(key)
  const have = new Set(log.rects.map(key))
  assert.ok(expected.every((e) => have.has(e)))
})

test('R5 walk 프레임은 stateTime 으로 바뀌고 같은 world 는 같은 호출 기록을 낸다', () => {
  const at = (stateTime) => {
    const w = world({ player: ent('player', { state: 'walk', stateTime }) })
    return spriteRects(draw(w), 'player').map(key)
  }
  const exp = (i) => sprite('player', 'walk', i, 200, 300, 1).map(key)
  const includes = (got, want) => want.every((e) => got.includes(e))
  assert.ok(includes(at(0), exp(0)))
  assert.ok(includes(at(0.13), exp(1)))
  assert.ok(includes(at(0.25), exp(2)))
  assert.notDeepEqual(at(0), at(0.13))
  const w = world({ enemies: [ent('grunt', { state: 'walk', stateTime: 0.4 })], time: 2.5, cameraX: 90 })
  assert.deepEqual(draw(w).calls, draw(w).calls)
  for (const file of ['../src/render.js', '../src/sprites.js']) {
    assert.doesNotMatch(readFileSync(new URL(file, import.meta.url), 'utf8'), /Math\.random|Date\b|performance\./)
  }
})

/** 화면에 expected(픽셀 rect 목록)가 모두 그려졌는지 */
function shows(log, expected) {
  const have = new Set(log.rects.map(key))
  return expected.every((r) => have.has(key(r)))
}

test('R6 무적이면 playing 에서 번갈아 숨고 다른 status·invuln 0 에서는 늘 보인다', () => {
  const px = sprite('player', 'idle', 0, 120, 300, 1)
  const ex = sprite('grunt', 'idle', 0, 400, 300, 1)
  const at = (time, status, invuln, ginv = 0) => draw(world({
    time, status, player: ent('player', { x: 120, invuln }), enemies: [ent('grunt', { x: 400, invuln: ginv })],
  }))
  // floor(time*6): 0.05→0, 0.2→1, 0.35→2, 0.55→3
  assert.equal(shows(at(0.05, 'playing', 1), px), true)
  assert.equal(shows(at(0.2, 'playing', 1), px), false)
  assert.equal(shows(at(0.35, 'playing', 1), px), true)
  assert.equal(shows(at(0.55, 'playing', 1), px), false)
  assert.equal(shows(at(0.2, 'playing', 1), ex), true, '무적 아닌 sprite 는 남는다')
  assert.equal(shows(at(0.2, 'playing', 0, 1), ex), false)
  assert.equal(shows(at(0.2, 'playing', 0), px), true)
  for (const status of ['paused', 'clear', 'gameover']) assert.equal(shows(at(0.2, status, 1), px), true, status)
})

test('R7 투사체는 중심 기준 10×10, 눈에 띄는 색', () => {
  const log = draw(world({
    cameraX: 50, projectiles: [{ id: 1, x: 250, y: 200, vx: 180, vy: 0, w: 10, h: 10, damage: 6, dead: false }],
  }))
  assert.ok(shows(log, [{ x: 195, y: 195, w: 10, h: 10, color: '#ff2bd6' }]))
  assert.ok(shows(log, [{ x: 198, y: 198, w: 4, h: 4, color: '#ffffff' }]))
})

test('R8 원경은 0.4배, 근경은 1배로 움직인다', () => {
  assert.deepEqual({ ...PARALLAX }, { far: 0.4, near: 1 })
  for (const [layer, factor] of [[drawFarLayer, 0.4], [drawNearLayer, 1]]) {
    const at = (cameraX) => {
      const { ctx, log } = fakeCtx()
      layer(ctx, cameraX, 0)
      return log
    }
    for (const camera of [100, 1500]) {
      const dx = camera * factor
      const a = at(0)
      const b = at(camera)
      const moving = at(0).rects.filter((r) => r.w < SCREEN_WIDTH)
      assert.ok(moving.length > 10)
      const inside = moving.filter((r) => r.x - (camera === 100 ? dx : 0) >= 0 && r.x + r.w <= SCREEN_WIDTH)
      if (camera === 100) {
        assert.ok(inside.length > 5)
        assert.ok(shows(b, inside.map((r) => ({ ...r, x: r.x - dx }))), `factor ${factor}`)
      }
      assert.notDeepEqual(a.rects, b.rects)
      // 멀리 가도 화면 오른쪽까지 타일이 채워진다
      assert.ok(b.rects.some((r) => r.w < SCREEN_WIDTH && r.x >= SCREEN_WIDTH - 160))
    }
    const all = draw(world({ cameraX: 333, player: null }))
    const { ctx, log } = fakeCtx()
    layer(ctx, 333, 0)
    assert.ok(shows(all, log.rects), 'drawWorld 가 cameraX 로 이 층을 그린다')
  }
})

test('R9 HUD: hp 채움 폭(100·50·0·음수), 목숨, 점수', () => {
  const bar = (hp) => {
    const log = draw(world({ player: ent('player', { hp, maxHp: 100 }), score: 1234, lives: 2 }))
    assert.ok(log.texts.includes('목숨 2'))
    assert.ok(log.texts.includes('점수 1234'))
    assert.ok(log.rects.some((r) => r.x === 16 && r.y === 16 && r.w === 160 && r.h === 12), '막대 바탕')
    return log.rects.filter((r) => r.x === 16 && r.y === 16 && r.h === 12 && r.color === '#4ade5a').map((r) => r.w)
  }
  assert.deepEqual(bar(100), [160])
  assert.deepEqual(bar(50), [80])
  assert.deepEqual(bar(0), [])
  assert.deepEqual(bar(-20), [])
  assert.deepEqual(bar(250), [160])
  const title = draw(world({ status: 'title' }))
  assert.ok(!title.texts.some((t) => t.startsWith('목숨') || t.startsWith('점수')))
})

test('R10 보스 hp 막대는 bossSpawned 이고 boss 가 있을 때만', () => {
  const boss = () => ent('boss', { x: 500, hp: 150, maxHp: 300 })
  const has = (over) => {
    const log = draw(world(over))
    const back = log.rects.some((r) => r.x === 160 && r.w === 320 && r.h === 10)
    assert.equal(back, log.texts.includes('보스'))
    return back
  }
  assert.equal(has({ bossSpawned: true, enemies: [boss()] }), true)
  assert.equal(has({ bossSpawned: false, enemies: [boss()] }), false)
  assert.equal(has({ bossSpawned: true, enemies: [] }), false)
  assert.equal(has({ bossSpawned: true, enemies: [ent('grunt')] }), false)
  assert.equal(has({ bossSpawned: true, enemies: [boss()], status: 'title' }), false)
  const log = draw(world({ bossSpawned: true, enemies: [boss()] }))
  assert.ok(log.rects.some((r) => r.x === 160 && r.w === 160 && r.h === 10), '절반 채움')
})

const CONTROL_TEXT = ['방향키 이동·앉기', 'Z 펀치', 'X 킥', 'Space 점프', 'P 일시정지', 'Enter 시작·재시작', 'M 음소거']

test('R11 status 별 한국어 문구와 클리어·게임오버 점수', () => {
  const texts = (status) => draw(world({ status, score: 777 })).texts
  const has = (status, ...want) => want.forEach((t) => assert.ok(texts(status).includes(t), `${status}: ${t}`))
  has('title', '아이언 너클', '열연공장 대소동', 'Enter 를 눌러 시작')
  has('paused', '일시정지', 'P 를 눌러 계속')
  has('clear', '클리어!', '점수 777', 'Enter 를 눌러 재시작')
  has('gameover', '게임 오버', '점수 777', 'Enter 를 눌러 재시작')
  assert.deepEqual(texts('playing').sort(), ['목숨 3', '점수 777'])
})

test('R12 title·paused 에 조작 안내 7항목', () => {
  assert.deepEqual([...CONTROLS], CONTROL_TEXT)
  for (const status of ['title', 'paused']) {
    const { texts } = draw(world({ status }))
    for (const t of CONTROL_TEXT) assert.ok(texts.includes(t), `${status}: ${t}`)
  }
  for (const status of ['playing', 'clear', 'gameover']) assert.ok(!draw(world({ status })).texts.includes('Z 펀치'))
})

test('R13 thrower 는 방금 던진 투사체가 앞에 있으면 punch 그림', () => {
  const punching = (eover, pover) => {
    const e = ent('thrower', { x: 400, ...eover })
    const f = e.facing
    const p = { id: 1, x: e.x + f * (14 + 20), y: e.y - 30, vx: f * 180, vy: 0, w: 10, h: 10, damage: 6, dead: false, ...pover }
    const log = draw(world({ player: null, enemies: [e], projectiles: [p] }))
    return shows(log, sprite('thrower', 'punch', 0, e.x, e.y, f))
  }
  assert.equal(punching({}, {}), true)
  assert.equal(punching({ facing: -1 }, {}), true)
  assert.equal(punching({ state: 'walk' }, {}), true)
  assert.equal(punching({ state: 'hurt' }, {}), false)
  assert.equal(punching({}, { x: 414 }), true)
  assert.equal(punching({}, { x: 459 }), true)
  assert.equal(punching({}, { x: 460 }), false)
  assert.equal(punching({}, { x: 413 }), false)
  assert.equal(punching({}, { y: 260 }), false)
  assert.equal(punching({}, { vy: 60 }), false)
  assert.equal(punching({}, { vx: -180 }), false)
})

test('R14 화면 전체를 덮는 fillRect 색은 world.time 에 따라 바뀌지 않는다', () => {
  for (const status of STATUSES) {
    const big = (time) => draw(world({ status, time })).rects
      .filter((r) => r.w * r.h >= (SCREEN_WIDTH * SCREEN_HEIGHT) / 2).map(key)
    const base = big(0)
    assert.ok(base.length > 0)
    for (let t = 0.1; t < 3; t += 0.1) assert.deepEqual(big(t), base, `${status} ${t}`)
  }
})
