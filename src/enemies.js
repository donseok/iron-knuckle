// 적·보스 AI(작업 2.2): 등장, 이동, 공격, 투사체, 제거. 규격은 docs/CONTRACT.md 가 정본이다.
// 플레이어 값과 hp·dead·invuln·score·lives·status 는 읽기만 한다(2.3 의 몫). 난수와 벽시계를 쓰지 않는다.
// 브라우저 전용 객체(window, document)를 쓰지 않는다 — Node 에서도 불러온다.
import { GROUND_Y, WORLD_WIDTH, SCREEN_WIDTH, ENEMIES, HURT } from './config.js'
import { createEntity, nextId } from './world.js'

/** 등장 표: 플레이어 x 가 at 이상이 되면 한 번 등장한다 */
export const WAVES = Object.freeze([
  { at: 300, grunt: 2, thrower: 0 },
  { at: 800, grunt: 2, thrower: 1 },
  { at: 1300, grunt: 3, thrower: 0 },
  { at: 1800, grunt: 2, thrower: 2 },
  { at: 2300, grunt: 3, thrower: 1 },
].map((wave) => Object.freeze(wave)))

// ── 이 모듈이 정하는 수치(config.js 에 없는 값). 시간은 초, 길이는 px ─────────
const SPAWN_OFFSET = 680
const SPAWN_GAP = 40
const BOSS_TRIGGER_X = 2800
const BOSS_X = 3100
const SIZE = Object.freeze({
  grunt: Object.freeze({ w: 28, h: 52 }),
  thrower: Object.freeze({ w: 28, h: 52 }),
  boss: Object.freeze({ w: 60, h: 80 }),
})
const REMOVE_TIME = 0.6
/** up 은 발(y)에서 상자 세로 중심까지의 높이 */
const GRUNT = Object.freeze({ reach: 36, windup: 0.4, active: 0.1, recovery: 1.0, w: 24, h: 16, up: 30, knockback: 120 })
const THROWER = Object.freeze({ near: 180, far: 240, speed: 60, period: 2.0 })
/** up 은 발(y)에서 투사체 중심까지의 높이. 39~49 를 지나므로 앉으면(PLAYER.crouchH 36) 머리 위로 지나간다 */
const SHOT = Object.freeze({ size: 10, speed: 180, up: 44, spread: 60 })
const BOSS = Object.freeze({ interval: 2.0, fastInterval: 1.3, windup: 0.8 })
const BOSS_MOVES = Object.freeze({
  charge: Object.freeze({ duration: 0.8, speed: 220, w: 30, h: 60, up: 40, knockback: 260, state: 'walk', next: 'slam' }),
  slam: Object.freeze({ duration: 0.2, speed: 0, w: 56, h: 60, up: 30, knockback: 200, state: 'punch', next: 'charge' }),
})
/** 부동소수 누적 오차를 흡수하는 여유 */
const EPS = 1e-9

// ── 기억. entity 에는 규격 밖 필드를 둘 수 없으므로 WeakMap 에 둔다 ─────────
/** world → { fired: 발동한 등장 기준 } */
const worldMemory = new WeakMap()
/** 적 entity → AI 상태 */
const enemyMemory = new WeakMap()

function brainOf(e) {
  let brain = enemyMemory.get(e)
  if (!brain) {
    // phase: grunt 는 move|attack, boss 는 cooldown|windup|act
    brain = { phase: e.kind === 'boss' ? 'cooldown' : 'move', timer: 0, cooldown: 0, move: 'charge', deadTimer: null }
    enemyMemory.set(e, brain)
  }
  return brain
}

/** 적과 투사체를 dt 초만큼 갱신한다. world 를 제자리에서 바꾸고 아무것도 돌려주지 않는다 */
export function updateEnemies(world, dt) {
  if (world.status !== 'playing' || !world.player) return
  // 이번 프레임에 생긴 적과 투사체는 다음 프레임부터 움직인다
  const enemies = world.enemies.slice()
  const projectiles = world.projectiles.slice()
  spawnWaves(world)
  spawnBoss(world)
  for (const e of enemies) updateEnemy(world, e, dt)
  for (const p of projectiles) {
    if (p.dead) continue
    p.x += p.vx * dt
    p.y += p.vy * dt
  }
  world.projectiles = world.projectiles.filter((p) => !p.dead && !outOfWorld(p))
  world.enemies = world.enemies.filter((e) => !(e.dead && brainOf(e).deadTimer >= REMOVE_TIME - EPS))
}

