// world·entity 생성. 데이터 구조와 모듈별 책임은 docs/CONTRACT.md 가 정본이다.
// 브라우저 전용 객체(window, document)를 쓰지 않는다 — Node 에서도 불러온다.
import { GROUND_Y, PLAYER, KINDS, STATES, FACINGS } from './config.js'

let lastId = 0

/** 겹치지 않는 양의 정수. entity·projectile·attack 의 id 에 쓴다 */
export function nextId() {
  return ++lastId
}

/** 새 게임의 world. player 는 null 이며 게임 루프(3.1)가 createPlayer()(2.1)로 채운다 */
export function createWorld() {
  return {
    time: 0,
    status: 'title',
    player: null,
    enemies: [],
    projectiles: [],
    events: [],
    score: 0,
    lives: PLAYER.lives,
    cameraX: 0,
    bossSpawned: false,
  }
}

const ENTITY_DEFAULTS = Object.freeze({
  x: 0, y: GROUND_Y, vx: 0, vy: 0, w: 0, h: 0,
  facing: 1, hp: 0,
  state: 'idle', stateTime: 0,
  attack: null, invuln: 0, dead: false,
})
const ENTITY_FIELDS = new Set(['id', 'kind', 'maxHp', ...Object.keys(ENTITY_DEFAULTS)])

/**
 * entity 를 만든다. kind 는 꼭 넘긴다. 넘기지 않은 필드는 기본값, maxHp 를 넘기지 않으면 hp 와 같다.
 * 규격 밖의 kind·state·facing 이나 규격에 없는 필드는 TypeError — 모듈 사이의 오타를 생성 시점에 잡는다.
 */
export function createEntity(props = {}) {
  for (const key of Object.keys(props)) {
    if (!ENTITY_FIELDS.has(key)) throw new TypeError('entity 에 없는 필드: ' + key)
  }
  const entity = { id: props.id ?? nextId(), kind: props.kind, ...ENTITY_DEFAULTS, ...props }
  entity.maxHp = props.maxHp ?? entity.hp
  if (!KINDS.includes(entity.kind)) throw new TypeError('kind 는 ' + KINDS.join(' | ') + ' 가운데 하나: ' + entity.kind)
  if (!STATES.includes(entity.state)) throw new TypeError('state 는 ' + STATES.join(' | ') + ' 가운데 하나: ' + entity.state)
  if (!FACINGS.includes(entity.facing)) throw new TypeError('facing 은 1 | -1: ' + entity.facing)
  return entity
}
