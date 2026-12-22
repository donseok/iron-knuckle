import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SPRITES, getSprite } from '../src/sprites.js'
import { KINDS, STATES, PLAYER } from '../src/config.js'

const ENEMY_KINDS = ['grunt', 'thrower', 'boss']
const SIZE = { player: PLAYER.h, grunt: 52, thrower: 52, boss: 80 }
const framesOf = (kind) => Object.values(SPRITES[kind].frames).flat()

/** windup 은 적만 쓰는 준비 동작이다(CONTRACT 「책임 보충」). 플레이어 state 는 나머지 9개다 */
const PLAYER_STATES = STATES.filter((s) => s !== 'windup')

test('S1 player 는 9개 state 전부 전용 프레임이 있다', () => {
  assert.equal(PLAYER_STATES.length, 9)
  for (const s of PLAYER_STATES) assert.ok(SPRITES.player.frames[s]?.length >= 1, s)
  const all = PLAYER_STATES.map((s) => SPRITES.player.frames[s][0].join('\n'))
  assert.equal(new Set(all).size, PLAYER_STATES.length)
})

test('S2 적 3종은 idle·walk·punch·hurt·down 전용 그림이 있다', () => {
  for (const k of ENEMY_KINDS) {
    const states = ['idle', 'walk', 'punch', 'hurt', 'down']
    for (const s of states) assert.ok(SPRITES[k].frames[s]?.length >= 1, `${k} ${s}`)
    assert.equal(new Set(states.map((s) => SPRITES[k].frames[s][0].join('\n'))).size, states.length, k)
  }
})

test('S3 walk 는 서로 다른 2장 이상이다', () => {
  for (const k of KINDS) {
    const walk = SPRITES[k].frames.walk
    assert.ok(walk.length >= 2, k)
    assert.ok(new Set(walk.map((f) => f.join('\n'))).size >= 2, k)
  }
})

test("S4 모든 프레임은 행 길이가 같고 문자는 팔레트 아니면 '.' 이다", () => {
  for (const k of KINDS) {
    const { palette, scale } = SPRITES[k]
    assert.ok(scale > 0)
    for (const color of Object.values(palette)) assert.match(color, /^#[0-9a-f]{6}$/i)
    for (const frame of framesOf(k)) {
      for (const row of frame) {
        assert.equal(row.length, frame[0].length, `${k}: "${row}"`)
        for (const ch of row) assert.ok(ch === '.' || palette[ch], `${k}: 문자 ${ch}`)
      }
    }
  }
})

test('S5 없는 state 는 idle, frameIndex 는 순환한다(음수 포함)', () => {
  for (const k of ENEMY_KINDS) {
    for (const s of ['jump', 'crouch', 'kick', 'jumpkick']) assert.equal(getSprite(k, s), SPRITES[k].frames.idle[0])
  }
  assert.equal(getSprite('player', 'nothing'), SPRITES.player.frames.idle[0])
  const walk = SPRITES.player.frames.walk
  const n = walk.length
  assert.equal(getSprite('player', 'walk'), walk[0])
  assert.equal(getSprite('player', 'walk', 1), walk[1])
  assert.equal(getSprite('player', 'walk', n + 1), walk[1])
  assert.equal(getSprite('player', 'walk', -1), walk[n - 1])
  assert.equal(getSprite('player', 'walk', -n - 1), walk[n - 1])
  // 2장이면 음수 순환과 절댓값이 구분되지 않아, 3번째 장을 잠깐 붙여 확인한다
  walk.push(['Y'])
  try {
    assert.equal(getSprite('player', 'walk', -1), walk[2])
  } finally {
    walk.pop()
  }
})

test('S6 네 kind 의 idle 윤곽과 색 구성이 서로 다르다', () => {
  const shape = (k) => getSprite(k, 'idle').map((r) => r.replace(/[^.]/g, '#')).join('\n')
  const colors = (k) => {
    const used = new Set(getSprite(k, 'idle').join('').replaceAll('.', ''))
    return [...used].map((c) => SPRITES[k].palette[c]).sort().join()
  }
  assert.equal(new Set(KINDS.map(shape)).size, KINDS.length)
  assert.equal(new Set(KINDS.map(colors)).size, KINDS.length)
})

test('S7 서 있는 프레임의 화면 크기가 몸 상자와 맞는다(높이 ±4px, 맨 아랫줄에 픽셀 있음)', () => {
  for (const k of KINDS) {
    for (const s of ['idle', 'walk']) {
      for (const frame of SPRITES[k].frames[s]) {
        const h = frame.length * SPRITES[k].scale
        assert.ok(Math.abs(h - SIZE[k]) <= 4, `${k} ${s}: ${h}`)
        assert.match(frame.at(-1), /[^.]/, `${k} ${s}`)
        assert.match(frame[0], /[^.]/, `${k} ${s}`)
      }
    }
  }
})

test('S8 grunt·boss 는 공격 예고(windup) 전용 그림이 있고 idle·punch 와 다르다. 밝은 주황을 쓴다', () => {
  const orange = { grunt: 'O', boss: 'C' }
  for (const [k, ch] of Object.entries(orange)) {
    const { windup, idle, punch } = SPRITES[k].frames
    assert.ok(windup?.length >= 1, k)
    const shape = windup[0].join('\n')
    assert.notEqual(shape, idle[0].join('\n'), `${k} idle`)
    assert.notEqual(shape, punch[0].join('\n'), `${k} punch`)
    const count = (frame) => frame.join('').split(ch).length - 1
    assert.ok(count(windup[0]) > count(idle[0]), `${k} 주황이 늘어야 한다`)
    assert.deepEqual([windup[0].length, windup[0][0].length], [idle[0].length, idle[0][0].length], `${k} 크기`)
  }
})
