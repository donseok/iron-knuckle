# 모듈 연결 규격 (CONTRACT)

> 작업 1.1 의 산출물. 네 모듈(2.1 플레이어 · 2.2 적 · 2.3 판정 · 2.4 그래픽·소리)과 게임 루프(3.1)가
> 서로 기다리지 않고 만들 수 있도록 화면·좌표·데이터 구조·함수 규격과 필드별 책임을 정한다.
> 상수의 정본은 `src/config.js`, 생성 함수의 정본은 `src/world.js` 다. 이 문서의 「기본 수치」 표는
> `tests/contract.test.js` 가 `config.js` 와 대조한다 — 한쪽만 바꾸면 `npm test` 가 실패한다.

## 기술 조건

- HTML5 Canvas + 순수 JavaScript(ES 모듈). 런타임 외부 라이브러리와 빌드 도구는 쓰지 않는다.
- Node.js 20 이상. 테스트는 `npm test`(`node --test`).
- `src/` 의 모든 모듈은 브라우저 전용 객체(`window`, `document`, `AudioContext` 등) 없이 Node 에서 **불러올 수** 있어야 한다.
  브라우저 객체는 함수 안에서, 그 함수가 불릴 때만 쓴다(예: `initAudio()` 안에서 `AudioContext` 생성).
- 캐릭터, 배경, 음악, 이름은 모두 새로 만든다. 기존 게임을 모사하지 않는다.

## 화면과 좌표

- 논리 해상도 640x360. 고정 시간 간격 `dt` = 1/60초. 모든 갱신 함수는 `dt` 를 **초** 단위로 받는다.
- x 는 오른쪽, y 는 아래쪽이 양수. 길이 단위는 px, 속도는 px/초, 가속도는 px/초².
- 지면 y = 300, 월드 폭 = 3200 (x 범위 0~3200).
- `cameraX` 범위는 0~2560 (`WORLD_WIDTH - SCREEN_WIDTH`). 화면 x = 월드 x - `cameraX`. 화면 y = 월드 y.
- 상자 `{ x, y, w, h }` 는 월드 좌표이고 (x, y)는 **왼쪽 위**다.
- 엔티티의 (x, y)는 **발 중앙**이다. 서 있는 엔티티의 y 는 지면 y(300)다.
  - 엔티티의 몸 상자: `{ x: e.x - e.w / 2, y: e.y - e.h, w: e.w, h: e.h }`
  - 앉은(`state` 가 `crouch`) 플레이어의 몸 상자는 높이만 `PLAYER.crouchH`(36)다. `h` 필드는 바꾸지 않는다.
- 투사체의 (x, y)는 **중심**이다.
  - 투사체의 상자: `{ x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h }`
- `facing` 1 은 오른쪽, -1 은 왼쪽을 본다.

## 데이터 구조

### entity

`{ id, kind, x, y, vx, vy, w, h, facing, hp, maxHp, state, stateTime, attack, invuln, dead }`

| 필드 | 뜻 | `createEntity` 기본값 |
|---|---|---|
| `id` | 엔티티마다 고유한 값 | `nextId()` |
| `kind` | `player` \| `grunt` \| `thrower` \| `boss` | (꼭 넘긴다) |
| `x`, `y` | 발 중앙의 월드 좌표 | 0, 300 |
| `vx`, `vy` | 속도(px/초) | 0, 0 |
| `w`, `h` | 몸 상자 크기 | 0, 0 |
| `facing` | `1` \| `-1` | 1 |
| `hp`, `maxHp` | 체력, 최대 체력 | 0, (넘긴 `hp`) |
| `state` | `idle` \| `walk` \| `jump` \| `crouch` \| `punch` \| `kick` \| `jumpkick` \| `hurt` \| `down` \| `windup` | `idle` |
| `stateTime` | 지금 state 에 들어온 뒤 지난 시간(초) | 0 |
| `attack` | 진행 중인 공격. 없으면 `null` | `null` |
| `invuln` | 남은 무적 시간(초). 0 이면 맞는다 | 0 |
| `dead` | 처치되었는지 | `false` |

### attack