// ── 등장 ─────────────────────────────────────────────────────
function spawnWaves(world) {
  let memory = worldMemory.get(world)
  if (!memory) {
    memory = { fired: new Set() }
    worldMemory.set(world, memory)
  }
  for (const wave of WAVES) {
    if (memory.fired.has(wave.at) || world.player.x < wave.at) continue
    memory.fired.add(wave.at)
    const kinds = [...Array(wave.grunt).fill('grunt'), ...Array(wave.thrower).fill('thrower')]
    kinds.forEach((kind, i) => spawn(world, kind, world.cameraX + SPAWN_OFFSET + SPAWN_GAP * i))
  }
}

function spawnBoss(world) {
  if (world.bossSpawned || world.player.x < BOSS_TRIGGER_X || world.enemies.length > 0) return
  spawn(world, 'boss', BOSS_X)
  world.bossSpawned = true
  world.events.push({ type: 'bossSpawn', x: BOSS_X, y: GROUND_Y })
}

function spawn(world, kind, x) {
  world.enemies.push(createEntity({ kind, x, y: GROUND_Y, ...SIZE[kind], hp: ENEMIES[kind].hp }))
}

// ── 적 공통 ──────────────────────────────────────────────────
function updateEnemy(world, e, dt) {
  const brain = brainOf(e)
  e.stateTime += dt

  if (e.dead) {
    brain.deadTimer = brain.deadTimer === null ? 0 : brain.deadTimer + dt
    return stop(e)
  }
  if (e.state === 'down') return stop(e)
  // boss 는 hurt 로 끊기지 않는다: 아래 AI 가 같은 프레임에 state 와 vx 를 되돌린다
  if (e.state === 'hurt' && e.kind !== 'boss') return recover(e, brain, dt)

  if (e.kind === 'grunt') updateGrunt(world, e, brain, dt)
  else if (e.kind === 'thrower') updateThrower(world, e, brain, dt)
  else updateBoss(world, e, brain, dt)
}

function stop(e) {
  e.attack = null
  e.vx = 0
}

/** hurt: 공격을 버리고 넉백으로 미끄러지다가 idle 로 돌아간다. 투척 타이머(cooldown)는 멈춰 있다 */
function recover(e, brain, dt) {
  e.attack = null
  brain.phase = 'move'
  brain.timer = 0
  const step = HURT.decel * dt
  e.vx = Math.abs(e.vx) <= step ? 0 : e.vx - Math.sign(e.vx) * step
  move(e, dt)
  if (e.stateTime >= HURT.time - EPS) setState(e, 'idle')
}

function setState(e, state) {
  if (e.state !== state) {
    e.state = state
    e.stateTime = 0
  }
}

/** 움직인 프레임에만 월드 안으로 자른다 — 화면 밖 등장 위치를 순간이동시키지 않는다 */
function move(e, dt) {
  if (e.vx === 0) return
  e.x = Math.min(WORLD_WIDTH - e.w / 2, Math.max(e.w / 2, e.x + e.vx * dt))
}

function face(e, player) {
  const dx = player.x - e.x
  if (dx !== 0) e.facing = Math.sign(dx)
}

function newAttack(damage, knockback, w, h) {
  return { id: nextId(), box: { x: 0, y: 0, w, h }, damage, knockback, active: true, hitIds: [] }
}

/** 공격 상자를 몸 앞에 붙인다 */
function placeBox(e, up) {
  const box = e.attack.box
  box.x = e.facing === 1 ? e.x + e.w / 2 : e.x - e.w / 2 - box.w
  box.y = e.y - up - box.h / 2
}

/**
 * boss 의 공격 상자는 몸 중심에서 앞으로 뻗는다 — 몸 앞에만 붙이면 몸에 겹쳐 선 플레이어가 영영 안 맞는다.
 * 매 프레임 불리므로 너비는 누적하지 않고 정의값에서 다시 계산한다
 */
function placeBossBox(e, def) {
  const box = e.attack.box
  box.w = def.w + e.w / 2
  box.x = e.facing === 1 ? e.x : e.x - box.w
  box.y = e.y - def.up - box.h / 2
}

