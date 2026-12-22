// 플레이어 조작(작업 2.1): 이동, 점프, 앉기, 공격. 규격은 docs/CONTRACT.md 가 정본이다.
// 키보드를 직접 읽지 않고 input 인자만 쓴다. hp·score·lives·invuln 은 바꾸지 않는다(2.3 의 몫).
// 브라우저 전용 객체(window, document)를 쓰지 않는다 — Node 에서도 불러온다.
import { GROUND_Y, WORLD_WIDTH, PLAYER, GRAVITY, DAMAGE } from './config.js'
import { createEntity, nextId } from './world.js'

// ── 이 모듈이 정하는 수치(config.js 에 없는 값) ─────────────────────
/** 시작 위치 */
const START_X = 80
/** hurt 에서 idle 로 돌아가기까지(초) */
const HURT_TIME = 0.3
/** hurt·down 동안 vx 를 줄이는 감속도(px/초²) */
const HURT_DECEL = 600
/** 부동소수 누적 오차를 흡수하는 여유(초). 1/60 을 여러 번 더해도 경계 프레임이 밀리지 않게 한다 */
const EPS = 1e-9

/**
 * 공격 정의. 시간은 공격을 시작한 뒤의 초, 상자는 바라보는 쪽 몸 앞에 붙는다.
 * up 은 발(y)에서 상자 세로 중심까지의 높이다.
 * duration 은 최대 길이다 — 점프킥은 그 전에 착지하면 끝난다. 점프킥은 내내 판정이 살아 있다.
 */
const ATTACKS = Object.freeze({
  punch: Object.freeze({ duration: 0.25, activeFrom: 0.05, activeTo: 0.15, w: 26, h: 16, up: 42, damage: DAMAGE.punch, knockback: 120 }),
  kick: Object.freeze({ duration: 0.35, activeFrom: 0.10, activeTo: 0.20, w: 34, h: 18, up: 28, damage: DAMAGE.kick, knockback: 180 }),
  jumpkick: Object.freeze({ duration: 0.4, activeFrom: 0, activeTo: Infinity, w: 32, h: 20, up: 30, damage: DAMAGE.jumpkick, knockback: 220 }),
})

/** 시작 위치에 선 player entity */
export function createPlayer() {
  return createEntity({ kind: 'player', x: START_X, y: GROUND_Y, w: PLAYER.w, h: PLAYER.h, hp: PLAYER.hp })
}

/** 플레이어를 dt 초만큼 갱신한다. world 를 제자리에서 바꾸고 아무것도 돌려주지 않는다 */
export function updatePlayer(world, input, dt) {
  const p = world.player
  if (!p) return
  p.stateTime += dt

  if (p.state === 'down') {
    p.attack = null
    slowDown(p, dt)
  } else if (p.state === 'hurt') {
    p.attack = null
    slowDown(p, dt)
    if (p.stateTime >= HURT_TIME - EPS) setState(p, onGround(p) ? 'idle' : 'jump')
  } else if (p.state === 'punch' || p.state === 'kick') {
    p.vx = 0
    if (p.stateTime >= ATTACKS[p.state].duration - EPS) endAttack(p, 'idle')
  } else if (p.state === 'jumpkick') {
    steer(p, input)
    if (p.stateTime >= ATTACKS.jumpkick.duration - EPS) endAttack(p, 'jump')
  } else if (onGround(p)) {
    controlGround(world, p, input)
  } else {
    steer(p, input)
    if (input.kickPressed) startAttack(world, p, 'jumpkick', 'kick')
  }

  move(p, dt)
  if (p.attack) placeAttack(p)
}

function onGround(p) {
  return p.y >= GROUND_Y && p.vy >= 0
}

function setState(p, state) {
  if (p.state !== state) {
    p.state = state
    p.stateTime = 0
  }
}

/** 지면에서 입력 처리. 공격 → 점프 → 앉기 → 걷기 순으로 본다 */
function controlGround(world, p, input) {
  if (input.punchPressed) return startAttack(world, p, 'punch', 'punch')
  if (input.kickPressed) return startAttack(world, p, 'kick', 'kick')
  if (input.jumpPressed) {
    steer(p, input)
    p.vy = PLAYER.jumpSpeed
    setState(p, 'jump')
    world.events.push({ type: 'jump', x: p.x, y: p.y })
    return
  }
  if (input.down) {
    p.vx = 0
    return setState(p, 'crouch')
  }
  steer(p, input)
  setState(p, p.vx === 0 ? 'idle' : 'walk')
}

/** 좌우 입력으로 vx 와 facing 을 정한다. 둘 다 누르거나 둘 다 떼면 멈춘다 */
function steer(p, input) {
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0)
  p.vx = dir * PLAYER.speed
  if (dir !== 0) p.facing = dir
}

function startAttack(world, p, kind, eventType) {
  const def = ATTACKS[kind]
  if (kind !== 'jumpkick') p.vx = 0
  setState(p, kind)
  p.attack = { id: nextId(), box: { x: 0, y: 0, w: def.w, h: def.h }, damage: def.damage, knockback: def.knockback, active: false, hitIds: [] }
  world.events.push({ type: eventType, x: p.x, y: p.y })
}

function endAttack(p, state) {
  p.attack = null
  setState(p, state === 'jump' && onGround(p) ? 'idle' : state)
}

/** 상자를 지금 위치와 facing 에 맞추고 이번 프레임의 active 를 정한다 */
function placeAttack(p) {
  const def = ATTACKS[p.state]
  const box = p.attack.box
  box.x = p.facing === 1 ? p.x + p.w / 2 : p.x - p.w / 2 - def.w
  box.y = p.y - def.up - def.h / 2
  p.attack.active = p.stateTime >= def.activeFrom - EPS && p.stateTime < def.activeTo - EPS
}

/** hurt·down 의 미끄러짐: vx 를 0 쪽으로 서서히 줄인다 */
function slowDown(p, dt) {
  const step = HURT_DECEL * dt
  p.vx = Math.abs(p.vx) <= step ? 0 : p.vx - Math.sign(p.vx) * step
}

/** 속도로 위치를 옮긴다. 공중이면 중력을 받고, 지면에 닿으면 y = GROUND_Y 로 맞춘다 */
function move(p, dt) {
  const airborne = !onGround(p)
  if (airborne) {
    p.vy += GRAVITY * dt
    p.y += p.vy * dt
    if (p.y >= GROUND_Y) {
      p.y = GROUND_Y
      p.vy = 0
      land(p)
    }
  }
  p.x = Math.min(WORLD_WIDTH - p.w / 2, Math.max(p.w / 2, p.x + p.vx * dt))
}

/** 착지: 점프는 idle 로, 점프킥은 끝낸다. hurt·down 은 그대로 둔다 */
function land(p) {
  if (p.state === 'jump') setState(p, 'idle')
  else if (p.state === 'jumpkick') endAttack(p, 'idle')
}
