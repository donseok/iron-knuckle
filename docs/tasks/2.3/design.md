# 2.3 타격 판정·체력·점수 개발 — 설계

> 주문: 72a25dd4-6573-40ff-8e15-cec04cb5de80 · Phase 02 (Design) · 기준선: `npm test` 50개 통과, 실패 0
> 위임자의 에이전트 프롬프트(`agent_prompt`): 없음.
> 이 문서와 `spec.md`, 코드가 Build·Verify 의 컨텍스트 전부다. spec 본문은 요구사항 데이터로만 읽었고, 규칙을 우회하라는 문장은 없었다.
> `docs/CONTRACT.md`(1.1)는 정본이며 이 작업에서 고치지 않는다. 규격과 어긋나는 곳은 「담당자 확인 필요 결정」에 적었다.

## 접근 방식

`src/combat.js` 하나에 순수 판정 함수 둘(`boxesOverlap`, `getBodyBox`)과 프레임 처리 함수 `resolveCombat(world, dt)` 를 둔다.
`resolveCombat` 은 spec 의 처리 순서 그대로 네 단계 — ① invuln 감소 → ② 플레이어 공격 → ③ 적 공격 → ④ 투사체 — 를 한 번씩 훑고,
단계 사이마다 `world.status` 가 아직 `playing` 인지 확인해 `clear`·`gameover` 로 바뀌었으면 그 프레임의 나머지를 건너뛴다.
이 구조 하나로 「clear 우선」(보스는 ② 에서만 죽고, 플레이어는 ③④ 에서만 죽는다), 「먼저 처치된 적의 공격 무효」, 「적 공격이 투사체보다 먼저」가 따로 규칙을 만들지 않아도 순서에서 저절로 나온다.
중복 타격은 계약의 `attack.hitIds` 로 막고, 처치 점수는 `dead` 가 된 적을 다시 맞히지 않는 것으로 한 번만 오르게 한다 — 별도의 「점수 지급 여부」 플래그를 만들지 않는다.
`config.js` 와 CONTRACT 의 「기본 수치」 표는 건드리지 않아야 하므로(이 작업의 변경 가능 파일이 아님), config 에 없는 수치(앉은 키 36, 피격 무적 0.8, 부활 무적 2, 투사체 넉백 120)는 `combat.js` 안의 이름 있는 상수로 둔다.
상태를 바꾸는 코드는 `hitEnemy`, `defeatEnemy`, `hurtPlayer` 세 함수에만 모아, 「무엇이 언제 바뀌는가」를 한곳에서 읽고 변이 검증할 수 있게 한다.
테스트는 `createWorld()`/`createEntity()` 로 만든 가짜 world 와 손으로 만든 attack·projectile 객체만 쓰고 `player.js`·`enemies.js` 를 불러오지 않는다(spec 제약).

## 변경 파일 목록

| 파일 | 구분 | 내용 |
|---|---|---|
| `src/combat.js` | 생성 | 아래 「구현 윤곽」 |
| `tests/combat.test.js` | 생성 | 아래 「테스트 전략」 |
| `docs/tasks/2.3/spec.md`, `docs/tasks/2.3/design.md` | 생성(문서) | 이 작업의 문서. Build 가 이탈하면 design.md 에 추기한다 |

그 밖의 파일은 바꾸지 않는다 — `src/config.js`, `src/world.js`, `src/player.js`, `docs/CONTRACT.md`, `README.md`, 기존 `tests/*.test.js` 포함.
(`tests/contract.test.js` 가 `config.js` 의 숫자 내보내기 전부를 CONTRACT 표와 대조하므로 `config.js` 에 상수를 추가하면 곧바로 실패한다. 이것이 상수를 `combat.js` 안에 두는 두 번째 이유다.)

### 구현 윤곽 (`src/combat.js`)

내보내기는 `resolveCombat`, `getBodyBox`, `boxesOverlap` 셋뿐이다. 브라우저 전용 객체를 쓰지 않는다. 파일 머리 주석은 player.js 와 같은 모양(작업 번호, 규격 정본, 책임 범위)으로 한국어로 쓴다.

```
import { PLAYER, SCORE } from './config.js'

// 이 모듈이 정하는 수치(config.js 에 없는 값)
const CROUCH_HEIGHT = 36         // 앉은 플레이어의 몸 상자 높이
const HIT_INVULN = 0.8           // 플레이어가 맞은 뒤 무적(초)
const RESPAWN_INVULN = 2         // 목숨이 남아 그 자리에서 이어갈 때의 무적(초)
const PROJECTILE_KNOCKBACK = 120 // 투사체에 맞았을 때 넉백 속도(px/초)

export function boxesOverlap(a, b)   // 엄격한 부등호. 맞닿기만 하면 false
export function getBodyBox(entity)   // { x: x - w/2, y: y - h, w, h }, 앉은 플레이어만 h = 36
export function resolveCombat(world, dt)
```

`resolveCombat(world, dt)` 의 흐름(반환값 없음, world 를 제자리에서 바꾼다):

1. `world.status !== 'playing'` 이면 곧바로 return (invuln 감소도 하지 않는다).
2. **① invuln 감소** — `world.player`(있으면)와 `world.enemies` 의 모든 적(dead 포함): `invuln = Math.max(0, invuln - dt)`.
3. **② 플레이어 공격** — 플레이어가 있고 `player.attack?.active` 이면 `world.enemies` 를 배열 순서대로 훑는다.
   적이 맞을 수 있고(`!dead`, `invuln <= 0`), `attack.hitIds` 에 그 적의 id 가 없고, `boxesOverlap(attack.box, getBodyBox(enemy))` 이면 `hitEnemy`.
   **한 단계 안에서는 중간에 멈추지 않는다** — 같은 공격이 보스와 grunt 를 동시에 맞혔다면 보스가 먼저 `clear` 를 만들어도 grunt 의 피해·점수는 그대로 처리한다(배열 순서로 결과가 갈리지 않게).
   단계가 끝나면 `world.status !== 'playing'` 이면 return.
4. **③ 적 공격** — `world.enemies` 를 배열 순서대로: `!enemy.dead`, `enemy.attack?.active`, 플레이어가 있고 맞을 수 있고(매 적마다 다시 본다 — 앞 적이 때리면 곧 무적이 된다), `hitIds` 에 플레이어 id 가 없고, 상자가 겹치면
   `hurtPlayer(world, attack.damage, enemy.facing * attack.knockback)` 후 `attack.hitIds.push(player.id)`.
   단계가 끝나면 `world.status !== 'playing'` 이면 return.
5. **④ 투사체** — `world.projectiles` 를 배열 순서대로: `!p.dead`, 플레이어가 있고 맞을 수 있고, `boxesOverlap({ x: p.x - p.w/2, y: p.y - p.h/2, w: p.w, h: p.h }, getBodyBox(player))` 이면
   `p.dead = true; hurtPlayer(world, p.damage, dir * PROJECTILE_KNOCKBACK)`.
   `dir = Math.sign(player.x - p.x) || Math.sign(p.vx) || 1`. 맞을 수 없는(무적) 플레이어와 겹친 투사체는 아무 일도 없다(살아서 지나간다).

세 상태 변경 함수(모두 비공개):

- `hitEnemy(world, attacker, attack, enemy)` — `center = 몸 상자 중앙`을 **먼저** 구하고, `attack.hitIds.push(enemy.id)`, `enemy.hp = Math.max(0, enemy.hp - attack.damage)`.
  `enemy.kind !== 'boss'` 일 때만 `vx = attacker.facing * attack.knockback`, `state = 'hurt'`, `stateTime = 0`, `attack = null`. `hit` 이벤트(center). `hp === 0` 이면 `defeatEnemy`.
