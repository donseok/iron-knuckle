import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { initAudio, playEvents, setMuted, startMusic, stopMusic, SOUNDS, MUSIC } from '../src/audio.js'
import { EVENT_TYPES } from '../src/config.js'

/** 노드 생성과 start 를 적는 가짜 AudioContext */
function fakeAudio() {
  const log = { contexts: [], nodes: [], resumed: 0 }
  const param = (value = 0) => ({
    value,
    setValueAtTime(v) { this.value = v },
    linearRampToValueAtTime() {},
    exponentialRampToValueAtTime() {},
  })
  const node = (type) => {
    const n = {
      type_: type, type: '', gain: param(1), frequency: param(), buffer: null, outs: [], starts: [], disconnected: false,
      connect(t) { this.outs.push(t); return t },
      disconnect() { this.disconnected = true },
      start(t) { this.starts.push(t) },
      stop() {},
    }
    log.nodes.push(n)
    return n
  }
  class Ctx {
    constructor() {
      this.currentTime = 0
      this.sampleRate = 8000
      this.destination = { type_: 'destination' }
      log.contexts.push(this)
    }
    createGain() { return node('gain') }
    createOscillator() { return node('osc') }
    createBufferSource() { return node('noise') }
    createBiquadFilter() { return node('filter') }
    createBuffer(_, length) { return { getChannelData: () => new Float32Array(length) } }
    resume() { log.resumed++; return Promise.resolve() }
  }
  return { Ctx, log }
}

let instance = 0
/** 가짜 AudioContext 를 심고 새 모듈 인스턴스로 시험한다 */
async function withFake(fn) {
  const { Ctx, log } = fakeAudio()
  const saved = globalThis.AudioContext
  globalThis.AudioContext = Ctx
  const audio = await import(`../src/audio.js?fake${++instance}`)
  try {
    await fn(audio, log)
  } finally {
    audio.stopMusic()
    globalThis.AudioContext = saved
  }
}
const sources = (log) => log.nodes.filter((n) => n.type_ === 'osc' || n.type_ === 'noise')
const started = (log) => sources(log).filter((n) => n.starts.length > 0)
const master = (log) => log.nodes.find((n) => n.type_ === 'gain' && n.outs.some((o) => o.type_ === 'destination'))
const ev = (type) => ({ type, x: 0, y: 0 })

test('A1 AudioContext 없이 import·initAudio·playEvents·setMuted·start/stopMusic 이 오류 없다', () => {
  assert.equal(globalThis.AudioContext, undefined)
  assert.equal(initAudio(), false)
  assert.doesNotThrow(() => playEvents(EVENT_TYPES.map(ev)))
  assert.doesNotThrow(() => { playEvents(); playEvents(null); playEvents([null, ev('nope')]) })
  assert.doesNotThrow(() => { setMuted(true); setMuted(false); startMusic(); stopMusic() })
})

test('A2 초기화 전 playEvents 는 아무것도 만들지 않는다', () => withFake((audio, log) => {
  audio.playEvents(EVENT_TYPES.map(ev))
  audio.startMusic()
  audio.setMuted(true)
  assert.equal(log.contexts.length, 0)
  assert.equal(log.nodes.length, 0)
}))

test('A3 SOUNDS 키는 EVENT_TYPES 와 정확히 같고 합성법이 서로 다르다', () => {
  assert.deepEqual(Object.keys(SOUNDS).sort(), [...EVENT_TYPES].sort())
  assert.equal(new Set(Object.values(SOUNDS).map((s) => JSON.stringify(s))).size, EVENT_TYPES.length)
})

test('A4 가짜 AudioContext: 각 type 이 음원 노드를 시작한다, 같은 type 중복은 한 번', () => withFake((audio, log) => {
  assert.equal(audio.initAudio(), true)
  audio.stopMusic()
  const count = (events) => {
    const before = started(log).length
    audio.playEvents(events)
    return started(log).length - before
  }
  for (const type of EVENT_TYPES) {
    const one = count([ev(type)])
    assert.ok(one > 0, type)
    assert.equal(count([ev(type), ev(type), ev(type)]), one, `중복 ${type}`)
  }
  assert.equal(count([ev('nope'), null]), 0)
  assert.equal(count(undefined), 0)
  assert.equal(count([ev('punch'), ev('kick')]), count([ev('punch')]) + count([ev('kick')]))
}))

