# 2.2 적·보스 AI 설계

## 1. 접근 방식

`src/enemies.js` 하나에 `WAVES`(불변 표)와 `updateEnemies(world, dt)` 를 둔다. 2.1 과 같은 관례(ES 모듈, config 에 없는 수치는 모듈 상단 상수, 한국어 주석, `EPS = 1e-9` 경계 흡수)를 따른다. `createEntity` 는 규격 밖 필드를 거부하므로 AI 기억은 entity 에 두지 않고 `WeakMap` 에 둔다. 규격 변경은 필요 없다(열린 질문 없음).

### 1.1 상태 보관

- `worldMemory: WeakMap<world, { fired: Set<number> }>` — 발동한 등장 기준. 새 world 는 처음부터 다시 등장한다. 보스의 1회 판정은 `world.bossSpawned`.
- `enemyMemory: WeakMap<enemy, Brain>` — `{ phase, timer, cooldown, nextMove, deadTimer, seenAttack }`. 처음 보는 적(테스트가 직접 넣은 적 포함)은 그 자리에서 초기값으로 만든다. entity 가 키라 world 별로 자연히 분리된다.
- AI 단계 시간은 `Brain.timer` 로 센다. `stateTime` 은 2.3 이 0 으로 되돌리므로 단계 시계로 쓰지 않고, 매 프레임 `+= dt`, state 가 바뀔 때 0 으로만 한다.

### 1.2 프레임 처리 순서

1. `status !== 'playing'` 또는 `player` 가 없으면 즉시 return.
2. 웨이브 등장 → 보스 등장(조건 "남은 적 없음" = `enemies.length === 0`).
3. 적 갱신(이번 프레임에 등장한 적은 다음 프레임부터): `stateTime += dt` → dead 처리 → hurt 처리 → 종류별 AI → 이동 → 공격 상자 배치.
4. 투사체 이동 → 제거. 이번 프레임에 만든 투사체는 다음 프레임부터 움직인다.
5. 죽은 지 0.6초 지난 적 제거.

### 1.3 수치 (WAVES·config 외에는 모듈 상수)