`{ id, box, damage, knockback, active, hitIds }`

- `id`: 공격마다 고유한 값(`nextId()`). 같은 공격으로 같은 대상을 두 번 때리지 않게 하는 기준이다.
- `box`: 공격 판정 상자(월드 좌표, 왼쪽 위 기준). 공격하는 쪽이 매 프레임 자기 위치에 맞게 갱신한다.
- `damage`: 맞힌 대상의 hp 에서 뺄 값.
- `knockback`: 맞은 대상에게 줄 수평 속도의 크기(px/초). 방향은 공격자의 `facing` 이다.
  공격 상자는 공격자의 몸 앞에 붙으므로, 맞은 대상은 공격자 반대쪽으로 밀린다.
- `active`: 이번 프레임에 판정이 살아 있는지. 휘두르는 앞뒤 동작 동안은 `false` 다.
- `hitIds`: 이 공격에 이미 맞은 엔티티의 `id` 배열.

### projectile

`{ id, x, y, vx, vy, w, h, damage, dead }` — (x, y)는 중심. 적(thrower)이 던지고 플레이어만 맞는다.

### world

`{ time, status, player, enemies, projectiles, events, score, lives, cameraX, bossSpawned }`

| 필드 | 뜻 | `createWorld` 기본값 |
|---|---|---|
| `time` | 게임 시작 뒤 지난 시간(초) | 0 |
| `status` | `title` \| `playing` \| `paused` \| `clear` \| `gameover` | `title` |
| `player` | 플레이어 entity | `null` (3.1 이 `createPlayer()` 로 채운다) |
| `enemies` | 적 entity 배열 | `[]` |
| `projectiles` | projectile 배열 | `[]` |
| `events` | 이번 프레임에 생긴 event 배열 | `[]` |
| `score` | 점수 | 0 |
| `lives` | 남은 목숨 | 3 |
| `cameraX` | 카메라 왼쪽 끝의 월드 x | 0 |
| `bossSpawned` | 보스가 나왔는지 | `false` |

### input

`{ left, right, down, jumpPressed, punchPressed, kickPressed }` — 모두 boolean.
`left`·`right`·`down` 은 누르고 있는 동안 true, `…Pressed` 는 **누른 첫 프레임에만** true 다. 3.1 이 키 입력으로 만든다.

### event

`{ type, x, y }` — (x, y)는 일이 생긴 월드 좌표. 소리(2.4)와 효과 표시가 쓴다.

| type | 넣는 모듈 | 때 |
|---|---|---|
| `punch` | 2.1 | 플레이어가 펀치를 시작할 때 |
| `kick` | 2.1 | 플레이어가 킥·점프킥을 시작할 때 |
| `jump` | 2.1 | 플레이어가 점프할 때 |
| `throw` | 2.2 | thrower 가 투사체를 던질 때 |
| `bossSpawn` | 2.2 | 보스가 나올 때 |
| `hit` | 2.3 | 플레이어의 공격이 적을 맞힐 때 |
| `playerHurt` | 2.3 | 플레이어가 맞을 때 |
| `enemyDown` | 2.3 | 적이 처치될 때 |
| `clear` | 2.3 | `status` 가 `clear` 가 될 때 |
| `gameover` | 2.3 | `status` 가 `gameover` 가 될 때 |

## 모듈 함수

| 모듈 | 파일 | 함수 |
|---|---|---|
| 1.1 규격 | `src/world.js` | `createWorld()`, `createEntity(props)`, `nextId()` |
| 2.1 플레이어 | `src/player.js` | `createPlayer()`, `updatePlayer(world, input, dt)` |
| 2.2 적 | `src/enemies.js` | `updateEnemies(world, dt)` |
| 2.3 판정 | `src/combat.js` | `resolveCombat(world, dt)` |
| 2.4 그래픽 | `src/render.js` | `drawWorld(ctx, world)` |
| 2.4 소리 | `src/audio.js` | `initAudio()`, `playEvents(events)` |

