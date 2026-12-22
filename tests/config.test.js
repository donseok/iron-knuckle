import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as config from '../src/config.js'

test('화면·좌표 상수가 규격 값과 같다', () => {
  assert.equal(config.SCREEN_WIDTH, 640)
  assert.equal(config.SCREEN_HEIGHT, 360)
  assert.equal(config.DT, 1 / 60)
  assert.equal(config.GROUND_Y, 300)
  assert.equal(config.WORLD_WIDTH, 3200)
  assert.equal(config.CAMERA_MAX_X, 2560)
  assert.equal(config.CAMERA_MAX_X, config.WORLD_WIDTH - config.SCREEN_WIDTH)
})

test('플레이어 기본 수치가 규격 값과 같다', () => {
  assert.deepEqual(config.PLAYER, {
    hp: 100, lives: 3, w: 28, h: 56, crouchH: 36, speed: 140, jumpSpeed: -420,
  })
  assert.equal(config.GRAVITY, 1200)
})

test('피격 뒤 멈춤 수치가 플레이어와 적이 같이 쓰는 한 값이다', () => {
  assert.deepEqual(config.HURT, { time: 0.3, decel: 600 })
  assert.ok(Object.isFrozen(config.HURT))
})

test('공격력이 규격 값과 같다', () => {
  assert.deepEqual(config.DAMAGE, { punch: 10, kick: 15, jumpkick: 20 })
})

test('적 기본 수치가 규격 값과 같다', () => {
  assert.deepEqual(config.ENEMIES, {
    grunt: { hp: 100, speed: 70, damage: 8 },
    thrower: { hp: 20, projectileDamage: 6 },
    boss: { hp: 420, damage: 15 },
  })
})

test('점수가 규격 값과 같다', () => {
  assert.deepEqual(config.SCORE, { grunt: 100, thrower: 150, boss: 2000 })
})

test('열거 값이 규격과 같다', () => {
  assert.deepEqual(config.KINDS, ['player', 'grunt', 'thrower', 'boss'])
  assert.deepEqual(config.FACINGS, [1, -1])
  assert.deepEqual(config.STATES,
    ['idle', 'walk', 'jump', 'crouch', 'punch', 'kick', 'jumpkick', 'hurt', 'down', 'windup'])
  assert.deepEqual(config.STATUSES, ['title', 'playing', 'paused', 'clear', 'gameover'])
  assert.deepEqual(config.EVENT_TYPES,
    ['punch', 'kick', 'jump', 'throw', 'hit', 'playerHurt', 'enemyDown', 'bossSpawn', 'clear', 'gameover'])
})

test('상수 객체는 실행 중에 바꿀 수 없다', () => {
  for (const name of ['PLAYER', 'HURT', 'DAMAGE', 'ENEMIES', 'SCORE', 'KINDS', 'FACINGS', 'STATES', 'STATUSES', 'EVENT_TYPES']) {
    assert.ok(Object.isFrozen(config[name]), name + ' 가 얼어 있지 않다')
  }
  for (const kind of Object.keys(config.ENEMIES)) {
    assert.ok(Object.isFrozen(config.ENEMIES[kind]), 'ENEMIES.' + kind + ' 가 얼어 있지 않다')
  }
})