| 항목 | 값 / 정의 |
|---|---|
| 등장 조건 | `player.x >= at` (spec "넘으면"·보스 "이상"과 통일) |
| WAVES | `[{at, grunt, thrower}]`: 300:2,0 / 800:2,1 / 1300:3,0 / 1800:2,2 / 2300:3,1 |
| 등장 위치 | `x = cameraX + 680 + 40*i`, `y = GROUND_Y`. i 는 웨이브 안 순번(grunt 먼저, 이어 thrower). 월드 폭으로 자르지 않음(최대 기준 2300 에서는 넘지 않음) |
| 몸 크기 / hp | grunt·thrower 28x52, boss 60x80 / `ENEMIES.*.hp` |
| 거리 | `d = abs(player.x - e.x)` (발 중앙 x 차이, y 무시). facing 은 플레이어 쪽, `dx === 0` 이면 유지 |
| 적 x 제한 | 걷기·돌진은 `[w/2, WORLD_WIDTH - w/2]` 로 자름. 단 화면 밖 등장 위치를 순간이동시키지 않도록 이동한 프레임에만 적용 |
| grunt | `d > 36` 이면 속도 `ENEMIES.grunt.speed` 로 접근(36 을 넘어 지나치지 않게 `max(x 이동) = d - 36`). `d <= 36` 이면 windup 0.4 → active 0.1 → recovery 1.0 → 다시 판단. 시작한 공격은 플레이어가 멀어져도 끝까지 |
| grunt 공격 | 상자 24x16, 세로 중심 `y-30`, 몸 앞. damage `ENEMIES.grunt.damage`, knockback 120 |
| thrower 이동 | `d < 180` 후퇴, `d > 240` 접근, 그 사이(양끝 포함) 정지. 속도 `THROWER_SPEED = 60` |
| thrower 던지기 | 2.0초마다(첫 투척도 AI 첫 프레임부터 2.0초 뒤). 거리·이동과 무관. 단 화면 안(`cameraX <= x <= cameraX+640`)일 때만 타이머가 흐른다(밖에서 던지기 방지) |
| 투사체 | 10x10, 시작 `(e.x + facing*e.w/2, e.y - 30)`, `vx = facing*180`, `vy = 0`(수평 직선), damage `ENEMIES.thrower.projectileDamage`, `id = nextId()` |
| boss 주기 | cooldown(간격) → windup 0.8 → 행동(charge 또는 slam) → cooldown … 간격은 **직전 행동 종료부터 다음 windup 시작까지**. 첫 windup 도 AI 첫 프레임부터 간격 뒤 |
| boss cooldown 이동 | 제자리(vx 0), 플레이어를 향해 facing 갱신. windup 시작 시 facing 고정 |
| charge | 속도 220, 고정 facing. 지속 시간 = 0.8초(최대 176px) 또는 월드 끝에 닿으면 종료. 내내 active. 상자 = 몸 앞 30x60(세로 중심 `y-40`), damage `ENEMIES.boss.damage`, knockback 260 |
| slam | 0.2초 내내 active. 상자 56x60(세로 중심 `y-30`), 몸 앞. damage `ENEMIES.boss.damage`, knockback 200 |
| 번갈아 | 첫 행동 charge, 이후 slam, charge … |
| 2페이즈 | `hp <= maxHp * 0.5`. 간격 1.3초(이하 판정은 cooldown 매 프레임 `timer >= 현재 간격`), 그리고 **행동 시작(windup 끝)마다** 투사체 3발 추가 |
| 3발 | 10x10, 시작 `(e.x + facing*e.w/2, e.y - 30)`, `vx = facing*180`, `vy = -60, 0, +60`, damage `ENEMIES.boss.damage`. `throw` 이벤트 1개(thrower 도 1투척 1개) |
| state | 접근·후퇴·charge 는 `walk`, 공격(active)은 `punch`, windup·recovery·대기는 `idle` (규격 state 목록 안) |
| 공격 객체 | 공격 시작(windup 끝)마다 새 객체 `{id: nextId(), box, damage, knockback, active, hitIds: []}`. 공격 구간이 끝나면 `attack = null`. windup·recovery 중에는 `null` |
| hurt | grunt·thrower: 진입 시 `attack = null`, 공격 단계 취소, 투척 타이머 정지. `stateTime >= 0.3` 이면 `idle` 로 복귀(grunt 는 접근부터 다시). 넉백 `vx` 는 600px/s² 로 감속하며 적용 |
| boss hurt | 행동·타이머를 끊지 않는다. state 가 `hurt` 면 같은 프레임에 현재 단계의 state 로 되돌리고(2.2 의 복귀 책임) 2.3 의 넉백 vx 는 덮어쓴다 |
| dead / down | `dead` 를 처음 본 프레임부터 `deadTimer += dt`(그 프레임은 0). `deadTimer >= 0.6` 이면 배열에서 제거. 그동안 `attack = null`, `vx = 0`, state 는 건드리지 않음. `state === 'down'`(dead 아님)도 AI·이동 정지 |
| 투사체 제거 | 이동 후 `dead` 이거나 상자가 월드 밖에 완전히 나감: `x + w/2 < 0`, `x - w/2 > WORLD_WIDTH`, `y - h/2 > GROUND_Y`, `y + h/2 < 0`. `dead` 인 것은 이동 결과와 무관하게 제거 |
| 결정성 | `Math.random` 없음, 시계는 `dt` 누적뿐 |

## 2. 변경 파일 목록

| 구분 | 파일 | 내용 |
|---|---|---|
| 생성 | `src/enemies.js` | `WAVES`, `updateEnemies` |
| 생성 | `tests/enemies.test.js` | 3절의 시험 |

그 밖의 파일(`config.js`, `world.js`, `CONTRACT.md`, `package.json`)은 바꾸지 않는다.

**게이트 메모**: `npm test` 는 Node 22 에서 `node --test tests/` 때문에 기존부터 실패한다(1.1 의 문제, 범위 밖, package.json 은 우리 것이 아님). 게이트 명령은 `node --test tests/*.test.js`, 기준선 50개 / 실패 0.

## 3. 테스트 전략

`tests/enemies.test.js` (node:test + assert/strict). 2.1·2.3 없이 `createWorld()` + `createEntity({kind:'player', ...})` 로 가짜 world 를 만들고 `status='playing'`. 도우미: `setup`, `run(world, frames)`(DT), `addEnemy(world, kind, over)`. 피격·처치는 테스트가 2.3 처럼 `state/stateTime/vx/dead` 를 직접 쓴다. 시간 경계는 앞뒤 프레임을 모두 확인한다.

등장
- W1 WAVES 표가 spec 과 같다
- W2 각 기준 직전에는 없고, 기준에서 정해진 종류·수가 등장한다
- W3 cameraX + 680 부터 40 간격, 지면에, grunt 먼저, 크기·hp 가 맞다
- W4 각 기준은 한 번만(적을 비우고 다시 갱신해도, x 를 되돌렸다 넘겨도)
- W5 새 world 에서는 다시 등장하고, 두 world 는 서로 영향이 없다
- W6 기준을 한 번에 여럿 넘으면 모두 등장한다

grunt
- G1 70px/s 로 다가오고 facing 이 플레이어 쪽
- G2 36 밖(36.5)에서는 공격하지 않고, 36 에서 멈춰 준비한다
- G3 0.4초 준비 / 0.1초 active / 1.0초 대기 경계
- G4 공격마다 새 attack.id·빈 hitIds, damage·knockback·상자 위치(좌우)

