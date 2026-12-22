// 브라우저 접착(작업 3.1): canvas, 키보드·창 이벤트, requestAnimationFrame 루프. DOM 을 쓰는 유일한 파일이라 Node 에서는 불러오지 않는다.
// 판단은 모두 game.js·input.js 가 한다. 여기서는 연결만 한다.
import { SCREEN_WIDTH, SCREEN_HEIGHT } from './config.js'
import { newGame, runFrame, presentFrame, pauseIfPlaying } from './game.js'
import { createInput, handleKeyEvent } from './input.js'
import { drawWorld } from './render.js'
import { initAudio, playEvents, setMuted } from './audio.js'

const canvas = document.getElementById('game')
// 논리 해상도 그대로 둔다. 화면에 맞춰 키우는 일은 CSS 가 한다
canvas.width = SCREEN_WIDTH
canvas.height = SCREEN_HEIGHT
const ctx = canvas.getContext('2d')
ctx.imageSmoothingEnabled = false

const state = { world: newGame(), acc: 0 }
const keys = createInput()
let muted = false
let audioStarted = false
/** 직전 프레임의 시각(ms). null 이면 이번 프레임은 경과 시간 0 으로 친다 */
let lastTs = null
/** 시험용 계수: 지금까지의 stepGame 호출 수, requestAnimationFrame 횟수, 실제로 그린 횟수(매 프레임 그리면 둘이 같다) */
let stepCount = 0
let frameCount = 0
let drawCount = 0

// 소리는 첫 키 입력 뒤에 시작한다(브라우저 자동재생 정책). 수정키만 눌렀을 때는 소리가 못 켜질 수 있어 이후 keydown 에서도 다시 부른다(여러 번 불러도 안전하다)
window.addEventListener('keydown', (event) => {
  if (!event.repeat) {
    initAudio()
    audioStarted = true
  }
  handleKeyEvent(keys, event)
})
window.addEventListener('keyup', (event) => {
  handleKeyEvent(keys, event)
})
// 창이 포커스를 잃으면 눌린 키를 비운다(떼는 이벤트를 못 받는다). 일시정지는 하지 않는다
window.addEventListener('blur', () => {
  keys.reset()
})
// 탭을 벗어나면 일시정지한다. 돌아와도 자동으로 재개하지 않는다(P 로 재개). 시계를 비워 복귀 때 큰 경과 시간이 들어오지 않게 한다
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pauseIfPlaying(state.world)
    keys.reset()
  }
  lastTs = null
})

function frame(timestamp) {
  frameCount++
  const elapsed = lastTs === null ? 0 : (timestamp - lastTs) / 1000
  lastTs = timestamp
  runFrame(state, elapsed, () => keys.sample(), (input) => {
    stepCount++
    if (input.mutePressed) {
      muted = !muted
      setMuted(muted)
    }
  })
  // 갱신이 0회인 프레임에도 그린다
  presentFrame(state.world, (world) => {
    drawCount++
    drawWorld(ctx, world)
  }, playEvents)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

/** 읽기 전용 시험 훅: 복제본만 내주고 게임 상태를 바꾸는 입구는 없다. 항상 설치한다 */
function snapshot() {
  return {
    world: structuredClone(state.world),
    audio: { started: audioStarted, muted },
    steps: stepCount,
    frames: frameCount,
    draws: drawCount,
  }
}
window.__game = Object.freeze({ snapshot })
