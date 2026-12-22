// 타격 판정·체력·점수(작업 2.3): 상자 겹침, 명중 처리, 무적, 목숨, 처치 점수, clear/gameover 전환.
// 규격은 docs/CONTRACT.md 가 정본이다. 바꾸는 필드는 CONTRACT 의 「필드별로 바꿀 수 있는 모듈」 2.3 행과 같다:
// hp·invuln·dead, 맞은 entity 의 state(hurt·down)·stateTime = 0·넉백 vx·attack = null, attack.hitIds,
// projectile.dead, world 의 score·lives·status, events 추가. 위치·크기·facing·world.time 등은 읽기만 한다.
// 적과 투사체를 배열에서 빼거나 만들지 않는다(2.2 의 몫). 브라우저 전용 객체(window, document)를 쓰지 않는다.
import { PLAYER, SCORE } from './config.js'

// ── 이 모듈이 정하는 수치(config.js 에 없는 값) ─────────────────────
/** 앉은 플레이어의 몸 상자 높이 */
const CROUCH_HEIGHT = 36
/** 플레이어가 맞은 뒤 무적(초) */
const HIT_INVULN = 0.8
/** 목숨이 남아 그 자리에서 이어갈 때의 무적(초) */
const RESPAWN_INVULN = 2
/** 투사체에 맞았을 때 넉백 속도(px/초). 투사체에는 knockback 필드가 없다 */
const PROJECTILE_KNOCKBACK = 120

/** 두 상자 `{ x, y, w, h }`(왼쪽 위 기준)가 겹치는지. 변이 맞닿기만 하면 false */
export function boxesOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

/** entity 의 몸 상자. 앉은 플레이어만 높이가 CROUCH_HEIGHT 이고 발 위치는 그대로다. 새 객체를 돌려준다 */
export function getBodyBox(entity) {
  const h = entity.kind === 'player' && entity.state === 'crouch' ? CROUCH_HEIGHT : entity.h
  return { x: entity.x - entity.w / 2, y: entity.y - h, w: entity.w, h }
}

/** 한 프레임의 판정. world 를 제자리에서 바꾸고 아무것도 돌려주지 않는다 */
export function resolveCombat(world, dt) {
  if (world.status !== 'playing') return

  // ① invuln 감소(플레이어와 모든 적)
  const player = world.player
  if (player) player.invuln = Math.max(0, player.invuln - dt)
  for (const enemy of world.enemies) enemy.invuln = Math.max(0, enemy.invuln - dt)

  // ② 플레이어 공격 → 적. 한 단계 안에서는 중간에 멈추지 않는다(배열 순서로 결과가 갈리지 않게)
  if (player && player.attack?.active) {
    const attack = player.attack
    for (const enemy of world.enemies) {
      if (!canBeHit(enemy) || attack.hitIds.includes(enemy.id)) continue
      if (boxesOverlap(attack.box, getBodyBox(enemy))) hitEnemy(world, player, attack, enemy)
    }
  }
  if (world.status !== 'playing') return

  // ③ 적 공격 → 플레이어
  for (const enemy of world.enemies) {
    const attack = enemy.attack
    if (enemy.dead || !attack?.active) continue
    if (!player || !canBeHit(player) || attack.hitIds.includes(player.id)) continue
    if (boxesOverlap(attack.box, getBodyBox(player))) {
      hurtPlayer(world, attack.damage, enemy.facing * attack.knockback)
      attack.hitIds.push(player.id)
    }
  }
  if (world.status !== 'playing') return

  // ④ 투사체 → 플레이어
  for (const p of world.projectiles) {
    if (p.dead || !player || !canBeHit(player)) continue
    const box = { x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h }
    if (boxesOverlap(box, getBodyBox(player))) {
      p.dead = true
      const dir = Math.sign(player.x - p.x) || Math.sign(p.vx) || 1
      hurtPlayer(world, p.damage, dir * PROJECTILE_KNOCKBACK)
    }
  }
}

// ── 비공개 ───────────────────────────────────────────────────
/** 맞을 수 있는 상태인지: 처치되지 않았고 무적이 아니다 */
function canBeHit(target) {
  return !target.dead && !(target.invuln > 0)
}

/** 몸 상자의 중앙. 이벤트 위치로 쓴다 — state 를 바꾸기 전에 구해야 앉은 플레이어가 앉은 상자 기준이 된다 */
function bodyCenter(entity) {
  const box = getBodyBox(entity)
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 }
}

/** 플레이어의 공격이 적을 맞혔을 때. 보스는 살아남으면 hp 만 줄어든다 */
function hitEnemy(world, attacker, attack, enemy) {
  const center = bodyCenter(enemy)
  attack.hitIds.push(enemy.id)
  enemy.hp = Math.max(0, enemy.hp - attack.damage)
  if (enemy.kind !== 'boss') {
    enemy.vx = attacker.facing * attack.knockback
    enemy.state = 'hurt'
    enemy.stateTime = 0
    enemy.attack = null
  }
  world.events.push({ type: 'hit', x: center.x, y: center.y })
  if (enemy.hp === 0) defeatEnemy(world, enemy, center)
}

/** 적 처치: dead·down·점수·enemyDown. 보스면 clear 로 바꾼다 */
function defeatEnemy(world, enemy, center) {
  enemy.dead = true
  enemy.state = 'down'
  enemy.stateTime = 0
  enemy.attack = null
  world.score += SCORE[enemy.kind] ?? 0
  world.events.push({ type: 'enemyDown', x: center.x, y: center.y })
  if (enemy.kind === 'boss' && world.status === 'playing') {
    world.status = 'clear'
    world.events.push({ type: 'clear', x: center.x, y: center.y })
  }
}

/** 플레이어가 맞았을 때. hp 가 0 이 되면 목숨을 하나 쓰고, 남지 않았으면 gameover 다 */
function hurtPlayer(world, damage, vx) {
  const player = world.player
  const center = bodyCenter(player)
  player.hp = Math.max(0, player.hp - damage)
  player.vx = vx
  player.state = 'hurt'
  player.stateTime = 0
  player.attack = null
  player.invuln = HIT_INVULN
  world.events.push({ type: 'playerHurt', x: center.x, y: center.y })
  if (player.hp > 0) return

  world.lives = Math.max(0, world.lives - 1)
  if (world.lives > 0) {
    player.hp = PLAYER.hp
    player.invuln = RESPAWN_INVULN
  } else {
    player.state = 'down'
    world.status = 'gameover'
    world.events.push({ type: 'gameover', x: center.x, y: center.y })
  }
}