thrower
- T1 180 미만이면 물러나고 240 초과면 다가가고, 180·240 에서는 정지
- T2 2.0초 간격으로 투사체 1발 + throw 이벤트 1개
- T3 투사체 크기·속도·방향·시작 위치·damage·고유 id
- T4 화면 밖에서는 던지지 않는다

boss
- B1 x>=2800 이고 적이 없을 때 x=3100 등장, bossSpawned, bossSpawn 이벤트
- B2 적이 남아 있거나 x<2800 이면 없다 / 한 번만(보스 제거 뒤에도)
- B3 2.0초 뒤 0.8초 준비 → 돌진(220px/s, 0.8초) → 2.0초 → 내려치기 → 다시 돌진
- B4 돌진·내려치기 상자·damage, 공격마다 새 id, 월드 끝에서 돌진 종료
- B5 hp 151/300 은 1페이즈, 150 은 2페이즈(간격 1.3초)
- B6 2페이즈 행동마다 투사체 3발(vy -60/0/60)과 throw, 1페이즈에는 없다
- B7 hurt 여도 타이머·돌진이 끊기지 않고 state 가 복귀한다

hurt · 제거 · 규약
- H1 grunt 는 hurt 0.3초 동안 멈추고 공격을 버린 뒤 idle 로 복귀
- H2 thrower 의 투척 타이머는 hurt 동안 멈춘다
- R1 dead 인 적은 0.6초 직전까지 남고 0.6초에 제거, 그동안 공격 없음
- R2 dead 투사체, 월드 좌·우 밖 투사체는 제거, 경계에 걸친 것은 남는다
- O1 title·paused·clear·gameover 에서는 world 가 전혀 안 바뀌고 타이머도 안 흐른다
- O2 player 필드, hp·dead·invuln, score·lives·status 를 바꾸지 않는다
- O3 같은 입력이면 같은 결과(id 제외), 반환값 undefined, stateTime 증가

## 4. 수용 기준 매핑

| 수용 기준 | 검증 |
|---|---|
| 각 등장 지점 1회, 새 world 에서 재작동 | W1~W6 |
| grunt 접근·공격, 공격마다 다른 attack.id | G1~G4 |
| thrower 2초 간격 투사체 | T2, T3 |
| 보스 1회 등장, hp 50% 이하 패턴 변화 | B1~B6 |
| dead 적·투사체 제거 | R1, R2 |
| 테스트 존재 + `npm test` 통과 | `node --test tests/*.test.js` 로 기존 50개 + 신규 초록. `npm test` 자체는 2절의 기존 문제로 실패하며 보고한다 |

화면 작업이 아니므로 브라우저 E2E 는 해당 없음.

## 5. 불변 규칙

변이 검증은 항목마다 일부러 깨뜨려 괄호의 시험이 빨개지는지 본다.

1. `status !== 'playing'` 이면 아무것도 바꾸지 않는다 (O1)
2. 웨이브는 `player.x >= at` 에 world 당 정확히 한 번. 표의 기준·수는 spec 그대로 (W1, W2, W4)
3. 등장 기억은 world 키의 WeakMap. 모듈 전역 플래그 금지 (W5)
4. 등장 x = `cameraX + 680 + 40*i`, y = 300 (W3)
5. 보스: `x >= 2800 && enemies.length === 0 && !bossSpawned` → x=3100, 이벤트 1회 (B1, B2)
6. grunt 는 `abs(dx) <= 36` 에서만 공격 시작 (G2)
7. grunt 시간: windup `[0,0.4)`, active `[0.4,0.5)`, recovery `[0.5,1.5)` (G3)
8. 공격마다 새 객체, `nextId()`, 빈 `hitIds`. damage 는 `ENEMIES.*` (G4, B4)
9. thrower 거리 띠 `[180,240]`, 투척 주기 2.0초, 속도 180, 10x10 (T1~T3)
10. boss windup 0.8, 돌진 220, charge/slam 교대 (B3)
11. 2페이즈는 `hp <= maxHp*0.5`(같음 포함), 간격 2.0 → 1.3, 3발 (B5, B6)
12. hurt 는 grunt·thrower 만 0.3초 정지. boss 는 끊기지 않음 (H1, H2, B7)
13. dead 를 처음 본 뒤 0.6초에 제거 (R1)
14. 투사체는 이동 **후** dead 또는 월드 밖이면 제거 (R2)
15. 소유권: player 의 어떤 필드도, hp·dead·invuln·score·lives·status 도 쓰지 않는다. state 를 `hurt`·`down` 으로 바꾸지 않는다 (O2)
16. `Math.random`·벽시계 금지, 시간은 `dt` 누적 + `EPS` 비교 (O3, G3)
