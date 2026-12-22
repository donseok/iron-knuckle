// 그리기(작업 2.4): 열연공장 배경, 도트 캐릭터, 투사체, HUD, status 안내.
// world 를 읽기만 한다. 난수·벽시계·모듈 상태 없이 world 만으로 화면이 정해진다.
// 브라우저 전용 객체(window, document)를 쓰지 않는다 — Node 에서도 불러온다.
import { SCREEN_WIDTH, SCREEN_HEIGHT, GROUND_Y } from './config.js'
import { SPRITES, getSprite } from './sprites.js'

/** 배경 층이 카메라를 따라가는 비율 */
export const PARALLAX = Object.freeze({ far: 0.4, near: 1 })
/** 조작 안내(한 줄씩) */
export const CONTROLS = Object.freeze([
  '방향키 이동·앉기', 'Z 펀치', 'X 킥', 'Space 점프', 'P 일시정지', 'Enter 시작·재시작', 'M 음소거',
])

const FAR_PERIOD = 480
const NEAR_PERIOD = 320
const WALK_FPS = 8
/** 무적 중 보였다/숨었다를 바꾸는 횟수(초당) — 깜빡임은 3Hz */
const BLINK_RATE = 6
/** thrower 가 던진 직후로 보는 거리(px) */
const THROW_NEAR = 45
const THROW_HEIGHT = 30

function box(ctx, color, x, y, w, h) {
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, h)
}

function disc(ctx, color, x, y, r) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}

/** 화면에 걸치는 타일마다 draw(타일의 화면 x)를 부른다 */
function tiles(offset, period, draw) {
  const first = Math.floor(offset / period) - 1
  for (let i = first; i * period - offset < SCREEN_WIDTH + period; i++) draw(i * period - offset)
}

/** 원경: 공장 벽, 큰 가열로, 배관 */
export function drawFarLayer(ctx, cameraX, time) {
  box(ctx, '#1c1a24', 0, 0, SCREEN_WIDTH, GROUND_Y)
  tiles(cameraX * PARALLAX.far, FAR_PERIOD, (x) => {
    // 벽 골조
    box(ctx, '#27242f', x + 20, 0, 12, GROUND_Y)
    box(ctx, '#27242f', x + 260, 0, 12, GROUND_Y)
    // 배관
    box(ctx, '#4a5560', x, 40, FAR_PERIOD, 12)
    box(ctx, '#6b7884', x, 42, FAR_PERIOD, 3)
    box(ctx, '#3b444d', x, 68, FAR_PERIOD, 8)
    box(ctx, '#77848f', x + 100, 36, 10, 20)
    box(ctx, '#77848f', x + 380, 36, 10, 20)
    box(ctx, '#4a5560', x + 420, 52, 12, 248)
    // 가열로
    box(ctx, '#3a2c2c', x + 70, 110, 170, 190)
    box(ctx, '#52393a', x + 62, 100, 186, 14)
    box(ctx, '#3a2c2c', x + 180, 76, 30, 24)
    for (let row = 0; row < 3; row++) box(ctx, '#2a1f20', x + 70, 132 + row * 22, 170, 2)
    box(ctx, '#140c0c', x + 110, 200, 90, 70)
    box(ctx, '#a82a18', x + 116, 208, 78, 62)
    box(ctx, '#e0561c', x + 128, 232, 54, 38)
    box(ctx, '#f59a2e', x + 140, 252, 30, 18)
    // 뒤쪽 탱크
    box(ctx, '#2f3540', x + 300, 170, 80, 130)
    box(ctx, '#3b4250', x + 310, 158, 60, 12)
  })
}

/** 근경: 바닥, 압연 롤, 붉게 달은 강판, 기둥, 경고등(1Hz 로 작은 원만 바뀐다) */
export function drawNearLayer(ctx, cameraX, time) {
  const lit = time % 1 < 0.5
  box(ctx, '#2c2a2e', 0, GROUND_Y, SCREEN_WIDTH, SCREEN_HEIGHT - GROUND_Y)
  tiles(cameraX * PARALLAX.near, NEAR_PERIOD, (x) => {
    // 바닥 경계
    box(ctx, '#55525a', x, GROUND_Y, NEAR_PERIOD, 4)
    box(ctx, '#e0b020', x + 40, GROUND_Y + 1, 24, 2)
    // 압연 롤과 강판
    for (let i = 0; i < 4; i++) {
      const cx = x + 100 + i * 48
      box(ctx, '#3f444c', cx - 4, 330, 8, 30)
      disc(ctx, '#7d8590', cx, 330, 14)
      disc(ctx, '#3f444c', cx, 330, 5)
    }
    box(ctx, '#c2341a', x + 84, 308, 176, 10)
    box(ctx, '#ff6a1a', x + 90, 310, 164, 5)
    box(ctx, '#ffb13b', x + 120, 311, 90, 2)
    // 기둥
    box(ctx, '#34313c', x + 16, 90, 18, GROUND_Y - 90)
    box(ctx, '#46424f', x + 18, 90, 4, GROUND_Y - 90)
    box(ctx, '#e0b020', x + 16, 270, 18, 6)
    // 경고등
    box(ctx, '#1d1b20', x + 17, 82, 16, 8)
    disc(ctx, lit ? '#ffb000' : '#6a4a10', x + 25, 80, 6)
  })
}

