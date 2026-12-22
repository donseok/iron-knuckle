import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPlayer, updatePlayer } from '../src/player.js'
import { createWorld } from '../src/world.js'
import { DT, GROUND_Y, PLAYER, WORLD_WIDTH, DAMAGE } from '../src/config.js'

const NO_INPUT = Object.freeze({
  left: false, right: false, down: false, jumpPressed: false, punchPressed: false, kickPressed: false,
})
const input = (over = {}) => ({ ...NO_INPUT, ...over })

function setup(props = {}) {
  const world = createWorld()
  world.status = 'playing'
  world.player = Object.assign(createPlayer(), props)
  return world
}

/** frames 프레임 동안 같은 입력을 넣는다. 함수를 넘기면 프레임 번호(0부터)로 입력을 만든다 */
function run(world, frames, inp = NO_INPUT) {
  for (let i = 0; i < frames; i++) updatePlayer(world, typeof inp === 'function' ? inp(i) : inp, DT)
}

// ── 생성 ─────────────────────────────────────────────────────
test('createPlayer 는 시작 위치와 PLAYER 수치를 쓴 player entity 를 돌려준다', () => {
  const p = createPlayer()
  assert.equal(p.kind, 'player')
  assert.equal(p.x, 80)
  assert.equal(p.y, GROUND_Y)
  assert.equal(p.hp, PLAYER.hp)
  assert.equal(p.maxHp, PLAYER.hp)
  assert.equal(p.w, PLAYER.w)
  assert.equal(p.h, PLAYER.h)
  assert.equal(p.state, 'idle')
  assert.equal(p.attack, null)
})

test('createPlayer 는 부를 때마다 다른 id 를 쓴다', () => {
  assert.notEqual(createPlayer().id, createPlayer().id)
})

test('updatePlayer 는 아무것도 돌려주지 않는다', () => {
  assert.equal(updatePlayer(setup(), NO_INPUT, DT), undefined)
})

// ── 이동 ─────────────────────────────────────────────────────
test('오른쪽을 1초 누르면 x 가 약 140 늘고 walk 상태로 오른쪽을 본다', () => {
  const world = setup()
  run(world, 60, input({ right: true }))
  assert.ok(Math.abs(world.player.x - (80 + PLAYER.speed)) < 1e-6, 'x=' + world.player.x)
  assert.equal(world.player.state, 'walk')
  assert.equal(world.player.facing, 1)
})

test('왼쪽을 누르면 왼쪽으로 가고 facing 이 -1 이 된다', () => {
  const world = setup({ x: 500 })
  run(world, 30, input({ left: true }))
  assert.ok(Math.abs(world.player.x - (500 - PLAYER.speed / 2)) < 1e-6)
  assert.equal(world.player.facing, -1)
})

test('입력을 떼면 멈추고 idle 이 된다', () => {
  const world = setup()
  run(world, 10, input({ right: true }))
  run(world, 1)
  const x = world.player.x
  run(world, 10)
  assert.equal(world.player.x, x)
  assert.equal(world.player.vx, 0)
  assert.equal(world.player.state, 'idle')
})

test('월드 왼쪽 끝을 넘지 않는다', () => {
  const world = setup()
  run(world, 120, input({ left: true }))
  assert.ok(world.player.x - world.player.w / 2 >= 0, 'x=' + world.player.x)
})

test('월드 오른쪽 끝을 넘지 않는다', () => {
  const world = setup({ x: WORLD_WIDTH - 40 })
  run(world, 120, input({ right: true }))
  assert.ok(world.player.x + world.player.w / 2 <= WORLD_WIDTH, 'x=' + world.player.x)
})

test('stateTime 은 같은 상태에서 dt 만큼 늘고 상태가 바뀌면 0 부터 다시 센다', () => {
  const world = setup()
  run(world, 3, input({ right: true }))
  assert.ok(Math.abs(world.player.stateTime - 2 * DT) < 1e-9)
  run(world, 1)
  assert.equal(world.player.state, 'idle')
  assert.equal(world.player.stateTime, 0)
})

// ── 점프 ─────────────────────────────────────────────────────
test('점프하면 jump 상태로 올라갔다가 y = 300 으로 착지한다', () => {
  const world = setup()
  run(world, 1, input({ jumpPressed: true }))
  assert.equal(world.player.state, 'jump')
  assert.ok(world.player.y < GROUND_Y)
  let top = GROUND_Y
  for (let i = 0; i < 120; i++) { run(world, 1); top = Math.min(top, world.player.y) }
  assert.equal(world.player.y, GROUND_Y)
  assert.equal(world.player.vy, 0)
  assert.equal(world.player.state, 'idle')
  // 최고 높이는 v²/2g = 420²/2400 ≈ 73.5 근처
  assert.ok(GROUND_Y - top > 65 && GROUND_Y - top < 80, 'top=' + top)
})

