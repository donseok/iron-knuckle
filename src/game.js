// 게임 통합(작업 3.1): 새 게임, 한 번의 갱신(stepGame), 카메라, 고정 간격 시계, 프레임 마무리.
// 규격은 docs/CONTRACT.md 가 정본이다. 2.1~2.3 의 갱신 함수를 규격의 프레임 순서(1~4)대로 부르고,
// 규격이 3.1 에 맡긴 일(world.player 채우기, status 전환, cameraX, time, events 비우기)을 한다.
// 그리기·소리는 함수로 받아서 쓴다(render.js·audio.js 를 가져오지 않는다). DOM·난수·시계를 쓰지 않는다 — Node 에서도 불러온다.
import { DT, SCREEN_WIDTH, CAMERA_MAX_X } from './config.js'
import { createWorld } from './world.js'
import { createPlayer, updatePlayer } from './player.js'
import { updateEnemies } from './enemies.js'
import { resolveCombat } from './combat.js'

/** 한 화면 프레임에 따라잡는 최대 갱신 수 */
export const MAX_CATCHUP_STEPS = 5
/** 부동소수 오차를 흡수하는 여유. 1/60 의 정수배가 한 칸 모자라게 나오지 않게 한다 */
const EPS = 1e-9
/** input 이 빠진 필드는 false 로 본다 */
const NO_INPUT = Object.freeze({})

/** 새 게임의 title world. player 가 채워져 있다. 부를 때마다 새 world·새 player·새 배열이다 */
export function newGame() {
  const world = createWorld()
  world.player = createPlayer()
  return world
}

/** 플레이어를 화면 가운데에 두는 cameraX. 0~2560 으로 자르고 반올림하지 않는다 */
export function centerCamera(playerX) {
  return Math.min(CAMERA_MAX_X, Math.max(0, playerX - SCREEN_WIDTH / 2))
}

/** 탭을 벗어날 때: playing 이면 paused 로. 그 밖의 status 는 건드리지 않는다 */
export function pauseIfPlaying(world) {
  if (world.status === 'playing') world.status = 'paused'
}

/**
 * 한 번의 갱신(규격 프레임 순서 1~4). 돌려준 world 를 다음 갱신에 쓴다 — 대개 같은 객체이고, 새 게임일 때만 새 객체다.
 * 새 게임이 새 world 인 까닭: 2.2 의 웨이브 등장 기록이 world 객체에 묶여 있어 같은 world 를 되돌리면 웨이브가 다시 나오지 않는다.
 * 전환이 일어난 갱신은 1~4 를 건너뛴다. playing 이 아니면 아무것도 바꾸지 않는다. events 는 비우지 않는다(presentFrame 이 비운다).
 */
export function stepGame(world, input, dt) {
  const keys = input ?? NO_INPUT
  const { status } = world

  if (status === 'title' && keys.startPressed) {
    world.status = 'playing'
    return world
  }
  if ((status === 'playing' || status === 'paused') && keys.pausePressed) {
    world.status = status === 'playing' ? 'paused' : 'playing'
    return world
  }
  if ((status === 'clear' || status === 'gameover') && keys.startPressed) {
    const fresh = newGame()
    fresh.status = 'playing'
    return fresh
  }
  if (status !== 'playing') return world

  updatePlayer(world, keys, dt)
  updateEnemies(world, dt)
  resolveCombat(world, dt)
  if (world.player) world.cameraX = centerCamera(world.player.x)
  world.time += dt
  return world
}

/**
 * 고정 간격 시계(순수 함수). acc 는 아직 갱신하지 못한 시간(초), elapsed 는 이번 화면 프레임에 지난 시간(초).
 * 갱신 횟수 steps 는 최대 MAX_CATCHUP_STEPS 이고, 그보다 밀린 시간은 버려서 다음 프레임에 몰려오지 않게 한다.
 * 돌려주는 acc 는 항상 [0, DT) 다.
 */
export function advanceClock(acc, elapsed) {
  const passed = Number.isFinite(elapsed) && elapsed > 0 ? elapsed : 0
  const total = acc + passed
  const owed = Math.floor(total / DT + EPS)
  return { steps: Math.min(owed, MAX_CATCHUP_STEPS), acc: Math.max(0, total - owed * DT) }
}

/**
 * 화면 프레임 하나 분의 갱신. state = { world, acc } 를 제자리에서 바꾼다. 갱신 횟수를 돌려준다.
 * 갱신마다 sample() 을 정확히 한 번 부른다 — Pressed 는 첫 갱신에서만 true 가 된다. 갱신이 0회면 sample() 을 부르지 않는다.
 */
export function runFrame(state, elapsed, sample, onInput) {
  const { steps, acc } = advanceClock(state.acc, elapsed)
  state.acc = acc
  for (let i = 0; i < steps; i++) {
    const input = sample()
    onInput?.(input)
    state.world = stepGame(state.world, input, DT)
  }
  return steps
}

/** 화면 프레임의 마무리(규격 5~7): 그리기 → 소리 → events 비우기. 비우기는 배열을 바꾸지 않고 length 만 0 으로 한다 */
export function presentFrame(world, draw, play) {
  draw(world)
  play(world.events)
  world.events.length = 0
}
