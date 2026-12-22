// 「초보 가정 봇」(docs/tasks/4.1/design.md 3.1). 시험 파일이 아니라 balance·integration 이 같이 쓰는 도우미다.
// world 를 읽기만 하고 입력만 만든다. 동작은 설계서에서 못박았다 — 시간 목표를 맞추려고 고치지 않는다.
import { newGame, stepGame } from '../src/game.js'
import { DT } from '../src/config.js'

export const REACTION_STEPS = 15
export const ATTACK_EVERY = 24

export const NONE = Object.freeze({
  left: false, right: false, down: false,
  jumpPressed: false, punchPressed: false, kickPressed: false,
  startPressed: false, pausePressed: false, mutePressed: false,
})
export const inp = (over = {}) => ({ ...NONE, ...over })
/** 방향(1 오른쪽, -1 왼쪽)으로 걷는 입력 */
const go = (dir) => inp({ right: dir === 1, left: dir !== 1 })

/** 봇 하나. 새 게임마다 새로 만든다(반응 지연 기록과 펀치 시각을 담는다) */
export function createBot() {
  const history = []
  let step = 0
  let lastPunch = -ATTACK_EVERY

  return (world) => {
    history.push({
      enemies: world.enemies.filter((e) => !e.dead).map(({ id, kind, x, state, facing }) => ({ id, kind, x, state, facing })),
      projectiles: world.projectiles.filter((p) => !p.dead).map(({ x, vx }) => ({ x, vx })),
    })
    if (history.length > REACTION_STEPS + 1) history.shift()
    const seen = history.length > REACTION_STEPS ? history[0] : { enemies: [], projectiles: [] }
    const now = step++
    if (now === 0) return inp({ startPressed: true })

    const p = world.player
    const dist = (e) => Math.abs(p.x - e.x)
    const away = (e) => (p.x - e.x > 0 ? 1 : -1)
    const toward = (e) => (e.x - p.x > 0 ? 1 : -1)
    const enemies = seen.enemies.slice().sort((a, b) => dist(a) - dist(b))

    // 1. 공격하는 보스: 등 뒤면 가만히, 앞이면 지나가거나 달아난다
    const boss = enemies.find((e) => e.kind === 'boss' && ['windup', 'walk', 'punch'].includes(e.state))
    if (boss) {
      if (Math.sign(p.x - boss.x) !== boss.facing) return inp()
      return go(dist(boss) < 90 ? -boss.facing : boss.facing)
    }
    // 2. 준비 동작 중인 grunt 에게서 물러난다
    const grunt = enemies.find((e) => e.kind === 'grunt' && e.state === 'windup' && dist(e) < 60)
    if (grunt) return go(away(grunt))
    // 3. 다가오는 투사체는 앉아 피한다
    if (seen.projectiles.some((s) => Math.abs(s.x - p.x) < 70 && (p.x - s.x) * s.vx > 0)) return inp({ down: true })
    // 4~8. 가장 가까운 적에게 다가가 때린다
    const target = enemies[0]
    if (!target) return go(1)
    const isBoss = target.kind === 'boss'
    if (dist(target) > (isBoss ? 60 : 46)) return go(toward(target))
    if (!isBoss && dist(target) < 24) return go(away(target))
    if (p.facing !== toward(target) && !(isBoss && dist(target) < 20)) return go(toward(target))
    if (now - lastPunch >= ATTACK_EVERY) {
      lastPunch = now
      return inp({ punchPressed: true })
    }
    return inp()
  }
}

/**
 * 봇으로 title 부터 돌린다. until(world, events) 가 참이 되거나 maxSteps 를 채우면 멈춘다.
 * 돌려준 events 는 모든 갱신의 것이며 각각 그때의 world.time(at)을 달고 있다.
 */
export function playBot({ maxSteps = 36000, until = (w) => w.status === 'clear' || w.status === 'gameover' } = {}) {
  let world = newGame()
  const bot = createBot()
  const events = []
  let steps = 0
  while (steps < maxSteps) {
    world = stepGame(world, bot(world), DT)
    steps++
    for (const e of world.events) events.push({ ...e, at: world.time })
    world.events.length = 0
    if (until(world, events)) break
  }
  return { world, events, steps }
}