/** (x, y)는 화면 좌표의 발 중앙. facing -1 이면 좌우를 뒤집는다 */
export function drawSprite(ctx, kind, state, frameIndex, x, y, facing) {
  const { scale, palette } = SPRITES[kind]
  const frame = getSprite(kind, state, frameIndex)
  const left = -(frame[0].length * scale) / 2
  const top = -frame.length * scale
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(facing, 1)
  frame.forEach((row, r) => {
    for (let c = 0; c < row.length;) {
      let end = c + 1
      while (row[end] === row[c]) end++
      if (row[c] !== '.') box(ctx, palette[row[c]], left + c * scale, top + r * scale, (end - c) * scale, scale)
      c = end
    }
  })
  ctx.restore()
}

/** thrower 는 punch state 가 없다: 방금 던진 투사체가 손앞에 있으면 punch 그림을 쓴다 */
function justThrew(world, e) {
  if (e.kind !== 'thrower' || (e.state !== 'idle' && e.state !== 'walk')) return false
  return world.projectiles.some((p) => {
    const ahead = (p.x - (e.x + (e.facing * e.w) / 2)) * e.facing
    return p.vy === 0 && p.y === e.y - THROW_HEIGHT && Math.sign(p.vx) === e.facing && ahead >= 0 && ahead <= THROW_NEAR
  })
}

function drawEntity(ctx, world, e) {
  const hidden = world.status === 'playing' && e.invuln > 0 && Math.floor(world.time * BLINK_RATE) % 2 === 1
  if (hidden) return
  const state = justThrew(world, e) ? 'punch' : e.state
  const frameIndex = state === 'walk' ? Math.floor(e.stateTime * WALK_FPS) : 0
  drawSprite(ctx, e.kind, state, frameIndex, e.x - world.cameraX, e.y, e.facing)
}

function drawProjectile(ctx, world, p) {
  const x = p.x - world.cameraX
  box(ctx, '#ff2bd6', x - 5, p.y - 5, 10, 10)
  box(ctx, '#ffffff', x - 2, p.y - 2, 4, 4)
}

function label(ctx, text, x, y, size, color = '#ffffff', align = 'center') {
  ctx.fillStyle = color
  ctx.font = `bold ${size}px sans-serif`
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x, y)
}

function hpBar(ctx, entity, x, y, w, h, color) {
  box(ctx, '#3a1418', x, y, w, h)
  const ratio = entity.maxHp > 0 ? Math.min(1, Math.max(0, entity.hp / entity.maxHp)) : 0
  if (ratio > 0) box(ctx, color, x, y, w * ratio, h)
}

function drawHud(ctx, world) {
  if (world.player) hpBar(ctx, world.player, 16, 16, 160, 12, '#4ade5a')
  label(ctx, `목숨 ${world.lives}`, 16, 42, 14, '#ffffff', 'left')
  label(ctx, `점수 ${world.score}`, SCREEN_WIDTH - 16, 22, 16, '#ffffff', 'right')
  const boss = world.bossSpawned && world.enemies.find((e) => e.kind === 'boss')
  if (boss) {
    label(ctx, '보스', SCREEN_WIDTH / 2, 324, 14)
    hpBar(ctx, boss, 160, 336, 320, 10, '#ff7a18')
  }
}

/** status 별 안내. playing 에는 없다 */
function drawNotice(ctx, world) {
  const { status } = world
  if (status === 'playing') return
  const mid = SCREEN_WIDTH / 2
  ctx.save()
  ctx.globalAlpha = 0.65
  box(ctx, '#000000', 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)
  ctx.globalAlpha = 1
  const controls = (top) => CONTROLS.forEach((line, i) => label(ctx, line, mid, top + i * 22, 14, '#c8d0da'))
  if (status === 'title') {
    label(ctx, '아이언 너클', mid, 68, 44, '#ffb13b')
    label(ctx, '열연공장 대소동', mid, 112, 22)
    label(ctx, 'Enter 를 눌러 시작', mid, 152, 18, '#ffd21f')
    controls(192)
  } else if (status === 'paused') {
    label(ctx, '일시정지', mid, 80, 36)
    label(ctx, 'P 를 눌러 계속', mid, 124, 18, '#ffd21f')
    controls(176)
  } else {
    const clear = status === 'clear'
    label(ctx, clear ? '클리어!' : '게임 오버', mid, 130, 44, clear ? '#ffd21f' : '#ff6a5a')
    label(ctx, `점수 ${world.score}`, mid, 184, 22)
    label(ctx, 'Enter 를 눌러 재시작', mid, 230, 18, '#c8d0da')
  }
  ctx.restore()
}

/** world 전체를 그린다. world 는 바꾸지 않는다 */
export function drawWorld(ctx, world) {
  drawFarLayer(ctx, world.cameraX, world.time)
  drawNearLayer(ctx, world.cameraX, world.time)
  if (world.status !== 'title') {
    for (const e of world.enemies) drawEntity(ctx, world, e)
    if (world.player) drawEntity(ctx, world, world.player)
    for (const p of world.projectiles) if (!p.dead) drawProjectile(ctx, world, p)
    drawHud(ctx, world)
  }
  drawNotice(ctx, world)
}
