// 게임 전체가 공유하는 상수. 값을 바꾸면 docs/CONTRACT.md 의 「기본 수치」 표도 같이 바꾼다(tests/contract.test.js 가 대조한다).
// 브라우저 전용 객체(window, document)를 쓰지 않는다 — Node 에서도 불러온다.

// ── 화면과 좌표 ──────────────────────────────────────────────
// x 는 오른쪽, y 는 아래쪽이 양수. 단위는 px, 속도는 px/초.
export const SCREEN_WIDTH = 640
export const SCREEN_HEIGHT = 360
/** 고정 시간 간격(초) */
export const DT = 1 / 60
/** 지면의 y. 엔티티의 (x, y)는 발 중앙이므로 서 있는 엔티티의 y 가 이 값이다 */
export const GROUND_Y = 300
export const WORLD_WIDTH = 3200
/** cameraX 의 최댓값(0~2560). 화면 x = 월드 x - cameraX */
export const CAMERA_MAX_X = WORLD_WIDTH - SCREEN_WIDTH

// ── 기본 수치 ────────────────────────────────────────────────
export const PLAYER = Object.freeze({
  hp: 100,
  lives: 3,
  w: 28,
  h: 56,
  /** 앉았을 때(state 가 crouch) 몸 상자의 높이. 판정(2.3)과 그리기(2.4)가 같이 쓴다 */
  crouchH: 36,
  /** 걷기 속도(px/초) */
  speed: 140,
  /** 점프 시작 vy(px/초). 위로 뛰므로 음수 */
  jumpSpeed: -420,
})

/** 중력 가속도(px/초²) */
export const GRAVITY = 1200

/** 맞은 뒤 멈춤. 플레이어(2.1)와 적(2.2)이 같은 값으로 복귀하고, 그리기(2.4)가 같은 길이로 그린다 */
export const HURT = Object.freeze({
  /** hurt 에서 돌아오기까지(초) */
  time: 0.3,
  /** hurt·down 동안 넉백 vx 를 줄이는 감속도(px/초²) */
  decel: 600,
})

export const DAMAGE = Object.freeze({
  punch: 10,
  kick: 15,
  jumpkick: 20,
})

export const ENEMIES = Object.freeze({
  grunt: Object.freeze({ hp: 100, speed: 70, damage: 8 }),
  thrower: Object.freeze({ hp: 20, projectileDamage: 6 }),
  boss: Object.freeze({ hp: 420, damage: 15 }),
})

/** 적을 처치했을 때 얻는 점수 */
export const SCORE = Object.freeze({
  grunt: 100,
  thrower: 150,
  boss: 2000,
})

// ── 열거 값 ──────────────────────────────────────────────────
export const KINDS = Object.freeze(['player', 'grunt', 'thrower', 'boss'])
export const FACINGS = Object.freeze([1, -1])
/** windup 은 적이 공격하기 전에 멈춰 서는 준비 동작이다(grunt 0.4초, boss 0.8초). 플레이어는 쓰지 않는다 */
export const STATES = Object.freeze(['idle', 'walk', 'jump', 'crouch', 'punch', 'kick', 'jumpkick', 'hurt', 'down', 'windup'])
export const STATUSES = Object.freeze(['title', 'playing', 'paused', 'clear', 'gameover'])
export const EVENT_TYPES = Object.freeze([
  'punch', 'kick', 'jump', 'throw', 'hit', 'playerHurt', 'enemyDown', 'bossSpawn', 'clear', 'gameover',
])