- `createWorld()` → world. 부를 때마다 새 배열을 만든다.
- `createEntity(props)` → entity. `props.kind` 는 꼭 넘긴다. 넘기지 않은 필드는 위 기본값이다.
  규격 밖의 `kind`·`state`·`facing` 이나 entity 에 없는 필드를 넘기면 `TypeError` 를 던진다.
- `nextId()` → 겹치지 않는 양의 정수. entity·projectile·attack 의 `id` 에 쓴다.
- `createPlayer()` → `kind: 'player'` entity. hp·크기는 `PLAYER` 값을 쓴다.
- 갱신 함수(`updatePlayer`, `updateEnemies`, `resolveCombat`)는 world 를 **제자리에서** 바꾸고 아무것도 돌려주지 않는다.
- `drawWorld(ctx, world)` 는 Canvas 2D 컨텍스트에 그리기만 하고 world 를 바꾸지 않는다.
- `initAudio()` 는 사용자 입력 뒤에 한 번 부른다(브라우저 자동 재생 제한). `playEvents(events)` 는 events 를 읽기만 한다.

## 프레임 순서와 책임

### 프레임 순서

3.1(게임 루프)이 `status === 'playing'` 인 프레임마다 다음 순서로 부른다.

1. `updatePlayer(world, input, dt)`
2. `updateEnemies(world, dt)`
3. `resolveCombat(world, dt)`
4. 카메라 갱신(3.1)
5. `drawWorld(ctx, world)`
6. `playEvents(world.events)`
7. `world.events` 비우기(3.1)

`playing` 이 아닌 상태(`title`·`paused`·`clear`·`gameover`)에서는 1~4 를 건너뛰고 그리기만 한다.

### 필드별로 바꿀 수 있는 모듈

여기 적히지 않은 필드는 바꾸지 않는다. 다른 모듈의 필드는 읽기만 한다.

| 모듈 | 바꿀 수 있는 필드 |
|---|---|
| 2.1 `updatePlayer` | `player` 의 `x`, `y`, `vx`, `vy`, `facing`, `state`(`hurt`·`down` 으로 바꾸는 일 제외), `stateTime`, `attack`(만들기·`box`·`active` 갱신·지우기). events 에 `punch`·`kick`·`jump` 추가 |
| 2.2 `updateEnemies` | 적의 `x`, `y`, `vx`, `vy`, `facing`, `state`(`hurt`·`down` 으로 바꾸는 일 제외), `stateTime`, `attack`. `enemies` 에 추가·제거, `projectiles` 에 추가·이동·제거, `bossSpawned`. events 에 `throw`·`bossSpawn` 추가 |
| 2.3 `resolveCombat` | 모든 entity 의 `hp`, `invuln`, `dead`. 맞은 entity 의 `state`(`hurt`·`down`), `stateTime = 0`, 넉백 `vx`, `attack = null`(진행 중이던 공격 취소). `attack.hitIds`, `projectile.dead`. world 의 `score`, `lives`, `status`(`clear`·`gameover` 로). events 에 `hit`·`playerHurt`·`enemyDown`·`clear`·`gameover` 추가 |
| 2.4 `drawWorld`·`playEvents` | 없음(읽기만) |
| 3.1 게임 루프 | `world.player`(`createPlayer()` 로), `status`(`title`·`playing`·`paused` 사이), `cameraX`, `time`, events 비우기 |

### 책임 보충

- 피격 시 `state`(`hurt`, `down`), `stateTime = 0`, 넉백 `vx`, `attack.hitIds`, `projectile.dead` 는 2.3 이 바꾼다.
  맞은 entity 가 하던 공격도 2.3 이 지운다(`attack = null`). boss 는 `hp` 만 줄고 넉백·`hurt`·공격 취소가 없다.