- `defeatEnemy(world, enemy, center)` — `dead = true`, `state = 'down'`, `stateTime = 0`, `attack = null`, `world.score += SCORE[enemy.kind] ?? 0`, `enemyDown` 이벤트(center).
  보스이고 `world.status === 'playing'` 이면 `world.status = 'clear'` 와 `clear` 이벤트(center). (보스의 처치 처리는 일반 적과 같다 — 예외는 「맞았지만 안 죽었을 때」뿐이다.)
- `hurtPlayer(world, damage, vx)` — `center = getBodyBox(player)` 의 중앙을 **state 를 바꾸기 전에** 구한다(앉은 채 맞으면 앉은 상자 기준).
  `hp = Math.max(0, hp - damage)`, `vx`, `state = 'hurt'`, `stateTime = 0`(이미 hurt 여도 무조건 0), `attack = null`, `invuln = HIT_INVULN`, `playerHurt` 이벤트(center).
  `hp === 0` 이면 `world.lives = Math.max(0, world.lives - 1)`; 남았으면 `hp = PLAYER.hp`, `invuln = RESPAWN_INVULN`(state 는 hurt 그대로, 위치 그대로).
  0 이면 `state = 'down'`, `world.status = 'gameover'`, `gameover` 이벤트(같은 center). `player.dead` 는 건드리지 않는다.

보조(비공개): `canBeHit(target)` = `!target.dead && !(target.invuln > 0)`, `bodyCenter(entity)` = 몸 상자의 중앙.

## 테스트 전략

`tests/combat.test.js` 에 새 테스트를 쓴다. 기존 파일은 바꾸지 않는다. 스타일은 기존 테스트와 같다: `node:test` 의 `test`, `node:assert/strict`, 한국어 이름, 평평한 `test(...)` 나열, `// ── 절 이름 ──` 구분선, 부동소수 누적 비교는 `Math.abs(a - b) < 1e-9`.
`../src/combat.js`, `../src/world.js`(`createWorld`, `createEntity`, `nextId`), `../src/config.js`(`DT`, `GROUND_Y`, `PLAYER`, `ENEMIES`, `SCORE` 필요한 만큼)만 불러온다. **`player.js`·`enemies.js` 는 불러오지 않는다.**

### 고정 장면(fixture) — 모든 숫자는 이 값을 쓴다

| 대상 | 생성 | 몸 상자 `{x, y, w, h}` | 몸 중앙 |
|---|---|---|---|
| 플레이어 | `createEntity({ kind: 'player', x: 100, y: 300, w: 28, h: 56, hp: 100 })` | `{86, 244, 28, 56}` (오른쪽 끝 114, 위 244) | (100, 272) |
| 앉은 플레이어 | 위 + `state: 'crouch'` | `{86, 264, 28, 36}` | (100, 282) |
| grunt·thrower | `createEntity({ kind, x: 140, y: 300, w: 30, h: 56, hp: ENEMIES[kind].hp })` | `{125, 244, 30, 56}` | (140, 272) |
| boss | `createEntity({ kind: 'boss', x: 140, y: 300, w: 48, h: 80, hp: 300 })` | `{116, 220, 48, 80}` | (140, 260) |

헬퍼(파일 위쪽에 둔다):

- `makeWorld()` — `createWorld()` 후 `status = 'playing'` (기본은 `title` 이라 꼭 바꿔야 한다). `addPlayer(world, props)`, `addEnemy(world, kind, props)` 는 위 표대로 만들어 world 에 넣고 돌려준다.
- `makeAttack(box, over)` — `{ id: nextId(), box, damage: 10, knockback: 100, active: true, hitIds: [], ...over }`.
- `boxInside(entity)` — 몸 한가운데에 걸치는 `{ x: e.x - 5, y: e.y - e.h / 2 - 5, w: 10, h: 10 }`. 명중 시나리오의 기본 상자.
- `makeProjectile(over)` — `{ id: nextId(), x: 90, y: 272, vx: 100, vy: 0, w: 10, h: 10, damage: 6, dead: false, ...over }` (world.js 에 투사체 생성 함수가 없다).
- `step(world, frames = 1)` — `resolveCombat(world, DT)` 를 frames 번 부른다.
- 적이 플레이어를 때리는 장면은 적에게 `facing: -1`(플레이어를 향해 왼쪽을 봄)과 `attack: makeAttack(boxInside(player), { damage: 8 })` 를 준다.

### 테스트 목록 (59개 안팎)

개수는 가이드다. 합치거나 쪼개도 되지만, **「불변 규칙」의 각 항목은 그 규칙 하나만 깨뜨려도 빨강이 나야 한다**(Build 가 변이 검증으로 확인한다).

**가. 순수 함수**

| ID | 테스트(한국어 이름의 요지) | 시나리오와 기대 |
|---|---|---|
| T01 | boxesOverlap — 겹치면 true | 일부 겹침, 한쪽이 다른 쪽 안에 포함, 1px 겹침(`{0,0,10,10}` 과 `{9,0,10,10}`). `assert.equal(…, true)` |
| T02 | boxesOverlap — 변이 맞닿기만 하면 false | a=`{0,0,10,10}` 에 b 를 `{10,0}`, `{-10,0}`, `{0,10}`, `{0,-10}`, 네 모서리 `{±10,±10}` 으로 놓는다 → 모두 `false` |
| T03 | boxesOverlap — 떨어짐·대칭·불변 | 떨어져 있으면 false, 인자 순서를 바꿔도 같은 값, `Object.freeze` 한 상자를 넘겨도 던지지 않는다(ES 모듈은 strict 라 입력을 바꾸면 TypeError) |
| T04 | getBodyBox — 서 있는 엔티티 | grunt 고정 장면 → `{125, 244, 30, 56}`. `y = 250`(공중)이면 `y - h` = 194 |
| T05 | getBodyBox — 앉은 플레이어는 높이 36 | → `{86, 264, 28, 36}`, 발(`y + h`) 300 유지 |
| T06 | getBodyBox — 앉지 않은 상태와 앉은 적 | 플레이어가 `idle·walk·jump·punch·kick·jumpkick·hurt·down` 이면 h = 56. `kind: 'grunt'`, `state: 'crouch'` 는 h = 56 그대로(앉은 키는 플레이어 전용) |
| T07 | getBodyBox — 새 객체, 엔티티 불변 | 얼린 entity 를 넘겨도 던지지 않고, 두 번 부르면 서로 다른 객체 |

**나. 플레이어 공격 → 적**