// ── grunt ────────────────────────────────────────────────────
function updateGrunt(world, e, brain, dt) {
  face(e, world.player)
  if (brain.phase === 'attack') {
    brain.timer += dt
    if (brain.timer < GRUNT.windup + GRUNT.active + GRUNT.recovery - EPS) return swing(e, brain.timer)
    brain.phase = 'move'
  }
  const distance = Math.abs(world.player.x - e.x)
  if (distance <= GRUNT.reach + EPS) {
    brain.phase = 'attack'
    brain.timer = 0
    return prepare(e)
  }
  // 36 을 넘어 지나치지 않는다
  e.vx = e.facing * Math.min(ENEMIES.grunt.speed, (distance - GRUNT.reach) / dt)
  setState(e, 'walk')
  move(e, dt)
}

/** 공격 중: 준비 → 판정 → 대기 */
function swing(e, t) {
  if (t < GRUNT.windup - EPS) return prepare(e)
  if (t >= GRUNT.windup + GRUNT.active - EPS) return rest(e)
  e.vx = 0
  e.attack ??= newAttack(ENEMIES.grunt.damage, GRUNT.knockback, GRUNT.w, GRUNT.h)
  placeBox(e, GRUNT.up)
  setState(e, 'punch')
}

// ── thrower ──────────────────────────────────────────────────
function updateThrower(world, e, brain, dt) {
  e.attack = null
  face(e, world.player)
  const distance = Math.abs(world.player.x - e.x)
  const dir = distance < THROWER.near - EPS ? -1 : distance > THROWER.far + EPS ? 1 : 0
  e.vx = dir * e.facing * THROWER.speed
  setState(e, dir === 0 ? 'idle' : 'walk')
  move(e, dt)

  // 화면 밖에서는 타이머가 흐르지 않는다
  if (e.x < world.cameraX || e.x > world.cameraX + SCREEN_WIDTH) return
  brain.cooldown += dt
  if (brain.cooldown >= THROWER.period - EPS) {
    brain.cooldown = 0
    shoot(world, e, 0, ENEMIES.thrower.projectileDamage)
    world.events.push({ type: 'throw', x: e.x, y: e.y })
  }
}

/** 바라보는 쪽 몸 앞에서 투사체 1발 */
function shoot(world, e, vy, damage) {
  world.projectiles.push({
    id: nextId(),
    x: e.x + (e.facing * e.w) / 2,
    y: e.y - SHOT.up,
    vx: e.facing * SHOT.speed,
    vy,
    w: SHOT.size,
    h: SHOT.size,
    damage,
    dead: false,
  })
}

function outOfWorld(p) {
  return p.x + p.w / 2 < 0 || p.x - p.w / 2 > WORLD_WIDTH || p.y - p.h / 2 > GROUND_Y || p.y + p.h / 2 < 0
}

// ── boss ─────────────────────────────────────────────────────
/** 대기(cooldown) → 준비(windup) → 행동(act: 돌진·내려치기 번갈아) */
function updateBoss(world, e, brain, dt) {
  const enraged = e.hp <= e.maxHp * 0.5
  brain.timer += dt

  if (brain.phase === 'cooldown') {
    face(e, world.player)
    if (brain.timer >= (enraged ? BOSS.fastInterval : BOSS.interval) - EPS) {
      brain.phase = 'windup'
      brain.timer = 0
      return prepare(e)
    }
    return rest(e)
  }

  const def = BOSS_MOVES[brain.move]
  if (brain.phase === 'windup') {
    if (brain.timer < BOSS.windup - EPS) return prepare(e)
    brain.phase = 'act'
    brain.timer = 0
    e.attack = newAttack(ENEMIES.boss.damage, def.knockback, def.w, def.h)
    if (enraged) {
      for (const vy of [-SHOT.spread, 0, SHOT.spread]) shoot(world, e, vy, ENEMIES.boss.damage)
      world.events.push({ type: 'throw', x: e.x, y: e.y })
    }
  }

  if (brain.timer >= def.duration - EPS) {
    brain.phase = 'cooldown'
    brain.timer = 0
    brain.move = def.next
    return rest(e)
  }
  e.vx = e.facing * def.speed
  setState(e, def.state)
  move(e, dt)
  placeBossBox(e, def)
  // 월드 끝에 닿은 프레임까지는 판정이 살아 있고, 다음 프레임에 끝난다
  if (e.vx !== 0 && (e.x <= e.w / 2 || e.x >= WORLD_WIDTH - e.w / 2)) brain.timer = def.duration
}

/** 제자리에서 공격 없이 서 있는다 */
function rest(e) {
  stop(e)
  setState(e, 'idle')
}

/** 공격 준비: 제자리에 멈추고 windup 으로 드러낸다 — 그리기(2.4)가 예고 동작을 그릴 수 있다 */
function prepare(e) {
  stop(e)
  setState(e, 'windup')
}
