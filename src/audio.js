// 효과음과 배경음악(작업 2.4). 음원 파일 없이 WebAudio 로 합성한다. events 는 읽기만 한다.
// AudioContext 는 initAudio() 가 불릴 때만 만든다 — Node 에서도 불러올 수 있고, 없으면 조용히 아무것도 하지 않는다.

/** event type 별 합성법. from→to 는 주파수(Hz), notes 는 음열, noise 는 잡음의 음량. 길이는 초 */
export const SOUNDS = Object.freeze({
  punch: { wave: 'square', from: 220, to: 110, dur: 0.08, gain: 0.2 },
  kick: { wave: 'sawtooth', from: 160, to: 60, dur: 0.14, gain: 0.22 },
  jump: { wave: 'square', from: 260, to: 620, dur: 0.15, gain: 0.15 },
  throw: { wave: 'triangle', from: 700, to: 300, dur: 0.18, gain: 0.18 },
  hit: { wave: 'noise', dur: 0.08, gain: 0.35, noise: 0.35 },
  playerHurt: { wave: 'sawtooth', from: 330, to: 80, dur: 0.3, gain: 0.25 },
  enemyDown: { wave: 'square', from: 400, to: 50, dur: 0.4, gain: 0.2, noise: 0.2 },
  bossSpawn: { wave: 'sawtooth', from: 70, to: 140, dur: 0.9, gain: 0.3, repeat: 2 },
  clear: { wave: 'square', notes: [523, 659, 784, 1047], dur: 0.12, gain: 0.2 },
  gameover: { wave: 'triangle', notes: [392, 330, 262, 196], dur: 0.2, gain: 0.25 },
})

/** 새로 만든 8마디 반복곡(8분음표 64칸). 값은 MIDI 번호, 0 은 쉼 */
export const MUSIC = Object.freeze({
  bpm: 132,
  melody: Object.freeze([
    64, 0, 67, 69, 0, 67, 64, 0,
    64, 64, 0, 62, 64, 0, 59, 0,
    67, 0, 71, 72, 0, 71, 67, 0,
    69, 0, 69, 67, 64, 0, 62, 0,
    72, 0, 72, 71, 69, 0, 67, 0,
    71, 0, 66, 0, 71, 74, 0, 71,
    69, 72, 0, 76, 0, 72, 69, 0,
    71, 0, 69, 0, 66, 0, 63, 0,
  ]),
  // 마디마다 근음을 짝수 칸에 반복한다
  bass: Object.freeze([40, 40, 43, 45, 48, 47, 45, 47].flatMap((n) => [n, 0, n, 0, n, 0, n, 0])),
})

const STEP = 60 / MUSIC.bpm / 2
const TICK_MS = 100
const AHEAD = 0.3

let context = null
let master = null
let muted = false
let music = null // { bus, timer, step, time }

/** 자동재생 정책으로 멈춘 context 를 깨운다. 거절은 무시한다 */
function resume() {
  context.resume?.()?.catch?.(() => {})
}

/** 사용자 입력 뒤에 부른다. 소리를 낼 수 있으면 true */
export function initAudio() {
  if (context) {
    resume()
    return true
  }
  const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext
  if (!Context) return false
  try {
    const created = new Context()
    master = created.createGain()
    master.gain.value = muted ? 0 : 1
    master.connect(created.destination)
    context = created
    resume()
  } catch {
    master = null
    return false
  }
  startMusic()
  return true
}

export function setMuted(value) {
  muted = Boolean(value)
  if (master) master.gain.value = muted ? 0 : 1
}

/** 음 하나: from 에서 to 로 미끄러지며 음량이 잦아든다 */
function tone(out, wave, from, to, start, dur, gain) {
  const osc = context.createOscillator()
  const env = context.createGain()
  osc.type = wave
  osc.frequency.setValueAtTime(from, start)
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, start + dur)
  env.gain.setValueAtTime(gain, start)
  env.gain.exponentialRampToValueAtTime(0.001, start + dur)
  osc.connect(env)
  env.connect(out)
  osc.start(start)
  osc.stop(start + dur)
}

function noise(start, dur, gain) {
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * dur), context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const source = context.createBufferSource()
  source.buffer = buffer
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 1800
  const env = context.createGain()
  env.gain.setValueAtTime(gain, start)
  env.gain.exponentialRampToValueAtTime(0.001, start + dur)
  source.connect(filter)
  filter.connect(env)
  env.connect(master)
  source.start(start)
  source.stop(start + dur)
}

function play({ wave, from, to, notes, dur, gain, noise: noiseGain, repeat = 1 }) {
  const now = context.currentTime
  if (notes) notes.forEach((f, i) => tone(master, wave, f, f, now + i * dur, dur, gain))
  else if (wave !== 'noise') {
    const each = dur / repeat
    for (let i = 0; i < repeat; i++) tone(master, wave, from, to, now + i * each, each, gain)
  }
  if (noiseGain) noise(now, dur, noiseGain)
}

/** 이번 프레임의 event 를 소리 낸다. 같은 type 은 한 번만. 초기화 전·모르는 type 은 무시한다 */
export function playEvents(events) {
  if (!context || !Array.isArray(events)) return
  for (const type of new Set(events.map((e) => e?.type))) {
    if (Object.hasOwn(SOUNDS, type)) play(SOUNDS[type])
  }
}

const frequency = (midi) => 440 * 2 ** ((midi - 69) / 12)

/** 지금부터 AHEAD 초 안의 음표를 예약한다 */
function schedule() {
  // 타이머가 늦어졌으면 밀린 음표를 몰아 내지 않는다
  music.time = Math.max(music.time, context.currentTime)
  while (music.time < context.currentTime + AHEAD) {
    const i = music.step % MUSIC.melody.length
    const lead = MUSIC.melody[i]
    const low = MUSIC.bass[i]
    if (lead) tone(music.bus, 'square', frequency(lead), frequency(lead), music.time, STEP, 0.05)
    if (low) tone(music.bus, 'triangle', frequency(low), frequency(low), music.time, STEP, 0.1)
    music.step++
    music.time += STEP
  }
}

export function startMusic() {
  if (!context || music) return
  const bus = context.createGain()
  bus.connect(master)
  music = { bus, timer: null, step: 0, time: context.currentTime + 0.05 }
  schedule()
  music.timer = setInterval(schedule, TICK_MS)
  music.timer?.unref?.()
}

/** 타이머를 지우고 음악 gain 을 끊어 이미 예약한 음표도 멈춘다 */
export function stopMusic() {
  if (!music) return
  clearInterval(music.timer)
  music.bus.disconnect()
  music = null
}