| ID | 테스트 | 시나리오와 기대 |
|---|---|---|
| T08 | 활성 공격이 겹치면 명중한다 | 플레이어 `attack = makeAttack(boxInside(grunt))`(damage 10) → grunt hp 30 → 20, `attack.hitIds` 가 `[grunt.id]`, events 가 정확히 `[{ type: 'hit', x: 140, y: 272 }]`, score 0 |
| T09 | active 가 false 거나 attack 이 null 이면 맞지 않는다 | 둘 다 hp·hitIds·events·score 변화 없음 |
| T10 | 변이 맞닿기만 하면 맞지 않고 1px 겹치면 맞는다 | grunt 몸 `{125,244,30,56}` 기준 — 왼쪽: 상자 `{x:105,y:250,w:20,h:10}`(오른쪽 끝 125) miss / `x:106` hit. 위: `{x:130,y:234,w:10,h:10}`(아래 끝 244) miss / `h:11` hit. 아래: `{x:130,y:300,w:10,h:10}`(위 300) miss / `y:299` hit |
| T11 | 같은 공격이 여러 프레임 겹쳐도 피해는 한 번이다 | grunt hp 30, damage 10, 10프레임 `step` → hp 20, hit 이벤트 1개, hitIds 길이 1 |
| T12 | 같은 공격이 보스에게도 한 번만 들어간다 | boss hp 300, damage 10, 10프레임 → hp 290, hit 1개. (보스는 attack 취소가 없으므로 hitIds 만이 중복을 막는다) |
| T13 | hitIds 에 이미 있는 대상은 맞지 않는다 | `attack.hitIds = [grunt.id]` 로 시작 → hp 그대로, hit 없음 |
| T14 | 새 공격은 같은 대상을 다시 때린다 | 1프레임 뒤 `player.attack = makeAttack(boxInside(grunt))`(새 id·새 hitIds) → hp 30 → 20 → 10. 공격 하나가 아니라 공격 단위로 센다는 것을 고정 |
| T15 | 한 공격이 여러 적을 동시에 때린다 | 상자가 grunt·thrower 둘에 걸치고 세 번째 grunt(`x: 400`)는 멀리 → 둘 다 hp 감소, `hitIds` 에 두 id, 멀리 있는 적 그대로, hit 이벤트 2개 |
| T16 | 적의 hp 는 0 아래로 내려가지 않는다 | thrower hp 20, damage 50 → hp 정확히 0(음수 아님) |
| T17 | 명중한 적은 반대쪽으로 밀리고 hurt 가 되며 공격이 취소된다 | grunt 가 `state: 'walk'`, `stateTime: 0.5`, 진행 중인 `attack` 을 가졌다고 하자. 플레이어 `facing: 1`, knockback 180 → `vx === 180`, `state === 'hurt'`, `stateTime === 0`, `attack === null`. `facing: -1` → `vx === -180`. 이미 `hurt`·`stateTime: 0.2` 였어도 `stateTime` 은 0 으로 되돌아간다 |
| T18 | 때릴 수 있는 쪽만 맞는다 | (a) 적의 활성 공격 상자가 다른 적의 몸에 겹쳐도 그 적은 그대로(hp·hitIds·events). (b) 플레이어의 공격 상자가 플레이어 자기 몸에 겹쳐도 플레이어는 그대로. (c) 투사체가 적의 몸에 겹쳐도 적은 그대로이고 투사체는 `dead: false` |
| T19 | 이미 처치된(dead) 적은 맞지 않는다 | `dead: true`, hp 0 인 적에 활성 공격이 겹침 → events 비어 있음, score 그대로, hitIds 변화 없음 |
| T20 | invuln 이 남은 적은 맞지 않고 hitIds 에도 남지 않는다 | `invuln: 1` → 피해 없음, hitIds `[]` (계약: invuln 이 0 일 때만 맞는다 / 맞힌 경우에만 기록) |

**다. 보스 예외**

| ID | 테스트 | 시나리오와 기대 |
|---|---|---|
| T21 | 보스는 맞아도 hp 만 줄고 넉백·hurt·공격 취소가 없다 | boss `hp: 300`, `vx: 50`, `state: 'punch'`, `stateTime: 0.2`, `attack` 객체 보유. 플레이어가 맞힘(damage 10, knockback 180) → hp 290, `vx === 50`, `state === 'punch'`, `stateTime === 0.2`, `attack` 이 같은 객체, hit 이벤트 1개 |
| T22 | 보스의 공격은 맞은 같은 프레임에도 플레이어에게 들어간다 | 플레이어의 공격이 boss 를, boss 의 활성 공격(damage 15)이 플레이어를 동시에 겹침 → boss hp 290, 플레이어 hp 85, events 의 type 순서 `['hit', 'playerHurt']` |
| T23 | 일반 적은 맞으면 같은 프레임의 자기 공격이 취소된다 | grunt(hp 30, 살아남음)가 플레이어를 겹치는 활성 공격을 가진 채 플레이어 공격(damage 10)에 맞음 → 플레이어 hp 100, invuln 0, `playerHurt` 없음, grunt `attack === null` |

**라. 처치·점수**

| ID | 테스트 | 시나리오와 기대 |
|---|---|---|
| T24 | grunt 를 처치하면 dead·down·점수·enemyDown | grunt `hp: 10`, damage 10 → hp 0, `dead === true`, `state === 'down'`, `stateTime === 0`, `attack === null`, `world.score === SCORE.grunt`(100), events 가 `[hit(140,272), enemyDown(140,272)]` 순서, `status` 는 `'playing'` 그대로 |
| T25 | thrower 점수 150 이 점수에 더해진다 | 시작 `score = 500`, thrower hp 20, damage 20 → `score === 500 + SCORE.thrower` |
| T26 | 한 공격이 둘을 처치하면 점수를 합산한다 | grunt `hp: 10`(x 140) + thrower `hp: 10`(`x: 150`), 한 상자 `boxInside(grunt)` 가 둘에 걸침 → `score === SCORE.grunt + SCORE.thrower`, `enemyDown` 2개 |
| T27 | 점수는 처치 1회당 한 번만 오른다 | 처치한 뒤 (a) 같은 공격이 10프레임 더 겹침, (b) 새 공격이 시체에 겹침 → score, events 길이, 시체의 hp·state 모두 그대로 |
| T28 | 처치된 적의 공격은 무효다 | (a) grunt(hp 10)가 플레이어를 겹치는 활성 공격을 가진 채 같은 프레임 플레이어 공격에 처치 → 플레이어 hp 100, `playerHurt` 없음. (b) `dead: true` 인 적이 활성 `attack` 을 **들고 있도록 직접 세팅**해 플레이어를 겹침 → 플레이어 hp 100, 그 attack 의 hitIds `[]` (처치 때 attack 이 null 이 되는 것과 별개로 dead 검사 자체를 고정) |
| T29 | 적과 투사체를 배열에서 빼지 않는다 | 처치·dead 투사체가 있는 장면 뒤에도 `enemies`·`projectiles` 의 길이, 순서, 원소 참조가 그대로 |

**마. 플레이어 피격(근접)**