test('공중에서는 다시 점프하지 않는다', () => {
  const world = setup()
  run(world, 1, input({ jumpPressed: true }))
  run(world, 10)
  const vy = world.player.vy
  run(world, 1, input({ jumpPressed: true }))
  assert.ok(world.player.vy > vy, '중력으로만 vy 가 늘어야 한다')
  assert.equal(world.events.filter(e => e.type === 'jump').length, 1)
})

test('공중에서 좌우로 움직일 수 있다', () => {
  const world = setup({ x: 400 })
  run(world, 1, input({ jumpPressed: true }))
  run(world, 20, input({ right: true }))
  assert.ok(world.player.x > 400 + 40)
  assert.equal(world.player.state, 'jump')
})

test('점프를 시작하면 jump 이벤트를 한 번만 넣는다', () => {
  const world = setup()
  run(world, 1, input({ jumpPressed: true }))
  run(world, 30)
  assert.deepEqual(world.events.map(e => e.type), ['jump'])
  assert.equal(world.events[0].x, 80)
})

// ── 앉기 ─────────────────────────────────────────────────────
test('지면에서 아래 키를 누르는 동안 crouch 이고 움직이지 않는다', () => {
  const world = setup()
  run(world, 20, input({ down: true, right: true }))
  assert.equal(world.player.state, 'crouch')
  assert.equal(world.player.x, 80)
  run(world, 1)
  assert.equal(world.player.state, 'idle')
})

// ── 공격 ─────────────────────────────────────────────────────
/** 공격 시작 뒤 프레임마다 [stateTime, active, box] 를 모은다 */
function trace(world, startInput, frames) {
  const out = []
  run(world, 1, startInput)
  for (let i = 0; i < frames; i++) {
    const p = world.player
    out.push({ t: p.stateTime, state: p.state, active: p.attack?.active ?? null, box: p.attack && { ...p.attack.box } })
    run(world, 1)
  }
  return out
}

test('펀치는 0.05~0.15초에만 active 이고 0.25초 뒤 끝난다', () => {
  const world = setup()
  const frames = trace(world, input({ punchPressed: true }), 20)
  for (const f of frames.filter(f => f.state === 'punch')) {
    if (f.t < 0.045 || f.t > 0.155) assert.equal(f.active, f.t >= 0.05 && f.t < 0.15, 't=' + f.t)
    if (f.t > 0.06 && f.t < 0.14) assert.equal(f.active, true, 't=' + f.t)
  }
  assert.ok(frames.some(f => f.active === true))
  assert.equal(frames.filter(f => f.state === 'punch').length, 15) // 0.25초 = 15프레임
  assert.equal(world.player.state, 'idle')
  assert.equal(world.player.attack, null)
})

test('킥은 0.10~0.20초에만 active 이고 0.35초 뒤 끝난다', () => {
  const world = setup()
  const frames = trace(world, input({ kickPressed: true }), 25)
  for (const f of frames.filter(f => f.state === 'kick')) {
    if (f.t < 0.095 || f.t > 0.205) assert.equal(f.active, f.t >= 0.1 && f.t < 0.2, 't=' + f.t)
    if (f.t > 0.11 && f.t < 0.19) assert.equal(f.active, true, 't=' + f.t)
  }
  assert.equal(frames.filter(f => f.state === 'kick').length, 21) // 0.35초 = 21프레임
  assert.equal(world.player.state, 'idle')
})

test('펀치 상자는 바라보는 쪽 앞, 발에서 위로 42 에 26x16 으로 생긴다', () => {
  const world = setup({ x: 400 })
  run(world, 1, input({ punchPressed: true }))
  const { box, damage } = world.player.attack
  assert.deepEqual({ w: box.w, h: box.h }, { w: 26, h: 16 })
  assert.equal(box.x, 400 + PLAYER.w / 2)
  assert.equal(box.y + box.h / 2, GROUND_Y - 42)
  assert.equal(damage, DAMAGE.punch)
})

test('왼쪽을 볼 때는 상자가 몸 왼쪽에 생긴다', () => {
  const world = setup({ x: 400, facing: -1 })
  run(world, 1, input({ kickPressed: true }))
  const { box, damage } = world.player.attack
  assert.deepEqual({ w: box.w, h: box.h }, { w: 34, h: 18 })
  assert.equal(box.x + box.w, 400 - PLAYER.w / 2)
  assert.equal(box.y + box.h / 2, GROUND_Y - 28)
  assert.equal(damage, DAMAGE.kick)
})

test('공격을 시작할 때 새 attack.id 와 빈 hitIds 를 만들고 knockback 을 준다', () => {
  const world = setup()
  run(world, 1, input({ punchPressed: true }))
  const first = world.player.attack
  assert.deepEqual(first.hitIds, [])
  assert.ok(first.knockback > 0)
  run(world, 15)
  run(world, 1, input({ punchPressed: true }))
  assert.notEqual(world.player.attack.id, first.id)
  assert.notEqual(world.player.attack.hitIds, first.hitIds)
})

