// 난이도 판정(작업 4.1): 고정한 「초보 가정 봇」으로 실제 stepGame 을 돌린다. 기준은 docs/tasks/4.1/design.md 3.1.
// 게임 시간은 world.time(시뮬레이션 초)만 쓴다. 벽시계(performance.now)는 B7 의 처리 시간 기록에만 쓰고 단언하지 않는다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newGame, stepGame } from '../src/game.js'
import { drawWorld } from '../src/render.js'
import { playEvents } from '../src/audio.js'
import { DT, ENEMIES } from '../src/config.js'
import { createBot, playBot, NONE, inp } from './bot.js'

/** 처음 하는 사람은 봇보다 1.5배 오래 걸린다는 가정(측정 근거 없음, 담당자 결정 1) */
const HUMAN_FACTOR = 1.5
const TOTAL = [180 / HUMAN_FACTOR, 300 / HUMAN_FACTOR]
const BOSS = [40 / HUMAN_FACTOR, 90 / HUMAN_FACTOR]

const count = (events, type) => events.filter((e) => e.type === type).length
const sec = (t) => `${t.toFixed(1)}초`

let cached
/** B1~B3 이 같이 보는 봇의 한 판 */
function botRun() {
  if (cached) return cached
  const { world, events, steps } = playBot()
  const spawn = events.find((e) => e.type === 'bossSpawn')
  cached = {
    world, events, steps,
    total: world.time,
    boss: spawn ? world.time - spawn.at : null,
    hurts: count(events, 'playerHurt'),
  }
  return cached
}

test('B0 수치는 상·하한 안에 있다(샌드백·무해한 적 방지)', () => {
  assert.ok(ENEMIES.grunt.hp <= 100, 'grunt.hp')
  assert.ok(ENEMIES.thrower.hp <= 70, 'thrower.hp')
  assert.ok(ENEMIES.boss.hp <= 900, 'boss.hp')
  assert.ok(ENEMIES.grunt.damage >= 5, 'grunt.damage')
  assert.ok(ENEMIES.boss.damage >= 8, 'boss.damage')
  assert.ok(ENEMIES.thrower.projectileDamage >= 3, 'projectileDamage')
})

test('B1 봇이 title 에서 보스를 쓰러뜨리고 clear 에 도달한다', (t) => {
  const run = botRun()
  t.diagnostic(`총 ${sec(run.total)}, 보스전 ${run.boss === null ? '없음' : sec(run.boss)}, 상태 ${run.world.status}, `
    + `목숨 ${run.world.lives}, hp ${run.world.player.hp}, 피격 ${run.hurts}회`)
  assert.equal(run.world.status, 'clear')
  assert.equal(count(run.events, 'bossSpawn'), 1)
  assert.equal(count(run.events, 'clear'), 1)
  assert.ok(run.world.lives >= 1)
})

test('B2 봇의 총 시간은 120~200초다(사람 3~5분 / 1.5)', () => {
  const run = botRun()
  assert.equal(run.world.status, 'clear')
  assert.ok(run.total >= TOTAL[0] && run.total <= TOTAL[1], `총 ${sec(run.total)}`)
})

test('B3 봇의 보스전은 26.7~60초다(사람 40~90초 / 1.5)', () => {
  const run = botRun()
  assert.equal(run.world.status, 'clear')
  assert.ok(run.boss >= BOSS[0] && run.boss <= BOSS[1], `보스전 ${sec(run.boss)}`)
})

/** 입력 없이 gameover 까지 돌린다. 돌려주는 time 은 여기서 흐른 시뮬레이션 초 */
function idleUntilGameover(world, limit) {
  const from = world.time
  const events = []
  while (world.status === 'playing' && world.time - from < limit) {
    world = stepGame(world, NONE, DT)
    events.push(...world.events)
    world.events.length = 0
  }
  return { world, events, time: world.time - from }
}

test('B4 무입력으로 적 옆에 서 있으면 90초 안에 gameover 다', (t) => {
  let world = newGame()
  world = stepGame(world, inp({ startPressed: true }), DT)
  world.player.x = 300 // 장면 설치: 첫 웨이브가 바로 나오는 자리
  const run = idleUntilGameover(world, 90)
  t.diagnostic(`gameover 까지 ${sec(run.time)}`)
  assert.equal(run.world.status, 'gameover', `${sec(run.time)} 뒤 ${run.world.status}`)
  assert.equal(run.world.lives, 0)
  assert.equal(run.world.score, 0)
})

test('B5 보스 앞에서 입력을 끊으면 남은 목숨 × 90초 안에 gameover 다', (t) => {
  const { world, events } = playBot({ until: (w) => w.bossSpawned || w.status === 'gameover' })
  assert.equal(count(events, 'bossSpawn'), 1, '보스에 닿아야 한다')
  const lives = world.lives
  const run = idleUntilGameover(world, lives * 90)
  t.diagnostic(`남은 목숨 ${lives}, 입력을 끊은 뒤 ${sec(run.time)}`)
  assert.equal(run.world.status, 'gameover', `${sec(run.time)} 뒤 ${run.world.status}`)
})

test('B6 같은 입력이면 결과가 같다', () => {
  const summary = ({ world, events, steps }) => ({
    steps, status: world.status, time: world.time, score: world.score, lives: world.lives,
    x: world.player.x, hp: world.player.hp,
    events: events.map((e) => `${e.type}@${e.at}`),
  })
  assert.deepEqual(summary(playBot()), summary(playBot()))
})

/** 그리기 함수가 쓰는 만큼만 흉내낸 ctx. 숫자 인자에 NaN 이 오면 던진다 */
function fakeCtx() {
  const props = {}
  return new Proxy({}, {
    get: (_, key) => (key in props ? props[key] : (...args) => {
      if (args.some((a) => typeof a === 'number' && !Number.isFinite(a))) throw new Error(`${String(key)} 인자가 유한하지 않다`)
    }),
    set: (_, key, value) => { props[key] = value; return true },
  })
}

test('B7 10분(36000갱신) 동안 이어서 돌려도 예외·누적이 없다', (t) => {
  const ctx = fakeCtx()
  let world = newGame()
  let bot = createBot()
  let games = 0
  let spent = 0
  let worst = 0
  const fail = []
  for (let step = 0; step < 36000; step++) {
    const over = world.status === 'clear' || world.status === 'gameover'
    if (over) { games++; bot = createBot() }
    const input = over ? inp({ startPressed: true }) : bot(world)
    const before = performance.now()
    world = stepGame(world, input, DT)
    drawWorld(ctx, world)
    playEvents(world.events)
    const took = performance.now() - before
    spent += took
    worst = Math.max(worst, took)
    world.events.length = 0
    if (world.enemies.length > 20) fail.push(`step ${step}: 적 ${world.enemies.length}`)
    if (world.projectiles.length > 40) fail.push(`step ${step}: 투사체 ${world.projectiles.length}`)
    for (const e of [world.player, ...world.enemies, ...world.projectiles]) {
      if (![e.x, e.y, e.vx, e.vy].every(Number.isFinite)) fail.push(`step ${step}: 좌표`)
    }
    if (fail.length) break
  }
  t.diagnostic(`끝낸 판 ${games}, 갱신당 평균 ${(spent / 36000).toFixed(3)}ms, 최대 ${worst.toFixed(2)}ms`)
  assert.deepEqual(fail, [])
  assert.ok(games >= 1, '판이 한 번은 끝난다')
})