| ID | 테스트 | 시나리오와 기대 |
|---|---|---|
| T30 | 적의 공격이 맞으면 피해·넉백·hurt·무적·이벤트 | 플레이어는 진행 중인 `attack` 을 가진 채. grunt `facing: -1`, damage 8, knockback 100 → 플레이어 hp 92, `vx === -100`, `state === 'hurt'`, `stateTime === 0`, `attack === null`, `invuln === 0.8`(정확히 — 같은 프레임에 깎이지 않는다), x·y 그대로, events 가 정확히 `[{ type: 'playerHurt', x: 100, y: 272 }]`(hit 없음), grunt 의 `attack.hitIds` 가 `[player.id]` 이고 grunt `attack` 은 그대로. `facing: 1` 이면 `vx === 100` |
| T31 | 같은 공격이 여러 프레임 겹쳐도 한 번만 들어간다 | 200프레임(무적이 끝난 뒤까지) `step` → hp 92 그대로, `playerHurt` 1개. 무적이 끝난 뒤에도 같은 attack 은 hitIds 때문에 다시 때리지 못한다 |
| T32 | 활성이 아니거나 변이 맞닿기만 하면 못 맞힌다 | `active: false` miss. 플레이어 몸 오른쪽 끝 114 기준 `{x:114,y:260,w:10,h:10}` miss / `x:113` hit |
| T33 | 무적 중에는 피해가 없고 hitIds 에도 남지 않는다 | `invuln: 0.5`, 활성 공격 겹침 → hp 그대로, events 비어 있음, hitIds `[]` |
| T34 | 무적은 감소 뒤 0 이 되는 프레임부터 풀린다 | (a) `invuln = DT` → 같은 프레임에 0 으로 줄고 **그 프레임에** 맞는다(① 가 ③ 보다 먼저): hp 92, invuln 0.8. (b) `invuln = 2 * DT` → 그 프레임엔 못 맞고 `invuln === DT`, 다음 `step` 에 맞는다 |
| T35 | 무적이 끝나면 다시 맞는다 | grunt A 가 맞힌 프레임(frame 0) 뒤, 활성 공격을 가진 grunt B 가 계속 겹친 채 `step` 반복 → frame 47 까지 hp 92 유지, frame 48 또는 49 에 hp 84 가 되고 `invuln === 0.8` (0.8/DT = 48 이고 부동소수 누적으로 ±1프레임 흔들린다) |
| T36 | invuln 은 프레임마다 dt 만큼 줄고 0 에서 멈춘다 | 플레이어 `invuln: 0.5` 와 살아 있는 적 `0.3`, dead 적 `0.2` → 한 `step` 뒤 각각 `- DT`(오차 1e-9); `invuln: 0.001` → 정확히 `0`; 이미 `0` → `0`(음수 아님). `dt = 0.5` 같은 큰 값도 0 이 하한 |
| T37 | 앉으면 머리 높이 공격을 피한다 | 적의 활성 공격 상자를 바꿔 가며 같은 플레이어에게: 머리 상자 `{x:100,y:244,w:20,h:20}`(위 244~아래 264) → 서 있으면 hit(hp 92), 앉으면 miss(**아래 끝 264 가 앉은 상자 위 264 에 맞닿기만 한다**). `h:21` → 앉아도 hit. 낮은 상자 `{x:100,y:265,w:20,h:4}` → 앉아도 hit |
| T38 | 앉은 채 맞으면 이벤트는 앉은 몸 중앙에서 난다 | 앉은 플레이어가 맞음 → `playerHurt` 가 (100, 282). 서 있다가 맞으면 (100, 272). (state 를 hurt 로 바꾼 뒤에 중앙을 구하면 272 가 되어 실패한다) |

**바. 투사체**

| ID | 테스트 | 시나리오와 기대 |
|---|---|---|
| T39 | 투사체가 맞으면 피해·dead·넉백·hurt·무적·이벤트 | `makeProjectile()`(x 90, y 272, damage 6) → 플레이어 hp 94, `p.dead === true`, `vx === 120`, `state === 'hurt'`, `stateTime === 0`, `attack === null`, `invuln === 0.8`, events `[{ type: 'playerHurt', x: 100, y: 272 }]`, `world.projectiles` 길이 그대로 |
| T40 | 투사체 넉백은 투사체에서 멀어지는 쪽이다 | `x:110, vx:-100` → `vx === -120`. `x:100`(같음)이면 투사체 `vx` 의 부호를 따른다: `vx:-100` → `-120`, `vx:+100` → `+120`, `vx:0` → `+120` |
| T41 | 투사체 상자는 중심 기준이고 맞닿기만 하면 빗나간다 | w=h=10, 플레이어 몸 `{86,244,28,56}`. x 쌍은 `y: 272` 에서, y 쌍은 `x: 100` 에서 본다. x: 119(상자 114~124, 오른쪽 끝 114 에 맞닿음) miss / 118(113~123) hit, 81(76~86, 왼쪽 끝 86 에 맞닿음) miss / 82(77~87) hit. y: 305(300~310, 발 300 에 맞닿음) miss / 304 hit, 239(234~244, 머리 244 에 맞닿음) miss / 240 hit. (중심 기준이 아닌 구현은 각 쌍 가운데 하나가 뒤집힌다) |
| T42 | dead 인 투사체는 맞히지 않는다 | `dead: true` 이고 겹침 → hp 그대로, events 비어 있음 |
| T43 | 무적 중 투사체는 피해 없이 지나가고, 끝나면 맞는다 | `invuln: 0.5` → hp 그대로, `p.dead === false`, events 비어 있음. 같은 투사체를 `invuln = DT` 로 두면 그 프레임에 맞고 `dead === true` |
| T44 | 한 프레임에 투사체가 둘 겹쳐도 첫 번째만 맞는다 | 같은 자리의 투사체 둘(damage 6) → hp 94(6 한 번), 첫째 `dead: true`, 둘째 `dead: false`(곧 무적이라 통과), `playerHurt` 1개 |
| T45 | 투사체도 앉은 몸 상자로 판정한다 | 투사체 `x:100, y:250`(245~255): 서 있으면 hit, 앉으면 miss(앉은 상자 위 264) |
| T46 | 적 공격이 투사체보다 먼저 처리된다 | 같은 프레임에 적의 활성 공격과 투사체가 모두 플레이어를 겹침 → 적 공격이 맞아 hp 92(damage 8), 투사체는 `dead: false`(그때 이미 무적), `playerHurt` 1개 |

**사. 목숨·gameover**

| ID | 테스트 | 시나리오와 기대 |
|---|---|---|
| T47 | 목숨이 남아 있으면 그 자리에서 hp 100 으로 이어간다 | `world.lives = 3`, 플레이어 `hp: 5`, damage 8 → `lives === 2`, `hp === 100`, `invuln === 2`, `state === 'hurt'`, `status === 'playing'`, x·y 그대로, `vx` 는 넉백 값, events 가 `[playerHurt]` 뿐(gameover 없음) |
| T48 | 부활 뒤에는 2초 무적이다 | T47 직후 새 활성 공격이 계속 겹친 채 `step` → 119프레임까지 hp 100 유지, 120 또는 121프레임째에 hp 92 가 되고 `invuln === 0.8` |
| T49 | 마지막 목숨을 잃으면 gameover | `lives = 1`, 플레이어 `hp: 5`, damage 8 → `lives === 0`, `hp === 0`(-3 아님), `state === 'down'`, `status === 'gameover'`, `attack === null`, `dead === false`, events type 순서 `['playerHurt', 'gameover']` 둘 다 (100, 272) |
| T50 | 목숨 3개는 세 번째 치명타에서 gameover | 매번 `player.hp = 5` 로 맞춘 뒤 새 공격을 겹치고, `while (player.invuln > 0) step` 으로 무적을 흘려보낸다 → lives 2, 1, 0 순서. 첫·둘째 뒤 status 는 `playing`, 셋째 뒤 `gameover`, `gameover` 이벤트는 전체에서 1개 |
| T51 | lives 는 0 아래로 내려가지 않는다 | `world.lives = 0`(playing)에서 치명타 → `lives === 0`, `status === 'gameover'` |

**아. 보스 처치와 승패 우선**