test('공격 중에는 새 공격을 시작하지 않는다', () => {
  const world = setup()
  run(world, 1, input({ punchPressed: true }))
  const id = world.player.attack.id
  run(world, 5, input({ kickPressed: true, punchPressed: true }))
  assert.equal(world.player.state, 'punch')
  assert.equal(world.player.attack.id, id)
  assert.deepEqual(world.events.map(e => e.type), ['punch'])
})

test('지상 공격 중에는 이동하지 않는다', () => {
  const world = setup()
  run(world, 3, input({ right: true }))
  const x = world.player.x
  run(world, 1, input({ right: true, punchPressed: true }))
  run(world, 10, input({ right: true }))
  assert.equal(world.player.x, x)
})

test('펀치와 킥은 punch·kick 이벤트를 한 번씩 넣는다', () => {
  const world = setup()
  run(world, 1, input({ punchPressed: true }))
  run(world, 20)
  run(world, 1, input({ kickPressed: true }))
  run(world, 30)
  assert.deepEqual(world.events.map(e => e.type), ['punch', 'kick'])
})

test('공중에서 킥을 누르면 점프킥(kick 이벤트, 32x20)이 되고 착지하면 끝난다', () => {
  const world = setup()
  run(world, 1, input({ jumpPressed: true }))
  run(world, 1, input({ kickPressed: true }))
  const p = world.player
  assert.equal(p.state, 'jumpkick')
  assert.equal(p.attack.active, true)
  assert.deepEqual({ w: p.attack.box.w, h: p.attack.box.h }, { w: 32, h: 20 })
  assert.equal(p.attack.damage, DAMAGE.jumpkick)
  assert.deepEqual(world.events.map(e => e.type), ['jump', 'kick'])
  run(world, 120)
  assert.equal(p.y, GROUND_Y)
  assert.equal(p.state, 'idle')
  assert.equal(p.attack, null)
})

test('점프킥은 0.4초를 넘지 않고 그 뒤에는 공중이면 jump 로 돌아간다', () => {
  const world = setup()
  run(world, 1, input({ jumpPressed: true }))
  run(world, 1, input({ kickPressed: true }))
  // 일부러 공중에 오래 머물게 중력을 거스르는 높이에서 시작한다
  world.player.y = 0; world.player.vy = 0
  run(world, 24)
  assert.equal(world.player.state, 'jump')
  assert.equal(world.player.attack, null)
})

test('점프킥 상자는 몸을 따라 움직인다', () => {
  const world = setup({ x: 400 })
  run(world, 1, input({ jumpPressed: true }))
  run(world, 1, input({ kickPressed: true }))
  run(world, 5, input({ right: true }))
  const { box } = world.player.attack
  assert.equal(box.x, world.player.x + PLAYER.w / 2)
})

// ── hurt · down ──────────────────────────────────────────────
test('hurt 동안 입력을 무시하고 vx 를 서서히 줄이며 0.3초 뒤 idle 로 돌아간다', () => {
  const world = setup({ x: 400, state: 'hurt', stateTime: 0, vx: 200 })
  run(world, 1, input({ left: true, jumpPressed: true, punchPressed: true }))
  const p = world.player
  assert.equal(p.state, 'hurt')
  assert.ok(p.vx > 0 && p.vx < 200, 'vx=' + p.vx)
  assert.equal(p.attack, null)
  assert.equal(p.vy, 0)
  run(world, 15, input({ left: true, kickPressed: true }))
  assert.equal(p.state, 'hurt') // 16프레임 ≈ 0.27초
  run(world, 2, input({ left: true, kickPressed: true }))
  assert.equal(p.state, 'idle') // 18프레임 = 0.3초
  assert.deepEqual(world.events, [])
})

test('hurt 에 들어오면 진행 중이던 공격을 지운다', () => {
  const world = setup()
  run(world, 3, input({ punchPressed: true }))
  world.player.state = 'hurt'; world.player.stateTime = 0
  run(world, 1)
  assert.equal(world.player.attack, null)
})

test('down 이면 입력을 무시한다', () => {
  const world = setup({ x: 400, state: 'down' })
  run(world, 60, input({ right: true, jumpPressed: true, kickPressed: true, punchPressed: true }))
  assert.equal(world.player.state, 'down')
  assert.equal(world.player.x, 400)
  assert.equal(world.player.y, GROUND_Y)
  assert.deepEqual(world.events, [])
})

test('hp·score·lives·invuln 은 바꾸지 않는다', () => {
  const world = setup({ hp: 42, invuln: 0.5 })
  world.score = 7; world.lives = 2
  run(world, 30, i => input({ right: i % 2 === 0, jumpPressed: i === 0, kickPressed: i === 5, punchPressed: i === 20 }))
  assert.deepEqual([world.player.hp, world.player.invuln, world.score, world.lives], [42, 0.5, 7, 2])
})
