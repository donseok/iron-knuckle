// 모듈을 따로 만들면서 생긴 어긋남을 잡는 시험. 가짜 world 가 아니라 실제 모듈을 함께 돌린다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, createEntity } from '../src/world.js'
import { createPlayer, updatePlayer } from '../src/player.js'
import { updateEnemies } from '../src/enemies.js'
import { DT, GROUND_Y, PLAYER, ENEMIES } from '../src/config.js'

const INPUT = Object.freeze({
  left: false, right: false, down: false, jumpPressed: false, punchPressed: false, kickPressed: false,
})

/** 규격의 몸 상자. 앉은 플레이어만 높이가 PLAYER.crouchH 다 */
function bodyBox(e) {
  const h = e.kind === 'player' && e.state === 'crouch' ? PLAYER.crouchH : e.h
  return { x: e.x - e.w / 2, y: e.y - h, w: e.w, h }
}
const shotBox = (p) => ({ x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h })
/** 변이 맞닿기만 한 경우는 겹침이 아니다 */
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** thrower 한 마리와 마주 선 플레이어를 6초 돌려 투사체가 몸에 닿은 프레임 수를 센다 */
function framesHitByShots(input) {
  const world = createWorld()
  world.status = 'playing'
  world.player = createPlayer()
  world.player.x = 200 // 첫 등장 기준(300) 앞이라 다른 적은 나오지 않는다
  world.enemies.push(createEntity({ kind: 'thrower', x: 400, y: GROUND_Y, w: 28, h: 52, hp: ENEMIES.thrower.hp }))
  let hits = 0
  let shots = 0
  for (let i = 0; i < 360; i++) {
    updatePlayer(world, input, DT)
    updateEnemies(world, DT)
    shots += world.events.filter((e) => e.type === 'throw').length
    for (const p of world.projectiles) if (overlap(shotBox(p), bodyBox(world.player))) hits++
    world.events.length = 0
  }
  assert.ok(shots >= 2, '투사체가 날아오지 않았다')
  return hits
}

test('서 있으면 thrower 의 투사체에 맞는다', () => {
  assert.ok(framesHitByShots(INPUT) > 0)
})

test('앉으면 thrower 의 투사체가 머리 위로 지나간다', () => {
  assert.equal(framesHitByShots({ ...INPUT, down: true }), 0)
})