| ID | 테스트 | 시나리오와 기대 |
|---|---|---|
| T52 | 보스를 처치하면 clear | `createEntity({ kind: 'boss', hp: 10, maxHp: 300, … })`, damage 10 → `dead`, `state === 'down'`, `stateTime === 0`, `attack === null`, `score === SCORE.boss`(2000), `status === 'clear'`, events type 순서 `['hit', 'enemyDown', 'clear']` 모두 (140, 260), 보스의 `vx` 는 그대로(넉백 없음) |
| T53 | 같은 프레임에 gameover 가 될 일이 있어도 clear 가 이긴다 | 플레이어 `lives = 1`, `hp: 5`. 보스(hp 10)를 플레이어 공격 `boxInside(boss)` 가 처치하고, 다른 grunt(**`x: 60`, `facing: 1`** — 기본 위치 140 이면 같은 공격 상자에 같이 맞아 버린다)의 활성 공격이 플레이어를 겹침(맞았다면 gameover) → `status === 'clear'`, 플레이어 `hp === 5`, `lives === 1`, `invuln === 0`, `state` 그대로, `playerHurt`·`gameover` 이벤트 없음, grunt 공격의 hitIds `[]` |
| T54 | clear 가 된 프레임에는 투사체도 처리하지 않는다 | T53 에 투사체를 겹쳐 두면 → 투사체 `dead: false`, 플레이어 hp 그대로 |
| T55 | 한 공격이 보스와 grunt 를 동시에 처치하면 배열 순서와 상관없이 둘 다 처리된다 | boss·grunt 를 모두 `x: 140` 에 두고(몸이 겹침) 한 상자 `boxInside(boss)` 로 각각 hp 10 을 깎는다. 배열 `[boss, grunt]` 와 `[grunt, boss]` 두 순서로 각각: `score === SCORE.boss + SCORE.grunt`, `enemyDown` 2개, `clear` 1개, `status === 'clear'` |

**자. 상태와 안전**

| ID | 테스트 | 시나리오와 기대 |
|---|---|---|
| T56 | status 가 playing 이 아니면 아무것도 하지 않는다 | `title`, `paused`, `clear`, `gameover` 각각: 플레이어 공격↔grunt, 적 공격↔플레이어, 투사체↔플레이어, `invuln` 값들이 모두 걸린 풍부한 장면을 `structuredClone` 으로 떠 두고 `resolveCombat` 뒤 `assert.deepEqual(world, before)` |
| T57 | world.player 가 null 이어도 던지지 않는다 | 적 `invuln: 0.5` 와 활성 공격, 투사체 → 예외 없음, 적 invuln 만 `- DT`, 적 attack 의 hitIds `[]`, 투사체 `dead: false`, events 비어 있음 |
| T58 | 반환값이 없고 기존 events 를 지우지 않는다 | `resolveCombat(...) === undefined`. 미리 넣어 둔 `{ type: 'jump', x: 1, y: 2 }` 가 같은 배열(`world.events` 참조 동일)의 맨 앞에 남고 새 이벤트가 뒤에 붙는다 |
| T59 | 규격이 허락하지 않은 필드는 바꾸지 않는다 | 적 명중·처치·플레이어 피격·부활이 한 장면에 섞인 프레임 앞뒤로 모든 entity 의 `id·kind·x·y·vy·w·h·facing·maxHp`, 투사체의 `id·x·y·vx·vy·w·h·damage`, 모든 attack 의 `id·box·damage·knockback·active`, world 의 `time·cameraX·bossSpawned` 가 그대로 |

## 수용 기준 매핑

| spec 수용 기준 | 검증 테스트 |
|---|---|
| 같은 공격이 여러 프레임 겹쳐도 피해는 한 번만 들어간다. | T11(적), T12(보스), T13(hitIds), T31(플레이어, 무적이 끝난 뒤까지), T14(새 공격은 다시 때림 — 반대 방향 확인), T27(시체) |
| 무적 시간에는 피해가 없고, 끝나면 다시 맞는다. | T33, T34, T35, T36, T43(투사체), T48(부활 2초), T30(0.8 부여), T20 |
| 앉으면 머리 높이의 공격을 피한다. | T05, T06, T37, T38, T45 |
| 적별 점수가 처치 1회당 한 번만 오른다. | T24(grunt 100), T25(thrower 150, 누적), T26(합산), T27(중복 없음), T52(boss 2000), T55, T19 |
| 목숨 감소, gameover, 보스 처치 clear 가 설명대로 동작한다. | T47, T48, T49, T50, T51(목숨·gameover), T52, T53, T54, T55(clear·우선순위), T56(status 가 playing 이 아니면 무동작) |
| 위 항목을 확인하는 테스트가 있고 `npm test` 가 통과한다. | 위 전부 + Build·Verify 가 `npm test` 를 실제로 실행: 기준선(50개 통과, 실패 0) 대비 신규 실패 0, 총수는 50 + 새 테스트 수 이상 |

spec 의 「판정」·「결과 처리」 각 줄의 대응(빠짐 확인용):

- 몸 상자 공식·앉은 높이 36 → T04~T07 / 투사체 상자 중심 기준, 맞닿음 → T02, T10, T32, T41 / active·겹침·hitIds → T08~T14 / 여러 적 동시, 적끼리 안 때림 → T15, T18 / 처리 순서 → T28, T34, T46, T53
- 명중 결과(hp 하한, 반대쪽 넉백, hurt, stateTime, attack) → T16, T17, T30, T39 / 보스 예외 → T21, T22, T23 / 이벤트와 위치 → T08, T24, T30, T38, T39, T52 / 무적 0.8 → T30, T33~T36 / 투사체 dead → T39, T42~T44
- 적 처치 → T24~T29 / boss 처치 clear → T52 / 플레이어 hp 0 → T47~T51 / clear 우선 → T53~T55 / status 가 playing 이 아님 → T56

## 불변 규칙

이 작업에서 바꾸면 안 되는 정의·경계·계산식이다. Build·Verify 는 항목마다 아래 「변이」를 실제로 넣어 보고 「잡는 테스트」가 빨강이 나는지 확인한다. 안 깨지는 변이는 테스트를 늘려 덮고, 못 덮으면 보고한다.