- boss 의 공격 상자만은 몸 앞이 아니라 몸 중심에서 앞쪽으로 뻗는다(너비 = 몸 너비의 절반 + 행동의 너비). 몸에 겹쳐 선 플레이어도 맞아야 한다.
- `hurt` 에서 복귀하는 일은 플레이어는 2.1, 적은 2.2 가 맡는다.
- `windup` 은 적이 공격하기 전에 멈춰 서는 준비 동작이다(grunt 0.4초, boss 0.8초). 2.2 가 넣고, 2.4 가 예고 동작을 그릴 때 읽는다. 플레이어는 쓰지 않는다.
- `stateTime` 은 플레이어는 2.1, 적은 2.2 가 늘린다. `world.time` 은 3.1 이 늘린다.
- 적과 투사체의 생성, 이동, 제거와 `bossSpawned` 는 2.2 가 맡는다. 처치된(`dead`) 적과 `dead` 인 투사체를 배열에서 빼는 일도 2.2 다.
- `hp`, `score`, `lives`, `invuln`, `dead` 와 `clear`/`gameover` 전환은 2.3 만 바꾼다. `invuln` 을 `dt` 만큼 줄이는 일도 2.3 이다.
- 공격은 `active` 이고, 대상의 `id` 가 `hitIds` 에 없고, 대상의 `invuln` 이 0 이고 `dead` 가 아닐 때만 맞는다. 맞히면 2.3 이 대상 `id` 를 `hitIds` 에 넣는다.
- 플레이어의 공격은 적만, 적의 공격과 투사체는 플레이어만 맞는다.
- 카메라는 3.1 이 플레이어 x 를 따라 움직이고 0~2560 으로 자른다.

## 기본 수치

`src/config.js` 의 내보낸 숫자 상수 전부다. 이름은 `config.js` 의 이름 그대로다.

| 이름 | 값 | 뜻 |
|---|---|---|
| `SCREEN_WIDTH` | 640 | 논리 해상도 너비(px) |
| `SCREEN_HEIGHT` | 360 | 논리 해상도 높이(px) |
| `DT` | 1/60 | 고정 시간 간격(초) |
| `GROUND_Y` | 300 | 지면 y |
| `WORLD_WIDTH` | 3200 | 월드 폭(px) |
| `CAMERA_MAX_X` | 2560 | `cameraX` 최댓값 |
| `PLAYER.hp` | 100 | 플레이어 체력 |
| `PLAYER.lives` | 3 | 목숨 |
| `PLAYER.w` | 28 | 플레이어 너비 |
| `PLAYER.h` | 56 | 플레이어 높이 |
| `PLAYER.crouchH` | 36 | 앉은 플레이어의 몸 상자 높이 |
| `PLAYER.speed` | 140 | 이동 속도(px/초) |
| `PLAYER.jumpSpeed` | -420 | 점프 시작 vy(px/초) |
| `GRAVITY` | 1200 | 중력(px/초²) |
| `HURT.time` | 0.3 | hurt 에서 돌아오기까지(초). 플레이어와 적이 같이 쓴다 |
| `HURT.decel` | 600 | hurt·down 동안 넉백 vx 를 줄이는 감속도(px/초²) |
| `DAMAGE.punch` | 10 | 펀치 공격력 |
| `DAMAGE.kick` | 15 | 킥 공격력 |
| `DAMAGE.jumpkick` | 20 | 점프킥 공격력 |
| `ENEMIES.grunt.hp` | 100 | grunt 체력 |
| `ENEMIES.grunt.speed` | 70 | grunt 이동 속도(px/초) |
| `ENEMIES.grunt.damage` | 8 | grunt 공격력 |
| `ENEMIES.thrower.hp` | 20 | thrower 체력 |
| `ENEMIES.thrower.projectileDamage` | 6 | thrower 투사체 공격력 |
| `ENEMIES.boss.hp` | 420 | boss 체력 |
| `ENEMIES.boss.damage` | 15 | boss 공격력 |
| `SCORE.grunt` | 100 | grunt 처치 점수 |
| `SCORE.thrower` | 150 | thrower 처치 점수 |
| `SCORE.boss` | 2000 | boss 처치 점수 |

열거 값도 `config.js` 에 있다: `KINDS`, `FACINGS`, `STATES`, `STATUSES`, `EVENT_TYPES`.
이 문서에 없는 수치(적 크기, 공격 시간, 넉백 크기, 무적 시간 등)는 각 모듈이 정하되, 여러 모듈이 함께 쓰게 되면
`config.js` 와 이 표에 같이 올린다.