test('A5 initAudio 를 두 번 불러도 context 1개, BGM 1개', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  return withFake((audio, log) => {
    audio.initAudio()
    const first = sources(log).length
    assert.ok(first > 0, 'BGM 이 시작한다')
    assert.equal(audio.initAudio(), true)
    audio.startMusic()
    assert.equal(log.contexts.length, 1)
    assert.equal(sources(log).length, first)
    assert.equal(log.resumed > 0, true)
    log.contexts[0].currentTime = 10
    t.mock.timers.tick(100)
    const grown = sources(log).length
    assert.ok(grown > first)
    audio.stopMusic()
    log.contexts[0].currentTime = 20
    t.mock.timers.tick(500)
    assert.equal(sources(log).length, grown, '멈추면 예약 없음')
    const bus = log.nodes.filter((n) => n.type_ === 'gain' && n.disconnected)
    assert.equal(bus.length, 1, '음악 gain 을 끊는다')
  })
})

test('A6 setMuted 는 초기화 전후 모두 master gain 0/1', async () => {
  await withFake((audio, log) => {
    audio.setMuted(true)
    audio.initAudio()
    assert.equal(master(log).gain.value, 0)
    audio.setMuted(false)
    assert.equal(master(log).gain.value, 1)
    audio.setMuted(true)
    assert.equal(master(log).gain.value, 0)
    // 모든 소리는 master 를 거친다
    audio.playEvents(EVENT_TYPES.map(ev))
    const reaches = (n) => n === master(log) || (n.outs ?? []).some(reaches)
    for (const s of sources(log)) assert.ok(reaches(s))
    assert.equal(log.nodes.filter((n) => n.outs.some((o) => o.type_ === 'destination')).length, 1)
  })
  await withFake((audio, log) => {
    audio.initAudio()
    assert.equal(master(log).gain.value, 1)
  })
})

test('A7 MUSIC 은 8마디(64칸)이고 끝까지 가면 처음으로 돈다', (t) => {
  assert.equal(MUSIC.bpm, 132)
  assert.equal(MUSIC.melody.length, 64)
  assert.equal(MUSIC.bass.length, 64)
  t.mock.timers.enable({ apis: ['setInterval'] })
  return withFake((audio, log) => {
    audio.initAudio()
    const step = 60 / 132 / 2
    for (let now = 0.1; now < step * 140; now += 0.1) {
      log.contexts[0].currentTime = now
      t.mock.timers.tick(100)
    }
    const at = (i) => started(log)
      .filter((n) => Math.abs(n.starts[0] - (started(log)[0].starts[0] + i * step)) < 1e-6)
      .map((n) => n.frequency.value).sort((a, b) => a - b)
    assert.ok(at(0).length === 2)
    assert.deepEqual(at(64), at(0))
    assert.deepEqual(at(67), at(3))
    assert.ok(Math.abs(at(0)[1] - 440 * 2 ** ((64 - 69) / 12)) < 1e-6)
  })
})

test('A8 playEvents 는 events 를 바꾸지 않는다', () => withFake((audio) => {
  audio.initAudio()
  const events = [...EVENT_TYPES, 'punch'].map(ev)
  const before = structuredClone(events)
  audio.playEvents(events)
  assert.deepEqual(events, before)
}))

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test("X1 src/*.js·tools/preview.html 에 http(s)://·'//' 시작 src/href·fetch(·XMLHttpRequest·WebSocket·@import·url( 이 없다", () => {
  const files = readdirSync(new URL('../src', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => 'src/' + f)
  for (const file of [...files, 'tools/preview.html']) {
    const text = read(file)
    for (const re of [/https?:\/\//i, /\b(src|href)\s*=\s*["']?\/\//i, /from\s+['"]\/\//, /fetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /@import/, /url\s*\(/i]) {
      assert.doesNotMatch(text, re, `${file} ${re}`)
    }
  }
})

test('X2 preview.html 은 KINDS·STATES·FACINGS·EVENT_TYPES 를 config 에서 import 해 반복하고, 상대 import 대상 파일이 존재한다', () => {
  const html = read('tools/preview.html')
  const config = html.match(/import\s*\{([^}]*)\}\s*from\s*'\.\.\/src\/config\.js'/)
  assert.ok(config)
  for (const name of ['KINDS', 'STATES', 'FACINGS', 'EVENT_TYPES']) {
    assert.ok(config[1].includes(name), name)
    assert.match(html, new RegExp(`(of ${name}\\b|${name}\\.(map|forEach))`), name)
  }
  const targets = [...html.matchAll(/from\s*'(\.[^']+)'/g)].map((m) => m[1])
  assert.ok(targets.length >= 4)
  for (const t of targets) assert.ok(existsSync(new URL(t, new URL('../tools/preview.html', import.meta.url))), t)
  for (const fn of ['drawSprite', 'drawWorld', 'initAudio', 'playEvents', 'setMuted', 'startMusic', 'stopMusic']) {
    assert.ok(html.includes(fn + '('), fn)
  }
})