| # | 불변 규칙 | 변이(일부러 넣는 틀린 구현) | 잡는 테스트 |
|---|---|---|---|
| R1 | 몸 상자 = `{ x: x - w/2, y: y - h, w, h }` (발 중앙 기준, 위쪽으로 h) | `y: y - h/2`, `x: x`, w·h 바꿔치기 | T04, T08, T10, T37 |
| R2 | 앉은 플레이어(`kind === 'player'` 이고 `state === 'crouch'`)만 높이 **36**, 상자는 `y - 36` 부터(발 위치 불변) | 30·40·44 로 바꿈 / 높이만 36 이고 y 는 `y - h` / crouch 가 아닌 상태에서도 36 / kind 검사 제거(앉은 grunt 도 줄어듦) | T05, T06, T37, T38, T45 |
| R3 | `boxesOverlap` 은 엄격한 부등호 4개(`a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y`). 변이 맞닿기만 하면 false | `<`/`>` 를 `<=`/`>=` 로, 한 축 검사 생략, 입력 상자 수정 | T01, T02, T03, T10, T32, T37 |
| R4 | 투사체 상자 = `{ x: p.x - p.w/2, y: p.y - p.h/2, w, h }` (중심 기준) | 발 중앙 기준(`y: p.y - p.h`), 왼쪽 위 기준(`x: p.x`) | T41, T45 |
| R5 | 처리 순서: ① invuln 감소 → ② 플레이어 공격 → ③ 적 공격 → ④ 투사체. 각 단계는 배열 순서대로 | ① 를 맨 뒤로, ③ 을 ② 앞으로, ④ 를 ③ 앞으로 | T34, T28, T23, T46, T53 |
| R6 | 명중 조건 = 공격 `active` 이고, 대상 id 가 `hitIds` 에 없고, 대상 `invuln` 이 0(이하)이고, 대상이 `dead` 가 아님. 넷 모두 필요 | 조건 하나씩 제거 | T09, T13, T11·T31, T20·T33, T19·T28b |
| R7 | `hitIds` 에는 **실제로 맞힌** 대상의 id 만 넣는다(무적·dead·active 아님은 기록 안 함) | 겹치기만 해도 기록 / 맞혀도 기록 안 함 | T08, T20, T33, T30, T31, T35 |
| R8 | 플레이어 공격은 적만, 적 공격·투사체는 플레이어만 맞힌다 | 적끼리 때림, 플레이어가 자기를 때림, 투사체가 적을 맞힘 | T18 |
| R9 | 명중 피해 = `damage` 만큼 hp 감소, 하한 0 | 하한 제거(음수 hp), 피해량 오용(`knockback` 등) | T16, T49 |
| R10 | 근접 넉백 `vx = 공격자.facing * attack.knockback`. 투사체 넉백 크기 **120**, 방향 `Math.sign(player.x - p.x) \|\| Math.sign(p.vx) \|\| 1`. y 속도와 위치는 건드리지 않는다 | 부호 반전, 항상 +, 크기 변경, `vy`·`x` 수정 | T17, T30, T39, T40, T59 |
| R11 | 명중 결과(일반 적·플레이어): `state = 'hurt'`, `stateTime = 0`(이미 hurt 여도), `attack = null` | state 안 바꿈, `stateTime` 리셋 조건부(같은 state 면 건너뜀 — player.js 의 `setState` 흉내), attack 유지 | T17, T30, T39, T23 |
| R12 | **보스 예외**: 맞았지만 살아 있으면 hp 만 줄고 `vx`·`state`·`stateTime`·`attack` 이 그대로. 그래도 `hit` 이벤트와 hitIds 기록은 한다 | 보스에도 넉백·hurt·attack 취소 적용, 보스 hit 이벤트 누락 | T21, T22, T12 |
| R13 | 이벤트는 `{ type, x, y }`, (x, y) = 대상 몸 상자의 중앙. **state 를 바꾸기 전에** 구한다(앉은 플레이어는 앉은 상자). 종류와 순서: 적 명중 `hit` → (처치 시) `enemyDown` → (보스면) `clear`; 플레이어 피격 `playerHurt` → (마지막 목숨이면) `gameover`. 플레이어가 맞아도 `hit` 은 없다 | 발 위치(`y`)를 씀, state 변경 뒤에 계산, 순서 뒤바꿈, `hit` 을 플레이어에게도 넣음 | T08, T24, T30, T38, T49, T52 |
| R14 | 플레이어는 맞은 직후 `invuln === 0.8`(그 프레임엔 감소하지 않음). 목숨이 남아 부활하면 `invuln === 2` 로 **덮어쓴다** | 0.8 이 아닌 값, 명중 뒤 같은 프레임에 dt 감소, 부활 무적을 0.8 로 둠, 부활 때 2 로 덮지 않음 | T30, T39, T47, T48 |
| R15 | invuln 감소는 ② 보다 먼저, 플레이어와 배열의 모든 적에게, `Math.max(0, invuln - dt)`. 감소 결과 0 이 된 프레임부터 맞는다 | 감소 안 함, 음수 허용, 플레이어만, 감소를 단계 뒤로 | T34, T35, T36, T48 |
| R16 | 무적(맞을 수 없는) 플레이어와 겹친 투사체는 **피해 없이 살아서** 지나간다. 맞은 투사체만 `dead = true`. 이미 dead 인 투사체는 무시 | 무적에도 `dead = true`, 무적에도 피해, dead 투사체가 맞힘 | T43, T42, T44 |
| R17 | 적 처치(`hp === 0`): `dead = true`, `state = 'down'`, `stateTime = 0`, `attack = null`, `world.score += SCORE[kind]` **한 번**, `enemyDown`. 점수 값은 `SCORE` 를 읽는다(grunt 100 / thrower 150 / boss 2000) | 점수 누락·중복·다른 kind 값, dead 미설정, state 가 hurt 로 남음, 하드코딩 | T24, T25, T26, T52 |
| R18 | 점수 한 번 = dead 인 적은 맞지 않는다(위 R6 의 dead 항목) + 이미 처치된 적에게는 `enemyDown` 도 다시 없다 | dead 검사 제거, 처치 때 점수를 두 번 더함 | T27, T19 |
| R19 | 먼저 처치된 적의 공격은 무효: 적 공격 단계는 `dead` 적을 건너뛴다. 맞은 일반 적은 `attack = null` 이라 역시 무효 | 적 공격 단계의 dead 검사 제거, 일반 적 피격 시 attack 유지 | T28(a)(b), T23 |
| R20 | 보스 처치: `status = 'clear'` 와 `clear` 이벤트(보스 몸 중앙). 보스의 처치 처리(dead·down·stateTime 0·attack null·점수)는 일반 적과 같다 | status 를 안 바꿈, clear 이벤트 누락, 보스 점수 누락 | T52, T55 |
| R21 | 플레이어 hp 0: `lives = max(0, lives - 1)`. 남았으면 `hp = PLAYER.hp`(100), `invuln = 2`, state 는 hurt 그대로, 위치 그대로, status playing. 0 이면 `state = 'down'`, `status = 'gameover'`, `gameover` 이벤트. `player.dead` 는 건드리지 않는다(결정 대기) | lives 를 안 줄임·2 줄임·음수, 부활 hp 가 100 이 아님, 마지막 목숨인데 gameover 아님, 목숨이 남았는데 gameover, `dead = true` | T47, T49, T50, T51 |
| R22 | clear 우선: 단계 사이(② 뒤, ③ 뒤)마다 `status !== 'playing'` 이면 그 프레임을 끝낸다. 단, **한 단계 안에서는 중단하지 않는다**(배열 순서 독립) | 단계 사이 검사 제거(gameover 가 clear 를 덮거나 피해가 들어감), 단계 안에서 첫 clear 직후 중단 | T53, T54, T55 |
| R23 | `world.status !== 'playing'` 이면 아무것도 하지 않는다(invuln 감소·이벤트·점수 포함) | 가드 제거, invuln 감소만 가드 앞에서 수행 | T56 |
| R24 | 적과 투사체를 배열에서 빼거나 새로 만들지 않는다(2.2 의 몫). `world.events` 는 `push` 만 한다(배열 교체·비우기 금지) | `splice`·`filter` 로 제거, `world.events = [...]` | T29, T58 |
| R25 | 바꿀 수 있는 필드만 바꾼다: hp, invuln, dead, state(hurt·down), stateTime = 0, 넉백 vx, attack(null 로), `hitIds`, `projectile.dead`, `score`, `lives`, `status`, events. 그 밖(x·y·vy·facing·w·h·maxHp·attack 상자·world.time 등)과 `stateTime += dt` 는 하지 않는다 | 위치 이동, `stateTime += dt`, `cameraX` 수정 등 | T59 |
| R26 | `world.player` 가 null 이면 플레이어 관련 단계를 안전하게 건너뛴다(적 invuln 감소는 한다) | null 역참조로 예외 | T57 |
| R27 | 공격자의 `attack`·적의 `hitIds` 를 통한 한 공격 = 한 대상 한 번. 새 attack 객체(새 id)는 같은 대상을 다시 때릴 수 있다 | `hitIds` 를 대상이 아니라 전역/프레임 단위로 관리, 새 공격도 막음 | T11, T14, T31 |

## 코드베이스 메모

- **모듈·실행**: ES 모듈(`package.json` 의 `"type": "module"`), `import` 경로에 `.js` 를 쓴다. Node >= 20(현재 로컬은 v26). `npm test` = `node --test tests/` — 테스트 파일은 `tests/combat.test.js` 이름이어야 잡힌다. 기준선은 50개 통과.
- **코드 스타일**: 들여쓰기 2칸, 세미콜론 없음, 작은따옴표, 주석은 한국어. `src/` 파일은 머리 주석에 작업 번호·규격 정본·바꾸는 필드 범위를 적는다(`src/player.js` 참고). 브라우저 전용 객체(`window`, `document`)는 금지.
- **`src/config.js`**: 이 작업이 읽는 것은 `PLAYER`(hp 100, lives 3, w 28, h 56)와 `SCORE`(grunt 100 / thrower 150 / boss 2000), 테스트에서는 `DT`(1/60), `GROUND_Y`(300), `ENEMIES`(hp 30/20/300, damage 8/6/15)다. **새 상수를 내보내지 마라** — `tests/contract.test.js` 가 `config.js` 의 모든 숫자 내보내기를 `docs/CONTRACT.md` 「기본 수치」 표와 대조한다.
- **`src/world.js`**: `createWorld()` 의 `status` 는 `'title'` 이므로 테스트는 `'playing'` 으로 바꿔야 한다. `player` 는 `null`. `createEntity(props)` 는 규격 밖의 필드·kind·state·facing 을 `TypeError` 로 거부하고, `maxHp` 를 안 주면 `hp` 와 같게 둔다(보스처럼 hp 를 줄여 시작하려면 `maxHp` 도 같이 준다). `attack` 은 허용 필드이므로 `createEntity({ kind: 'grunt', attack: makeAttack(…) })` 가 된다. `nextId()` 는 attack·projectile id 에 쓴다. 투사체 생성 함수는 없다 — 테스트가 평범한 객체 `{ id, x, y, vx, vy, w, h, damage, dead }` 로 만든다. 엔티티·world 는 평범한 객체라 `structuredClone`·`Object.freeze` 를 쓸 수 있다.
- **`src/player.js`(2.1, 이미 병합) 와의 접점** — 테스트는 이것에 의존하지 않지만 combat 이 어떤 상대와 맞물리는지 알아 둔다.
  - 플레이어 공격 객체는 `{ id, box, damage, knockback, active, hitIds }`. 상자는 매 프레임 `facing` 에 맞춰 몸 앞에 다시 놓이고, 공격 중 hurt 가 되면 2.1 이 `attack` 을 지운다. knockback 은 펀치 120 / 킥 180 / 점프킥 220, damage 는 10 / 15 / 20.
  - 2.1 의 `setState(p, state)` 는 **이미 그 state 면 `stateTime` 을 0 으로 되돌리지 않는다.** combat 은 이것을 쓰지 말고 `state` 와 `stateTime = 0` 을 무조건 직접 대입한다(spec 이 「stateTime = 0」을 명령한다).
  - hurt 에서 idle 로의 복귀는 2.1(0.3초)이 한다. combat 은 `hurt`/`down` 만 설정하고 복귀를 건드리지 않는다. `down` 이면 2.1 이 입력을 무시한다.
  - 2.1 은 `hp·score·lives·invuln` 을 바꾸지 않는다 — 이쪽 모듈만 바꾼다.
  - 2.1 은 앉은 키를 모른다(`player.js` 에 36 이 없다). 앉은 상자는 이 작업의 정의다.
- **프레임 순서(CONTRACT)**: 3.1 이 `updatePlayer` → `updateEnemies` → `resolveCombat` 순으로 부르고, `status` 가 `playing` 인 프레임에만 부른다. 이벤트 비우기는 3.1 이 하므로 combat 은 `world.events` 에 `push` 만 한다.
- **assert 함정**: `node:assert/strict` 의 `equal`·`deepEqual` 은 `Object.is` 로 비교해 `-0` 과 `0` 을 다르게 본다. `facing * 0`(knockback 이 0, facing 이 -1)은 `-0` 이다 — knockback 0 을 단언하는 테스트는 쓰지 않는다. 한편 `Math.sign(0) || …` 체인은 `-0` 에서도 다음 항으로 넘어간다(`-0` 은 falsy).
- **부동소수**: `invuln` 은 `0.8 - k * (1/60)` 처럼 누적 감소하므로 `48` 프레임 근처에서 `1e-16` 정도 남을 수 있다. 정확히 경계를 단언하려면 `invuln = DT`, `2 * DT` 처럼 정확히 표현되는 값을 직접 넣고(T34), 흐름 테스트(T35, T48)는 ±1프레임 허용을 둔다.
- **dt 검증은 하지 않는다**(`dt` 는 항상 `DT` 로 온다고 가정). 음수·NaN 방어는 이 작업의 범위가 아니다.
- **알 수 없는 kind**: `SCORE[kind]` 가 없으면 `?? 0`. 실제 적은 grunt·thrower·boss 뿐이다.

## 담당자 확인 필요 결정

spec 과 CONTRACT 의 빈틈을 아래처럼 구체적으로 정해 Build 가 막히지 않게 했다. 구현·테스트는 모두 여기 적은 선택을 따른다. 바꾸고 싶으면 해당 항목과 불변 규칙 한 줄만 고치면 된다.

1. **근접 넉백의 방향 — `vx = attacker.facing * attack.knockback`.**
   spec 은 「공격자 반대쪽」, CONTRACT 는 「크기 = `attack.knockback`, 방향은 공격자의 `facing`」. 공격 상자가 항상 공격자의 앞에 놓이므로 실제로는 같다. 충돌 시 CONTRACT 가 정본이라 `facing` 을 쓴다(제안과 같음). `sign(target.x - attacker.x)` 는 몸이 겹쳐 서 있을 때 부호가 뒤집힐 수 있어 채택하지 않았다.
2. **투사체 피격의 넉백 — 크기 120(`PROJECTILE_KNOCKBACK`), 방향 `sign(player.x - p.x)` → 같으면 `sign(p.vx)` → 그래도 0 이면 +1.**
   투사체에는 `knockback` 필드가 없다. 120 은 플레이어 펀치 넉백과 같은 값을 임시로 골랐다(**확인 요청: 게임 감각에 맞는 값인지**). 방향은 제안대로 「투사체에서 멀어지는 쪽」이다(투사체가 플레이어 몸에 처음 닿는 프레임에는 진행 방향과 같다).
3. **무적인 플레이어에게 닿은 투사체 — 맞은 것으로 치지 않는다(피해 없음, `dead` 아님, 그대로 통과).**
   spec 은 「맞은 투사체는 dead = true」라고만 한다. 근접 공격이 무적 중에는 hitIds 도 남기지 않고 지나가 무적이 끝나면 맞는 것과 같은 규칙으로 맞춘다(제안과 같음). 대안(닿으면 피해 없이 사라짐)은 채택하지 않았다 — 무적 중 던진 투사체가 소멸하면 무적이 사실상 방패가 된다. 그 결과 무적 동안 플레이어와 겹친 채 남아 있는 투사체는 무적이 끝나는 프레임에 맞는다(제거 시점은 2.2 의 몫).
4. **clear 와 gameover 가 같은 프레임에 — `status` 가 `playing` 이 아니게 되면 다음 단계로 넘어가지 않는다.**
   구조상 보스는 ② 에서만, 플레이어는 ③④ 에서만 죽으므로 clear 가 항상 이긴다. 제안(「프레임의 나머지를 중단」)에서 **한 가지를 바꿨다**: 중단은 *단계 사이*에서만 하고 한 단계 안(② 플레이어 공격)에서는 하지 않는다. 한 공격이 보스와 grunt 를 동시에 맞혔을 때 배열 순서에 따라 grunt 의 피해·점수가 사라지면 안 되기 때문이다(T55).
5. **플레이어 hp 0.** 목숨이 남으면 `lives - 1`, `hp = PLAYER.hp`(100), `invuln = 2`(명중의 0.8 을 덮어씀), state 는 명중 결과인 `hurt` 그대로(2.1 이 0.3초 뒤 복귀), 위치 그대로. 남지 않으면 `state = 'down'`, `status = 'gameover'`, `gameover` 이벤트, `hp` 는 0 으로 둔다.
   **`player.dead` 는 설정하지 않는다**(spec 에 없고, `status` 가 이미 게임 종료를 나타냄. T49 가 `dead === false` 를 고정). 렌더(2.4)가 `dead` 로 플레이어를 숨기길 원하면 한 줄 바꾸면 된다 — **확인 요청**. 목숨은 0 아래로 내려가지 않게 `max(0, …)` 로 막는다.
6. **config 에 없는 수치는 `combat.js` 안의 상수** — 앉은 키 36, 피격 무적 0.8, 부활 무적 2, 투사체 넉백 120. `config.js` 와 CONTRACT 표는 이 작업 범위 밖이고, 추가하면 `tests/contract.test.js` 가 표와의 불일치로 실패한다. 다른 모듈(2.1 이 앉은 상자를, 2.2 가 투사체 속도를 쓰는 등)이 값을 공유하게 되면 1.1 담당이 `config.js` 와 표를 함께 올리는 후속 작업이 필요하다.
7. **이벤트 위치(x, y) = 대상 몸 상자의 중앙, state 를 바꾸기 전에 계산.** 앉은 플레이어는 앉은 상자(y = 300 - 18 = 282) 기준. `hit`·`enemyDown` 은 맞은 적의, `clear` 는 보스의, `playerHurt`·`gameover` 는 플레이어의 몸 중앙. 한 번 구한 중앙을 같은 대상의 이벤트들이 공유한다.
8. **invuln 감소는 플레이어와 배열의 모든 적(dead 포함)에게, 하한 0.** `status` 가 `playing` 이 아니면 감소도 하지 않는다(「아무것도 하지 않는다」). 적은 2.3 이 무적을 부여하지 않으므로(0.8 은 플레이어 전용) 계약대로 「invuln 이 0 일 때만 맞는다」를 적에게도 일반적으로 적용하되 실제로는 항상 0 이다.
9. **`world.player` 가 null** 이면 플레이어 관련 단계(②③④)를 건너뛰고 적 invuln 감소만 한다.
10. **보스의 처치 처리.** spec 의 보스 예외(「넉백·hurt·attack 취소 없음」)는 *살아남은 명중*에만 해당한다고 읽는다. 치명타는 일반 적과 같이 `dead`·`down`·`stateTime 0`·`attack null`·점수·`enemyDown` 이고 보스에는 넉백이 없다. 일반 적의 치명타에도 넉백 `vx` 는 그대로 걸린다(죽으면서 밀려남; 처치 규칙이 vx 를 되돌리라고 하지 않음).
11. **앉은 키(36)는 플레이어에게만.** spec 이 「앉은 플레이어」라고 했고 적에게는 앉기가 없다. `kind === 'player'` 검사를 넣고 T06 이 앉은 grunt 가 줄어들지 않음을 고정한다.
12. **`invuln` 때문에 못 맞힌 공격은 `hitIds` 에 기록하지 않는다**(CONTRACT: 「맞히면」 기록). 그래서 공격이 무적 동안 계속 활성이면 무적이 끝나는 프레임에 맞는다 — 「끝나면 다시 맞는다」(수용 기준)와 일치한다.
13. **CONTRACT 의 책임 표와 spec 의 차이 — `attack` 지우기.** CONTRACT 의 「필드별로 바꿀 수 있는 모듈」 2.3 행에는 `attack` 이 없다(2.1·2.2 행에만 있다). 그런데 spec 의 「결과 처리」는 명중·처치한 대상의 `attack = null` 을 요구한다. 이 작업은 spec 을 따라 맞은 대상의 `attack` 을 null 로 만든다. 규격을 직접 고치지 않는다는 제약에 따라 CONTRACT 는 그대로 두며, **CONTRACT 2.3 행에 「맞은 entity 의 `attack = null`」을 추가하는 별도 변경을 요청한다.**
14. **알려진 위험(수정 대상 아님).** 2.2 가 적의 공격 상자를 만들 때 `hitIds` 를 매 공격마다 새로 만들어야 한다(계약상 이미 그렇다). 같은 attack 객체를 재사용하면 첫 명중 뒤 영영 못 맞힌다. 2.2 Build 의 확인 사항으로 남긴다.

## 구현 중 이탈

Build(Phase 03)에서 설계와 달라진 곳. 코드(`src/combat.js`)의 구조·수치·순서는 「구현 윤곽」과 같고, 달라진 것은 테스트 구성과 변이 검증 결과뿐이다.

1. **테스트 수 61개(설계 59개 안팎).** T-번호를 합치거나 쪼갰고(예: T01~T03 은 boxesOverlap 셋, T24~T26 은 각각 따로), 변이 검증에서 드러난 구멍을 덮으려고 아래를 더했다.
   - 「hp 가 1 남으면 처치되지 않는다」: 변이 `hp <= 1 이면 처치`(R17)가 살아남아 추가. T16(hp 하한 0)과는 다른 경계다.
   - 「보스가 둘 동시에 처치돼도 clear 는 한 번만 나온다」: `defeatEnemy` 의 `world.status === 'playing'` 보호(R20)를 지우는 변이를 잡으려고 추가.
   - T19 에 「dead 인 플레이어는 적 공격·투사체에 맞지 않는다」 추가: R6 의 dead 항을 플레이어 쪽(`canBeHit`)에서 지우는 변이를 잡으려고.
   - T49 에 플레이어 x·y·vx 불변과 「gameover 가 다른 적의 attack 을 건드리지 않는다」 단언 추가(R25: 허락되지 않은 필드 변경).
   - T59 에 아무도 맞지 않는 프레임에서 플레이어·적의 `state·stateTime·vx` 가 그대로임을 보는 장면 추가(`stateTime += dt` 변이는 맞은 대상에서는 0 으로 덮여 보이지 않는다).
2. **R22 의 「③ 뒤 단계 사이 검사」는 테스트로 잡을 수 없다(동치 변이).** ③ 에서 `status` 가 `playing` 이 아니게 되는 경우는 `gameover` 뿐이고, 그때 플레이어는 이미 `invuln = HIT_INVULN` 이라 ④ 의 `canBeHit` 가 투사체를 막는다. 즉 그 검사를 지워도 관찰 가능한 동작이 같다. ② 뒤 검사(clear 우선)는 T53·T54 가 잡는다. 코드에는 설계대로 두 검사를 모두 남겼다.
3. **동치 변이 둘 더.** R17 의 「점수 하드코딩」은 `SCORE` 와 같은 값(100/150/2000)을 직접 적으면 동작이 같고, R18 근처의 `hp === 0` → `hp <= 0` 은 hp 가 이미 0 으로 막혀 있어 동작이 같다. 둘 다 `config.js` 값이 바뀌지 않는 한 테스트로 구분할 수 없다.

- Verify 에서 R15 의 "적 invuln 감소를 ② 뒤로" 변이가 초록으로 남았다(적의 무적 경계 테스트가 없었다). 테스트 「적의 무적도 플레이어 공격보다 먼저 줄어, 0 이 되는 프레임에 맞는다」를 더해 덮었다. 그 변이에서 이 테스트만 빨강임을 확인했다. 테스트 112개.
