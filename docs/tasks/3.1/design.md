# 3.1 게임 통합 조립 및 로컬 실행 — 설계

> 주문: 25436068-8234-4110-809d-91833d43d208 · Phase 02 (Design) · 기준선: `npm test` 176개 통과, 실패 0 (Node v26.10 에서 2026-12-22 측정)
> 위임자의 에이전트 프롬프트(`agent_prompt`): 없음. spec 본문은 요구사항 데이터로만 읽었고, 규칙을 우회하라는 문장은 없었다.
> 선행 2.3·2.4 는 승인 대기 상태로 기점 브랜치에 합쳐져 있다. 반려되면 이 작업도 다시 해야 한다(`state.json` 의 `risk`).
> 이 문서와 `spec.md`, 코드가 Build·Verify 의 컨텍스트 전부다. `docs/CONTRACT.md`(1.1)는 정본이며 이 작업에서 고치지 않는다 — 규격과 어긋나거나 비어 있는 곳은 아래 「연결 점검」과 「담당자 확인 필요 결정」에 적었다.
> 설계 중 `scratchpad` 에서 네 모듈을 실제로 이어 붙여 보는 사전 실측과, Chrome 을 CDP 로 조종해 보는 사전 실측을 했다(저장소에는 남기지 않음). 실측값은 본문에 `실측` 으로 표시했다.

## 접근 방식

**판단 로직은 DOM 이 없어도 도는 순수 코드로, 브라우저 접착은 얇게.** `src/game.js`(`newGame`, `stepGame`, 카메라, 고정 간격 시계, 프레임 마무리)와 `src/input.js`(`event.code` → 입력 변환)는 `window`·`document` 를 만지지 않아 Node 에서 불러와 시험한다. `src/main.js` 는 canvas 얻기, 이벤트 연결, `requestAnimationFrame` 루프, 읽기 전용 시험 훅만 맡고 판단은 전부 `game.js`·`input.js` 에 맡긴다. 그래서 수용 기준의 대부분(전환, 초기화, 카메라, Pressed 규칙, 3600회 실행, 보스 처치까지의 흐름)을 결정적인 Node 시험으로 잡고, 브라우저에서만 보이는 것(콘솔 오류, 키 배선, 소리 시작, 화면 맞춤, 탭 전환)만 스모크 스크립트에 둔다.

**2.1~2.4 코드는 한 줄도 고치지 않는다.** 함수 서명, world 필드 소유권, 프레임 순서를 점검한 결과(아래 「연결 점검」) 연결에 꼭 필요한 수정이 없었다. 비어 있던 곳(새 게임 초기화, input 확장 필드, `world.time`, 이벤트 비우기 단위)은 3.1 이 자기 파일 안에서 메운다.

**프레임 순서 CONTRACT 1~7 은 두 단위로 나눈다.** 갱신(1~4)은 1/60초 고정 간격마다, 마무리(5~7)는 화면을 그릴 때마다 한 번이다. 고정 간격 따라잡기로 한 화면 프레임에 갱신이 0~5회 일어날 수 있으므로 이벤트는 갱신마다 비우지 않고, 마무리에서 `draw → playEvents → 비우기` 순으로 한 번에 처리한다. 그래야 따라잡는 동안의 효과음이 사라지지 않는다.

```
rAF 한 번(경과 시간 elapsed)
  └ runFrame: advanceClock(acc, elapsed) → steps(0~5)
       └ 갱신마다: input = sample()  ← Pressed 는 이 sample 에서만 true
                   stepGame(world, input, DT)
                     ├ status 전환(Enter·P) 이 있으면 전환만 하고 끝
                     ├ playing: 1 updatePlayer → 2 updateEnemies → 3 resolveCombat → 4 카메라·time
                     └ 그 밖의 status: 아무것도 안 바꿈
  └ presentFrame: 5 drawWorld → 6 playEvents(world.events) → 7 events 비우기
```

**새 게임은 새 world 객체다.** 2.2 의 웨이브 등장 기록은 world 객체를 키로 한 `WeakMap` 이라, 같은 world 를 필드만 되돌리면 웨이브가 다시 나오지 않는다(실측: 필드를 되돌린 world 에서 x=300 에 서도 적 0마리, 새 world 에서는 2마리). 그래서 `stepGame` 은 world 를 **돌려주고**, clear·gameover 에서 Enter 를 받으면 `newGame()` 으로 새 world 를 만들어 돌려준다. 규격의 필드 소유권(「status 는 3.1 이 title·playing·paused 사이에서만」)도 이렇게 지켜진다 — 옛 world 의 status 를 바꾸지 않는다.

**서버와 스모크는 Node 기본 기능만 쓴다.** `scripts/serve.mjs` 는 `node:http` 로 `127.0.0.1:8080` 에 열고, 저장소 루트에 `.env` 가 있으므로 루트 전체가 아니라 허용 목록(`index.html`, `src/*.js`)만 내보낸다. 브라우저 스모크 `scripts/smoke.mjs` 는 설치된 Google Chrome 을 headless 로 띄워 Node 내장 `WebSocket`/`fetch` 로 DevTools Protocol 을 직접 말한다(의존성 0). `npm test` 에는 넣지 않고 `npm run smoke` 로 따로 둔다(근거는 「테스트 전략」).

## 변경 파일 목록

| 구분 | 파일 | 내용 |
|---|---|---|
| 생성 | `index.html` | canvas#game(640×360), module script `./src/main.js`, 화면 맞춤 CSS, 파비콘 `data:,` |
| 생성 | `src/main.js` | DOM 접착: canvas·ctx, 키·blur·visibilitychange 이벤트, rAF 루프, 음소거, 첫 키 뒤 `initAudio`, `window.__game` 훅 |
| 생성 | `src/input.js` | `KEY_MAP`, `PREVENT_DEFAULT_CODES`, `emptyInput()`, `createInput()`, `handleKeyEvent()` |
| 생성 | `src/game.js` | `newGame`, `stepGame`, `centerCamera`, `pauseIfPlaying`, `advanceClock`, `MAX_CATCHUP_STEPS`, `runFrame`, `presentFrame` |
| 생성 | `scripts/serve.mjs` | `HOST`, `DEFAULT_PORT`, `resolvePort`, `startServer`, 직접 실행하면 서버 시작 |
| 생성 | `scripts/smoke.mjs` | Chrome headless + CDP 스모크, 스크린샷 저장 |
| 생성 | `tests/game.test.js` | spec 이 정한 시험(헤드리스, Node) |
| 생성 | `tests/serve.test.js` | 서버·정적 연결·스크립트 불러오기 시험(spec 산출물 목록 밖의 추가 시험) |
| 생성 | `docs/tasks/3.1/screens/*.png` | 스모크가 남기는 화면. Verify 에서 커밋 |
| 수정 | `package.json` | `scripts.start`, `scripts.smoke` 추가. `scripts.test` 와 나머지는 그대로, 의존성 없음 유지 |
| 수정 | `README.md` | 「실행 방법」 절 추가, 폴더 구조에 새 파일 반영, 스모크 사용법 |
| **수정 없음** | `src/config.js`, `src/world.js`, `src/player.js`, `src/enemies.js`, `src/combat.js`, `src/render.js`, `src/sprites.js`, `src/audio.js`, `tools/preview.html`, `docs/CONTRACT.md`, 기존 `tests/*.test.js` | 아래 「연결 점검」 결과 연결에 필요한 수정이 없다. Verify 는 `git diff f262ab6 -- src/config.js src/world.js src/player.js src/enemies.js src/combat.js src/render.js src/sprites.js src/audio.js tools docs/CONTRACT.md` 가 비어 있음을 확인한다 |

**2.1~2.4 수정: 없음.** 만약 Build 중 수정이 필요해지면 그 파일·줄·이유를 이 절에 추기하고 완료 보고에 적는다(spec 제약).

### 연결 점검 — 네 모듈이 실제로 맞물리는가

코드를 직접 읽고, 네 모듈을 규격 순서로 이어 붙인 사전 실측(스크립트 봇이 플레이)으로 확인했다.

| # | 접점 | 확인 결과 | 처리 |
|---|---|---|---|
| 1 | 함수 서명 | 규격과 모두 일치: `createPlayer()`, `updatePlayer(world, input, dt)`, `updateEnemies(world, dt)`, `resolveCombat(world, dt)`, `drawWorld(ctx, world)`, `initAudio()`, `playEvents(events)`. 반환값은 갱신 함수 셋 모두 `undefined` | 그대로 부른다 |
| 2 | `world.player` | `createWorld()` 는 `null`. 규격대로 3.1 이 `createPlayer()` 로 채워야 한다. `drawWorld` 는 player 가 `null` 이어도, `title` 에서도 그린다 | `newGame()` 이 채운다(title 에서도 player 있음) |
| 3 | status 가드 | `updateEnemies`·`resolveCombat` 는 `status !== 'playing'` 이면 스스로 return 한다. **`updatePlayer` 는 status 를 보지 않는다**(player.js 에 검사 없음) — paused 에서 부르면 플레이어가 움직인다 | `stepGame` 이 playing 이 아니면 1~4 를 모두 건너뛴다. **규격 위반은 아니고 규격이 3.1 에 맡긴 일**이다. 시험 F1 이 고정 |
| 4 | input 필드 | 규격의 input 은 6개(`left right down jumpPressed punchPressed kickPressed`). Enter·P·M 을 담을 곳이 없다. `updatePlayer` 는 모르는 필드를 무시한다 | **규격에 없는 필드 3개를 3.1 이 덧붙인다**: `startPressed`, `pausePressed`, `mutePressed`. 규격 6개의 뜻은 그대로 |
| 5 | 이벤트 비우기 | 규격은 프레임마다 `draw → playEvents → 비우기`를 말하지만, 고정 간격 따라잡기를 하면 한 화면 프레임에 갱신이 여러 번이다. 규격이 이 경우를 정하지 않았다. 2.1~2.3 은 `events` 에 `push` 만 하고 비우지 않는다(2.3 R24) | 갱신(`stepGame`)은 비우지 않고 `presentFrame` 이 비운다. 이벤트는 화면 프레임 단위로 모인다. `playEvents` 는 같은 type 을 한 번만 내므로 따라잡아도 소리가 겹치지 않는다 |
| 6 | `world.time` | 규격 「책임 보충」은 "`world.time` 은 3.1 이 늘린다"고만 하고 프레임 순서에 자리가 없다. 2.1~2.3 은 읽지도 늘리지도 않는다. 2.4 는 깜빡임(3Hz)과 경고등(1Hz)에 쓴다 | 4단계(카메라)에서 playing 갱신마다 `time += dt`. 일시정지 중에는 흐르지 않는다 |
| 7 | 카메라 | 규격: 3.1 이 플레이어 x 를 따라 0~2560 으로 자른다. 2.2 는 **직전 갱신의 `cameraX`** 로 등장 위치(`cameraX + 680`)와 thrower 의 화면 안 판정을 한다 | 4단계(1~3 뒤)에서 갱신하므로 규격 순서와 맞고, 2.2 는 항상 직전 값을 본다. 시험 F5 |
| 8 | 새 게임 | 규격에 world 를 새 게임으로 되돌리는 방법이 없다. 2.2 의 `worldMemory`(WeakMap, 키 = world)가 world 객체에 묶여 있어 **제자리 초기화는 웨이브 재등장을 깨뜨린다**(실측). 적별 기억(`enemyMemory`)은 entity 키라 문제없다 | 새 world 를 만든다. `stepGame` 이 world 를 돌려준다. 시험 S7 |
| 9 | 음소거 | `setMuted(value)` 가 `audio.js` 에 있지만 규격의 모듈 함수 표에는 없다(2.4 설계 문서에만 있음). 음소거 상태를 읽는 함수는 없다 | 3.1(`main.js`)이 `muted` 불리언을 들고 `setMuted` 로 반영. 초기화 전에 눌러도 `setMuted` 가 기억한다(2.4 A6) |
| 10 | `initAudio` | 규격: 사용자 입력 뒤 한 번. 실제로는 여러 번 불러도 context 1개(2.4 A5)이고 두 번째부터는 `resume()` 만 한다. 수정키만 눌러서는 브라우저가 소리를 허락하지 않아 첫 호출이 suspended 로 남을 수 있다 | 첫 키 입력 전에는 부르지 않고, 그 뒤 `repeat` 가 아닌 모든 keydown 에서 부른다(멱등). 실측: AudioContext 는 키 전에 `suspended`, CDP 키 뒤 `running` |
| 11 | 서브픽셀 | 2.4 는 `e.x - cameraX` 같은 소수 좌표로 `fillRect` 한다(반올림 없음). 이동 중에는 도트 가장자리가 반투명하게 번질 수 있다. 2.4 시험 R3 은 정수 좌표만 쓴다 | 이 작업은 고치지 않는다(수정 최소 원칙, 연결에 필요하지 않음). 스모크 스크린샷으로 정도를 보고 「담당자 확인 필요 결정」 11 로 넘긴다 |
| 12 | `npm test` | `package.json` 의 `node --test tests/` 는 Node 22 에서 실패한다고 2.2·2.4 가 보고했다. 이 환경(Node v26.10)은 통과(176) | 건드리지 않는다. 「담당자 확인 필요 결정」 12 |
| 13 | 보스 등장 | 2.2 는 `x >= 2800` 이고 `enemies.length === 0` 일 때만 보스를 낸다(죽은 적도 0.6초 남아 있다). 일부러 적을 남겨 두면 보스가 안 나온다 | 규격 위반 아님. 봇 실측으로 끝까지 이어짐을 확인: 3184갱신(약 53초)에 clear, 점수 3800 = 웨이브 전원 1800 + 보스 2000, 남은 목숨 2 |
| 14 | gameover 도달 | 같은 사전 실측에서 x=300 에 가만히 서 있으면 2999갱신(약 50초)에 gameover(lives 0, 점수 0, 적 2마리 생존) | Node 시험 P2 의 근거 |
| 15 | CONTRACT 2.3 행 | 2.3 이 이미 보고함: 「필드별로 바꿀 수 있는 모듈」 2.3 행에 맞은 entity 의 `attack = null` 이 빠져 있다 | 3.1 과 무관. 규격 후속 변경 제안에만 다시 올린다 |

### 파일별 계약 (Build 가 이 서명과 뜻으로 만든다)

#### `src/game.js` — DOM 없이 Node 에서 불러온다

`config.js`, `world.js`, `player.js`, `enemies.js`, `combat.js` 만 import 한다. `render.js`·`audio.js` 는 import 하지 않는다(그리기·소리는 함수로 주입). `Math.random`, `Date`, `performance`, `window`, `document` 를 쓰지 않는다.

| 내보내기 | 서명 | 뜻 |
|---|---|---|
| `newGame()` | `() → world` | `createWorld()` 에 `player = createPlayer()` 를 채운 world. `status` 는 `'title'`. 부를 때마다 새 world·새 player·새 배열 |
| `stepGame(world, input, dt)` | `→ world` | 한 번의 갱신. **돌려준 world 를 다음 갱신에 쓴다**(대개 같은 객체, 새 게임일 때만 새 객체). 아래 「stepGame 규칙」 |
| `centerCamera(playerX)` | `→ number` | `Math.min(CAMERA_MAX_X, Math.max(0, playerX - SCREEN_WIDTH / 2))`. 반올림하지 않는다 |
| `pauseIfPlaying(world)` | `→ void` | `status === 'playing'` 이면 `'paused'` 로. 그 밖의 status 는 건드리지 않는다(탭을 벗어날 때 쓴다) |
| `MAX_CATCHUP_STEPS` | `5` | 한 화면 프레임에 따라잡는 최대 갱신 수 |
| `advanceClock(acc, elapsed)` | `→ { steps, acc }` | 고정 간격 시계(순수 함수). 아래 「advanceClock 규칙」 |
| `runFrame(state, elapsed, sample, onInput)` | `→ steps` | `state = { world, acc }` 를 제자리에서 갱신. `advanceClock` 으로 steps 를 구하고, 갱신마다 `input = sample()` → `onInput?.(input)` → `state.world = stepGame(state.world, input, DT)`. steps 가 0 이면 `sample` 을 부르지 않는다 |
| `presentFrame(world, draw, play)` | `→ void` | `draw(world)` → `play(world.events)` → `world.events.length = 0`. 이 순서가 규격 5·6·7 |

**stepGame 규칙** (이 순서로 판정한다. `input` 의 빠진 필드는 `false` 로 본다)

1. status 전환 표(아래)에 해당하면 전환만 하고 **그 갱신은 1~4 를 건너뛴 채** 돌려준다.
2. `status !== 'playing'` 이면 아무것도 바꾸지 않고 돌려준다(`time`·`cameraX`·entity·events 모두).
3. playing: `updatePlayer(world, input, dt)` → `updateEnemies(world, dt)` → `resolveCombat(world, dt)` → `world.cameraX = centerCamera(world.player.x)`(player 가 있을 때) → `world.time += dt`.
4. 3 의 중간에 combat 이 status 를 `clear`/`gameover` 로 바꿔도 그 갱신의 카메라·time 갱신은 끝까지 한다. 다음 갱신부터 2 에 걸린다.
5. `world.events` 를 비우거나 새 배열로 바꾸지 않는다. `dt` 는 검증 없이 모듈에 그대로 넘긴다.

**status 전환 표** (현재 status × 이번 갱신의 입력. 표에 없는 조합은 전환 없음)

| 현재 | 입력 | 결과 |
|---|---|---|
| `title` | `startPressed` | 같은 world 의 `status = 'playing'` (entity·배열은 그대로) |
| `playing` | `pausePressed` | `status = 'paused'` |
| `paused` | `pausePressed` | `status = 'playing'` |
| `clear` | `startPressed` | **새 world**: `newGame()` 에 `status = 'playing'`. 옛 world 는 바꾸지 않는다 |
| `gameover` | `startPressed` | 위와 같음 |

`title` 에서 P, `playing`·`paused` 에서 Enter, `clear`·`gameover` 에서 P, 그리고 모든 status 에서 방향·Z·X·Space·M 은 전환을 일으키지 않는다. 한 갱신에서 Enter 와 P 가 같이 와도 현재 status 에 해당하는 쪽만 적용되므로 우선순위가 필요 없다.

**advanceClock 규칙**

```
elapsed 가 유한한 수가 아니거나 음수면 0 으로 본다
total = acc + elapsed
owed  = floor(total / DT + 1e-9)            // 부동소수 오차 흡수. 1/60 의 정수배는 정확히 그 수로
steps = min(owed, MAX_CATCHUP_STEPS)
acc'  = max(0, total - owed * DT)            // 5회를 넘는 밀린 시간은 버리고, DT 보다 작은 나머지만 남긴다
```

반환 `acc` 는 항상 `[0, DT)`. 느린 환경에서는 게임이 느려질 뿐 한 프레임에 6회 이상 갱신하지 않으며, 다음 프레임에 밀린 시간이 몰려오지 않는다.

#### `src/input.js` — DOM 없이 Node 에서 불러온다

| 내보내기 | 뜻 |
|---|---|
| `KEY_MAP` | `event.code` → 동작 이름. 아래 표와 정확히 같다(동결) |
| `PREVENT_DEFAULT_CODES` | 브라우저 기본 동작(스크롤)을 막을 `event.code`: `ArrowLeft ArrowRight ArrowUp ArrowDown Space` (동결) |
| `emptyInput()` | 9개 필드가 모두 `false` 인 새 객체 |
| `createInput()` | `{ keyDown(code, repeat = false), keyUp(code), reset(), sample() }`. 인스턴스마다 독립(모듈 전역 상태 없음) |
| `handleKeyEvent(input, event)` | `event.type` 이 `keydown`/`keyup` 인 이벤트 모양 객체(`code`, `repeat`, `ctrlKey`, `metaKey`, `altKey`, `preventDefault()`)를 받아 위 메서드에 연결한다. 게임이 쓰는 키(또는 스크롤 키)면 `true` |

| `event.code` | 동작 | `sample()` 의 필드 | 종류 |
|---|---|---|---|
| `ArrowLeft` | left | `left` | 누르는 동안 true |
| `ArrowRight` | right | `right` | 누르는 동안 true |
| `ArrowDown` | down | `down` | 누르는 동안 true |
| `KeyZ` | punch | `punchPressed` | 누른 첫 갱신만 true |
| `KeyX` | kick | `kickPressed` | 〃 |
| `Space` | jump | `jumpPressed` | 〃 |
| `KeyP` | pause | `pausePressed` | 〃 |
| `Enter` | start | `startPressed` | 〃 |
| `KeyM` | mute | `mutePressed` | 〃 |

`sample()` 이 돌려주는 객체는 위 9개 필드만 가진다(규격 6개 + 확장 3개). 규칙:

- **Pressed 는 `sample()` 한 번에서만 true.** 눌린 키를 `pending` 에 모았다가 `sample()` 이 읽으면서 비운다. 갱신마다 `sample()` 을 한 번 부르므로 "한 갱신에서만 true"가 된다(따라잡기로 한 화면 프레임에 5회 갱신해도 첫 갱신만 true).
- **반복 무시.** `keyDown(code, true)`(자동 반복)는 아무 일도 안 한다. 반복 플래그가 없어도 이미 눌려 있는 코드의 `keyDown` 은 무시한다(물리 키 상태 `down` 집합으로 판정). `keyUp` 뒤의 `keyDown` 은 새로 누른 것이다.
- **짧게 눌러도 놓치지 않는다.** `keyDown`·`keyUp` 이 두 `sample()` 사이에 모두 일어나도 Pressed 는 한 번 true 다(`left`·`right`·`down` 은 그 사이 false 로 돌아가 있다).
- `reset()` 은 눌린 키와 `pending` 을 모두 비운다(창이 포커스를 잃을 때).
- `handleKeyEvent`: keydown 에서 `ctrlKey||metaKey||altKey` 이면 아무것도 하지 않고 `false`(브라우저 단축키 Cmd+Z, Cmd+P 등을 가로채지 않는다). 아니면 `PREVENT_DEFAULT_CODES` 에 있으면 `preventDefault()`(**자동 반복 keydown 에도** 호출 — 키를 누른 채 스크롤되면 안 된다), 그다음 `keyDown(code, event.repeat === true)`. keyup 은 수정키와 무관하게 `keyUp(code)` 만 하고 `preventDefault` 는 부르지 않는다. 모르는 코드·`code` 가 없는 이벤트는 던지지 않고 `false`.
- `event.key`·`event.keyCode` 는 쓰지 않는다. 한글 입력 상태에서도 `code` 는 물리 키(`KeyZ`)다.

#### `src/main.js` — 브라우저 전용 접착(Node 에서 불러오지 않는다)

- `document.getElementById('game')` 의 2D ctx 를 얻고 `ctx.imageSmoothingEnabled = false`. canvas 속성은 640×360 그대로(devicePixelRatio 로 키우지 않는다 — 확대는 CSS 가 한다).
- `state = { world: newGame(), acc: 0 }`, `keys = createInput()`, `muted = false`, `audioStarted = false`.
- `window` 의 `keydown`: `repeat` 가 아니면 `initAudio()`(첫 키 이후 모든 keydown 에서 멱등 호출, 처음 호출한 뒤 `audioStarted = true`) → `handleKeyEvent(keys, event)`. `keyup` → `handleKeyEvent`. `blur` → `keys.reset()`.
- `document` 의 `visibilitychange`: `document.hidden` 이면 `pauseIfPlaying(state.world)` 와 `keys.reset()`. hidden 이든 visible 이든 `lastTs = null`(복귀 때 큰 경과 시간이 들어오지 않게). 돌아와도 **자동 재개하지 않는다**(P 로 재개).
- rAF 루프: `elapsed = lastTs === null ? 0 : (ts - lastTs) / 1000` → `runFrame(state, elapsed, () => keys.sample(), (input) => { if (input.mutePressed) { muted = !muted; setMuted(muted) } })` → `presentFrame(state.world, (w) => drawWorld(ctx, w), playEvents)` → 다음 rAF. 갱신이 0회여도 마무리(그리기)는 매 프레임 한다.
- 시험 훅: `window.__game = Object.freeze({ snapshot })`. `snapshot()` 은 `{ world: structuredClone(state.world), audio: { started: audioStarted, muted }, steps, frames }` 를 돌려준다(`steps` = 지금까지의 `stepGame` 호출 수, `frames` = rAF 횟수). **읽기 전용**: 복제본만 내주고 게임 상태를 바꾸는 입구가 없다. 시험 때만 설치하지 않고 항상 설치한다(시험 대상과 배포 대상이 달라지지 않게).

#### `index.html`

- `<html lang="ko">`, `<meta charset="utf-8">`, `<title>아이언 너클</title>`, `<link rel="icon" href="data:,">`(파비콘 요청이 404 콘솔 오류가 되지 않게).
- `<canvas id="game" width="640" height="360">` 하나, `<script type="module" src="./src/main.js">` 하나. 외부 주소(`http://`, `https://`, `//`)는 없다.
- 스타일(인라인 `<style>`): `html, body { margin: 0; height: 100%; background: #000; overflow: hidden }`, `body { display: grid; place-items: center }`, `canvas { display: block; width: min(100vw, calc(100vh * 16 / 9)); height: auto; aspect-ratio: 16 / 9; image-rendering: pixelated; }`(보강으로 `image-rendering: crisp-edges` 를 앞뒤에 둘 수 있다). 창 안에서 비율을 유지하며 가장 크게, 보간 없이 확대된다. `overflow: hidden` 은 스크롤 방지의 보강일 뿐이고 실제 방지는 `preventDefault` 가 맡는다.

#### `scripts/serve.mjs` — `node:http`, `node:fs/promises`, `node:path`, `node:url` 만

| 내보내기 | 뜻 |
|---|---|
| `HOST` | `'127.0.0.1'`(바꿀 수 없다. `localhost`·`0.0.0.0` 이 아니다) |
| `DEFAULT_PORT` | `8080` |
| `resolvePort(env = process.env)` | `env.PORT` 가 없거나 빈 문자열이면 8080. `0~65535` 정수 문자열이면 그 수. 그 밖은 `RangeError` |
| `startServer({ port = DEFAULT_PORT, root = 저장소 루트 } = {})` | `Promise<http.Server>`. `HOST` 에서 listen 이 시작된 뒤 resolve, 실패(예: `EADDRINUSE`)하면 reject. `port: 0` 이면 빈 포트(`server.address().port`) |

직접 실행(`node scripts/serve.mjs`, `npm start`): `startServer({ port: resolvePort() })` 후 `아이언 너클: http://127.0.0.1:<포트>` 를 한 줄 출력. `EADDRINUSE` 이면 "포트가 사용 중이다. `PORT=8081 npm start` 로 다른 포트를 쓴다" 를 출력하고 종료 코드 1. 직접 실행인지는 `import.meta.url` 과 `process.argv[1]` 로 판정하므로 `import` 해도 서버가 켜지지 않는다.

**요청 처리 규칙**

- 메서드는 `GET`·`HEAD` 만. 그 밖은 `405` 와 `Allow: GET, HEAD`.
- URL 은 `new URL(req.url, 'http://127.0.0.1')` 로 풀고 경로를 `decodeURIComponent`(실패하면 `400`). 디코드한 경로에 `\`, NUL, `..` 조각이 있으면 `400` 또는 `404`(어느 쪽이든 200 은 아니다).
- 내보내는 것은 **허용 목록**뿐: `/` 와 `/index.html` → 루트의 `index.html`, `/src/<이름>.js`(이름은 `[A-Za-z0-9_-]+`, 하위 폴더 없음) → `root/src/<이름>.js`, `/favicon.ico` → `204`. 그 밖(`/.env`, `/.git/…`, `/package.json`, `/docs/…`, `/tests/…`, `/scripts/…`, `/tools/…`)은 `404`. 파일이 없어도 `404`. 쿼리 문자열은 무시한다(`/src/main.js?v=1` 은 200).
- 응답 헤더: `Content-Type`(html: `text/html; charset=utf-8`, js: `text/javascript; charset=utf-8` — 모듈 스크립트는 JS MIME 이어야 한다), `Content-Length`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`. `HEAD` 는 본문 없이 같은 헤더.
- 읽기 오류는 `500`(스택을 내보내지 않는다).

#### `scripts/smoke.mjs` — 아래 「브라우저 스모크」 절 참고

`node scripts/smoke.mjs [--full] [--chrome <경로>] [--shots <폴더>]`. 직접 실행했을 때만 돌고, `import` 하면 아무것도 실행하지 않는다(시험이 문법 오류를 잡을 수 있게 `main`, `findChrome` 을 내보낸다).

#### `package.json` 에 더하는 것

```json
"start": "node scripts/serve.mjs",
"smoke": "node scripts/smoke.mjs"
```

`test` 는 `node --test tests/` 그대로, `dependencies`·`devDependencies` 는 만들지 않는다.

#### `README.md`

「실행 방법」 절: `npm start` → 브라우저에서 `http://127.0.0.1:8080` 열기, 포트가 사용 중이면 `PORT=8081 npm start`, 종료는 Ctrl+C. 조작 표(방향키 이동·앉기, Z 펀치, X 킥, Space 점프, P 일시정지, Enter 시작·재시작, M 음소거). `npm test`(Node 20 이상)와 `npm run smoke`(Node 22 이상 + 설치된 Google Chrome, `--full` 은 약 2분)를 구분해 적는다. 폴더 구조에 `index.html`, `src/main.js`, `src/input.js`, `src/game.js`, `scripts/` 를 더한다.

## 테스트 전략

Build 는 시험을 먼저 쓰고 빨강을 확인한 뒤 구현한다. `node:test` + `node:assert/strict`, 시험 이름은 한국어(`N1 …` 같은 번호 접두어). 2.1~2.3 의 시험처럼 `createWorld`·`createEntity` 로 만든 장면을 쓰되, 이 작업의 시험은 **진짜 네 모듈을 이어 붙인 `stepGame`** 을 부른다(가짜 모듈 없음). `nextId()` 는 전역 증가라 시험에서 id 값을 단언하지 않는다. 시험 도우미 `run(world, frames, input)` 은 반드시 `world = stepGame(...)` 으로 반환값을 받는다(새 게임이 world 를 바꾸므로).

### tests/game.test.js (헤드리스, Node 20 이상)

**N. newGame**
- `N1` `newGame()` 은 title world 다: `status 'title'`, `player` 는 `kind 'player'`·x 80·y 300·hp 100·maxHp 100·state `idle`·attack `null`, `enemies`·`projectiles`·`events` 는 빈 배열, `score 0`, `lives 3`, `cameraX 0`, `time 0`, `bossSpawned false`.
- `N2` 두 번 부르면 world·player·배열 어느 것도 공유하지 않고 player.id 가 다르다.

**F. 프레임 순서** (CONTRACT 「프레임 순서」 — 모듈 호출을 가로채지 않고 **관찰 가능한 결과**로 순서를 고정한다)
- `F1` 1~4 건너뛰기: `title`·`paused`·`clear`·`gameover` 인 world(player·적·투사체·events 를 채움)에 오른쪽+Z+Space 입력으로 60갱신 → `structuredClone` 과 `deepEqual`(time·cameraX·player.x·events 포함 불변). paused 에서 `updatePlayer` 가 불리지 않음이 여기서 잡힌다.
- `F2` 1 → 3: player x=200, grunt x=236(facing -1, 웨이브 기준 300 미만). Z 를 첫 갱신에 누르고 매 갱신 `events` 를 비우며 관찰 — `player.attack.active` 가 처음 true 가 되는 **같은 갱신**의 `events` 에 `hit` 이 있다(사전 실측: 4번째 갱신). 판정이 한 갱신 늦으면(순서 뒤바뀜) 실패.
- `F3` 2 → 3: player x=200, grunt x=230(거리 30). 적의 `attack.active` 가 처음 true 가 되는 갱신에 `playerHurt` 가 있다(사전 실측: 25번째 갱신, hp 92).
- `F4` 1 → 2: player x=299, 오른쪽 입력 1갱신 → 같은 갱신에 웨이브(grunt 2)가 등장. 직전 갱신(입력 없이 x=299)에는 없다.
- `F5` 2 → 4: player x=799, `cameraX = 479` 를 직접 넣고 오른쪽 1갱신 → 첫 등장 적의 x 가 `479 + 680`(직전 cameraX 기준)이지 새 카메라 기준이 아니다.
- `F6` 1·3 → 4: player x=1000, 오른쪽 1갱신 → `cameraX` 가 **갱신 뒤** player.x − 320 과 같다(1e-9 이내).
- `F7` `time`: playing 갱신마다 `+dt`, 그 밖의 status·전환 갱신에서는 불변. N 갱신 뒤 `N·DT`(1e-9 이내).
- `F8` `stepGame` 은 `events` 를 비우지 않는다: 펀치 후 3갱신 동안 `punch`·`hit` 이 누적되고 `world.events` 배열 객체가 그대로다.
- `F9` `presentFrame` 순서: 가짜 `draw`·`play` 가 호출 순서를 기록 → `draw`, `play` 순. `draw` 시점과 `play` 시점에 `events` 에 내용이 있고, 호출이 끝나면 `world.events.length === 0`. `play` 에 넘긴 배열이 비우기 전의 것이다.
- `F10` combat 이 `clear` 로 바꾼 그 갱신에도 카메라·time 이 갱신되고, 다음 갱신은 아무것도 바꾸지 않는다(보스 hp 1 장면).
- `F11` `dt` 를 `2 * DT` 로 주면 `time` 이 `2 * DT` 늘어난다(`dt` 를 고정값으로 쓰지 않는다).

**S. status 전환과 새 게임**
- `S1` title: Enter → playing(**같은 world 객체**, status 외 필드 그대로). 같은 갱신에 오른쪽도 눌렀어도 player.x 불변(전환 갱신은 1~4 건너뜀). title 에서 P·Z·X·Space·M·방향은 전환 없음.
- `S2` playing 에서 P → paused, paused 에서 P → playing(같은 world). 전환 갱신에 오른쪽을 같이 눌러도 player.x 불변, 전환 다음 갱신부터 움직인다.
- `S3` paused 에서 Enter·Z·방향·Space 는 효과 없음(120갱신 world 불변). playing 에서 Enter 는 효과 없음(전환·초기화 없이 정상 갱신).
- `S4` 전환 표 전수: 5 status × {Enter, P, 둘 다, 없음} 의 다음 status 가 「status 전환 표」와 같다(표 기반 반복).
- `S5` clear + Enter → **새 world**(`!==` 옛 world), `status 'playing'`, `score 0`, `lives 3`, `enemies`·`projectiles`·`events` 빈 배열, `bossSpawned false`, `cameraX 0`, `time 0`, player 는 새로 만든 시작 상태(x 80, hp 100, state `idle`, attack `null`, 옛 player 와 다른 id). 출발 world 는 일부러 더럽혀 둔다(score 1200, lives 1, bossSpawned true, 적 3, 투사체 1, cameraX 900, time 33, events 2). 옛 world 는 그대로(`status 'clear'`, score 1200).
- `S6` gameover + Enter → 위와 같다. 두 status 에서 P·Z·방향·M 은 효과 없음. Enter 는 한 번만 먹는다(다음 갱신은 일반 playing 갱신).
- `S7` **웨이브 재등장**: 한 게임에서 player.x 를 300 이상으로 올려 웨이브를 발동시킨 뒤 gameover 로 만들고 Enter → 새 게임에서 x ≥ 300 에 서면 grunt 2마리가 **다시** 나온다(2.2 의 world 별 기록 함정, 제자리 초기화 변이를 잡는다).
- `S8` `pauseIfPlaying`: playing → paused. title·paused·clear·gameover 는 그대로.

**C. 카메라**
- `C1` `centerCamera` 표: 0→0, 100→0, 320→0, 321→1, 1000→680, 2880→2560, 2881→2560, 3186→2560(정확한 값, 반올림 없음 — 예: 1000.4 → 680.4).
- `C2` `stepGame` 뒤 `cameraX === centerCamera(player.x)`: 왼쪽 끝(x 14), 중앙(x 1000), 오른쪽 끝(x 3186) 각각.
- `C3` 어느 위치에서도 `0 ≤ player.x − cameraX ≤ 640`(플레이어가 화면 밖으로 나가지 않는다): x 를 14~3186 에서 훑는다.
- `C4` `world.player` 가 `null` 이면 던지지 않고 `cameraX` 불변.

**I. 입력** (`src/input.js`)
- `I1` `KEY_MAP` 이 표의 9개와 정확히 같고(키·값 `deepEqual`) 동결이다. `PREVENT_DEFAULT_CODES` 는 정확히 5개.
- `I2` `event.code` 로만 판정: `{ code: 'KeyZ', key: 'ㅋ' }`, `{ code: 'KeyZ', key: 'z' }`, `{ code: 'KeyZ', key: 'Z' }` 모두 punch. `{ code: 'KeyA', key: 'z' }` 는 무반응. `code` 가 없거나 모르는 코드는 던지지 않는다.
- `I3` `left`·`right`·`down` 은 누르는 동안 true, 떼면 false, Pressed 를 만들지 않는다.
- `I4` Pressed 6종(jump·punch·kick·start·pause·mute)은 `sample()` 첫 호출에서 true, 둘째에서 false. 키를 계속 눌러도(`repeat: true` keydown, `repeat` 없는 중복 keydown) 다시 true 가 되지 않는다. 뗐다 다시 누르면 true.
- `I5` 두 `sample()` 사이에 눌렀다 뗀 키는 Pressed 가 한 번 true 이고 `left` 같은 hold 필드는 false.
- `I6` `reset()` 뒤 `sample()` 은 전부 false 이고 눌려 있던 키의 keyup 은 무해하다.
- `I7` `sample()` 은 정확히 9개 필드(`left right down jumpPressed punchPressed kickPressed startPressed pausePressed mutePressed`)·모두 boolean·호출마다 새 객체. `emptyInput()` 도 같은 모양.
- `I8` `preventDefault`: keydown `ArrowLeft/Right/Up/Down/Space` 에서 호출(`repeat: true` 포함). `KeyZ·KeyX·KeyP·KeyM·Enter·KeyA·Tab·F5·Escape` 에서는 호출하지 않는다. keyup 에서는 어떤 키도 호출하지 않는다.
- `I9` 수정키: `ctrlKey`·`metaKey`·`altKey` 가 있는 keydown 은 입력으로도 치지 않고 `preventDefault` 도 부르지 않는다(Cmd+Z, Ctrl+Space, Alt+ArrowLeft). `shiftKey` 는 상관없이 처리. keyup 은 수정키와 무관하게 키를 뗀 것으로 처리(수정키를 누른 채 뗀 ArrowLeft 가 눌린 채로 남지 않는다).
- `I10` `createInput()` 인스턴스는 서로 독립이다.
- `I11` 연결: 진짜 `createInput`+`handleKeyEvent` 로 title 에서 Enter keydown → `runFrame` → playing. Z keydown → `events` 에 `punch` 정확히 1개. Space → `jump` 1개. 같은 키를 누른 채 5갱신 따라잡아도 1개.

**L. 고정 간격 시계** (`advanceClock`, `runFrame` — 순수·결정적)
- `L1` 표: `(0, DT)`→steps 1, `(0, DT * 0.999)`→0, `(0, 3 * DT)`→3, `(0, 5 * DT)`→5, `(0, 6 * DT)`→5, `(0, 10)`→5, `(0, 0)`→0. 반환 `acc` 는 항상 `[0, DT)`.
- `L2` 나머지 누적: `0.4·DT` 를 세 번 → steps `[0, 0, 1]`, 마지막 `acc` 가 `0.2·DT`(1e-9 이내).
- `L3` 5회 제한과 밀린 시간 버림: `advanceClock(0, 1)` 이 5 이고 `acc < DT`, 이어서 `advanceClock(acc, DT)` 가 정확히 1(밀린 시간이 다음 프레임에 몰려오지 않는다).
- `L4` 비정상 `elapsed`(`NaN`, `-1`, `Infinity`, `undefined`)는 0 으로 취급: steps 0, `acc` 유한·`[0, DT)`.
- `L5` 드리프트 없음: 60초를 60Hz(16.667ms)·120Hz·144Hz·불규칙(10~25ms 번갈아) 경과 시간으로 쪼개 합산하면 총 steps 가 `3600 ± 2`.
- `L6` 느린 환경: 10fps(경과 0.1초)로 100프레임 → 프레임마다 정확히 5회, 합계 500(6000 이 아니다).
- `L7` `runFrame`: steps 0 이면 `sample` 을 부르지 않는다. steps n 이면 정확히 n번 부르고 `onInput` 도 n번. 따라잡기 5회 동안 `sample` 이 첫 호출에서만 `jumpPressed: true` 를 주면 `jump` 이벤트가 1개. 새 게임이 일어나면 `state.world` 가 새 객체로 바뀐다. `state.acc` 가 갱신된다.
- `L8` `MAX_CATCHUP_STEPS === 5`, `config.js` 의 `DT === 1 / 60`.

**H. 60초(3600회) 헤드리스 실행** — spec 수용 기준
- `H1` `newGame()` → title → Enter → 스크립트 입력(오른쪽 걷기, 20갱신마다 Z, 45갱신마다 X, 90갱신마다 Space, 600~660갱신 사이 앉기)으로 `stepGame` 을 **정확히 3600번** 호출. 던지지 않는다. **매 갱신** `assertSane(world)`: `status ∈ STATUSES`, 모든 좌표·속도·hp·score·lives·time·cameraX 가 유한수, `0 ≤ cameraX ≤ 2560`, `14 ≤ player.x ≤ 3186`, `0 ≤ player.hp ≤ maxHp`, `0 ≤ lives ≤ 3`, `score ≥ 0`, 모든 entity 의 `y ≤ GROUND_Y`(1e-9 여유), 적 id 가 서로 다르다. 스크립트는 중간에 gameover·clear 로 끝나도 좋다(3600번은 채운다).
- `H2` 같은 스크립트를 두 번 돌려 최종 `status·score·lives·time·player.x·player.hp·enemies.length` 가 같다(난수·시계 없음).
- `H3` 의미 있는 실행 가드(빈 실행으로 통과하지 못하게): playing 갱신이 1회 이상, 적이 한 번 이상 존재, `punch`·`jump` 이벤트가 한 번 이상 나왔고 `time ≈ playing 갱신 수 × DT`. Build 가 스크립트를 정한 뒤 실제 값을 보고 가드를 확정한다.

**P. 끝에서 끝까지 흐름 (브라우저 없이 clear 경로 확인)**
- `P1` **봇이 title 에서 clear 까지**: 속임 없이 입력만 만든다(world 를 직접 고치지 않는다). 봇(`world → input` 순수 함수): 살아 있는 적 중 가장 가까운 것을 고르고, 없으면 오른쪽. 거리 > 40 이면 그쪽으로 이동, facing 이 안 맞으면 그쪽으로 한 걸음, 맞으면 15갱신마다 `punchPressed`. 첫 갱신에 `startPressed`. **사전 실측(같은 순서, 같은 봇): 3184갱신(53.1초)에 clear, 점수 3800, 남은 목숨 2, 생존 hp 70.** 단언은 균형 수치에 기대지 않게 쓴다: ≤ 20000갱신 안에 `status 'clear'`, `score === Σ(WAVES 의 grunt×SCORE.grunt + thrower×SCORE.thrower) + SCORE.boss`(`WAVES`·`SCORE` 를 import 해 계산 — 모든 적이 죽어야 보스가 나오므로 전원 처치의 증거), 도중 모은 `events` 에 `bossSpawn` 1개·`clear` 1개·`enemyDown` 이 `ΣWAVES + 1` 개, `lives ≥ 1`. 이어서 Enter → 새 게임(S5 와 같은 초기 상태).
- `P2` **gameover 와 재시작**: 시작 뒤 `player.x = 300` 으로 두고(장면 설치) 무입력으로 둔다 → ≤ 6000갱신 안에 `gameover`(사전 실측 2999갱신), `lives 0`, `gameover` 이벤트 1개. 점수를 일부러 1200 으로 올려 둔 변형도 한 번(재시작 뒤 0 확인). Enter → 새 게임: `score 0`, `lives 3`, `enemies` 비어 있음, 이후 x ≥ 300 에서 적 등장(S7).

**W. 정적 연결** (파일 내용 검사. 브라우저가 아니므로 약한 시험이다 — 실제 동작은 스모크가 본다)
- `W1` `index.html`: `lang="ko"`, `<canvas id="game" width="640" height="360">` 하나, `<script type="module" src="./src/main.js">` 하나, `<link rel="icon" href="data:,">`, `image-rendering: pixelated`, `aspect-ratio`, `min(100vw`.
- `W2` `src/main.js` 소스: `./game.js`·`./input.js`·`./render.js`·`./audio.js`·`./config.js` 를 import, `keydown`·`keyup`·`blur`·`visibilitychange`·`requestAnimationFrame` 를 사용, `initAudio`·`setMuted`·`pauseIfPlaying`·`runFrame`·`presentFrame`·`imageSmoothingEnabled`·`__game` 이 있다. `event.key`·`keyCode`·`Math.random`·`Date.now`·`fetch(` 가 없다. (소스 문자열 검사이므로 주석에도 이 문자열을 쓰지 않는다.)
- `W3` `index.html` 과 `main.js`·`game.js`·`input.js` 의 상대 import 대상 파일이 모두 존재한다.
- `W4` `src/game.js`·`src/input.js`: Node 에서 불러와지고(`await import`), 소스에 `window`·`document`·`Math.random`·`Date`·`performance`·`requestAnimationFrame` 가 없다(주석 포함 문자열 검사).
- `W5` `package.json`: `scripts.start === 'node scripts/serve.mjs'`, `scripts.smoke` 존재, `scripts.test === 'node --test tests/'`(그대로), `dependencies`·`devDependencies` 없음. `README.md` 에 `npm start` 와 `127.0.0.1:8080`.
- `W6` `index.html`·`src/main.js`·`src/game.js`·`src/input.js` 에 `http://`·`https://`·`//` 시작 `src`/`href`·`XMLHttpRequest`·`WebSocket`·`@import` 가 없다(외부 요청 없음).

### tests/serve.test.js (헤드리스, Node 20 이상, 임시 포트)

시험마다 `startServer({ port: 0 })` 로 띄우고 끝에 닫는다(포트 8080 에 기대지 않는다). 경로 탈출 시험은 `fetch` 가 `..` 를 정규화해 버리므로 `node:http` 의 `request({ path })` 로 **원시 경로**를 보낸다. 비밀 파일 시험은 실제 `.env` 를 읽지 않고 임시 폴더에 비밀 문자열이 든 파일을 만들어 `root` 로 넘겨 쓴다.

- `SV1` 주소가 `127.0.0.1` 이고 `port: 0` 이면 빈 포트가 잡힌다.
- `SV2` `HOST === '127.0.0.1'`, `DEFAULT_PORT === 8080`, `resolvePort` 표: 없음·빈 문자열→8080, `'8081'`→8081, `'0'`→0, `'abc'`·`'-1'`·`'70000'`·`'80.5'`→`RangeError`.
- `SV3` `/`·`/index.html` → 200, `text/html; charset=utf-8`, 본문이 `index.html` 파일과 같다, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`.
- `SV4` `src/` 의 모든 `*.js`(실제 목록을 읽어 반복) → 200, `text/javascript; charset=utf-8`, 본문이 파일과 같다.
- `SV5` 쿼리 문자열 무시(`/src/main.js?v=1` 200). `HEAD` 는 같은 헤더(`Content-Length` 포함)에 본문 없음.
- `SV6` 허용 밖은 404: `/.env`, `/.git/config`, `/package.json`, `/README.md`, `/docs/CONTRACT.md`, `/tests/game.test.js`, `/scripts/serve.mjs`, `/tools/preview.html`, `/src/`, `/src/없는파일.js`, `/src/하위/x.js`.
- `SV7` 경로 탈출이 막힌다(상태가 200 이 아니고 본문에 비밀 문자열이 없다): `/src/../.env`, `/src/%2e%2e/.env`, `/%2e%2e/%2e%2e/etc/passwd`, `/src/..%2f.env`, `/src/..%5c.env`, `/src/main.js%00`, `/src/%ZZ`.
- `SV8` `POST`·`PUT`·`DELETE` → 405 와 `Allow: GET, HEAD`.
- `SV9` `/favicon.ico` → 204.
- `SV10` 이미 쓰는 포트에 `startServer` 하면 `EADDRINUSE` 로 reject.
- `SV11` CLI: `PORT=0 node scripts/serve.mjs` 를 자식 프로세스로 띄워 첫 출력 줄의 `http://127.0.0.1:<포트>` 로 `GET /` 가 200. 끝나면 종료시킨다. `PORT=abc` 는 0 이 아닌 종료 코드.
- `SV12` `scripts/serve.mjs`·`scripts/smoke.mjs` 의 `import` 가 `node:` 내장과 상대 경로뿐이다(외부 패키지 없음). `smoke.mjs` 를 `import` 해도 Chrome 이 뜨지 않고 `main`·`findChrome` 이 함수로 내보내진다(문법 오류·부작용 방지).

### 브라우저 스모크 — `npm run smoke` (`scripts/smoke.mjs`)

**왜 `npm test` 안에 넣지 않고 따로 두는가**

1. `npm test` 는 Chrome 이 없는 기계(리뷰어, CI, 다른 팀원)에서도 같은 결과여야 한다. 스모크는 설치된 Chrome 과 Node 22 이상(전역 `WebSocket`)이 필요하다. `engines` 는 Node 20 이상이다.
2. 실시간이다. rAF 60fps 로 몇 초씩 기다려야 하는 시나리오가 많아 기본 약 30초, `--full` 약 2분이다. 단위 시험 전체가 0.2초 안에 끝나는 `npm test` 에 섞으면 게이트(기준선 대비 신규 실패 0, 총수 미감소)가 Chrome 기동 지연·실시간 지터에 흔들린다.
3. 부작용이 있다. 프로세스(Chrome)를 띄우고 `docs/tasks/3.1/screens/*.png` 를 쓴다. 시험이 작업 트리를 더럽히면 안 된다.
4. 환경이 없을 때 "통과"로 둔갑하지 않게 한다: Chrome·`WebSocket` 이 없으면 종료 코드 2 와 `미확인(환경 없음: …)` 을 출력한다. `npm test` 안의 skip 은 초록으로 보여 미확인이 가려진다.

이것은 `dev-discipline.md`(「러너를 늘리지 않는다 — 브라우저 시험도 기준선과 같은 테스트 명령 하나」, 기본값 playwright)에서 의도적으로 이탈한 것이다. 이유: 이 저장소의 1.1 규격이 런타임 외부 라이브러리·빌드 도구 금지이고 `package.json` 에 의존성이 하나도 없다(프로젝트 규격이 이긴다). 보완: ① 결정적으로 가능한 것은 모두 `tests/` 의 Node 시험으로 내리고 ② Verify 가 `npm run smoke -- --full` 을 직접 실행해 결과를 기록하며 ③ 스크린샷을 커밋해 승인자가 눈으로 보게 한다.

**사전 실측으로 확인한 사실** (Build 가 다시 알아내느라 시간을 쓰지 않게)

- Chrome 159 (`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`), `--headless=new --remote-debugging-port=0 --user-data-dir=<임시> --no-first-run --no-default-browser-check`. 표준 오류에 `DevTools listening on ws://127.0.0.1:<포트>/devtools/browser/<id>` 가 나온다. 이 줄을 파싱해 **브라우저 수준 WebSocket** 하나에 연결하고 `Target.createTarget` → `Target.attachToTarget { flatten: true }` 로 얻은 `sessionId` 를 모든 명령에 붙인다.
- `Input.dispatchKeyEvent { type: 'rawKeyDown', code, key, windowsVirtualKeyCode }` 다음 `{ type: 'keyUp', … }`. 페이지가 받는 `event.code` 가 지정한 값이고 `isTrusted === true` 다. `key: 'ㅋ', code: 'KeyZ'` 도 그대로 전달된다. `Space`·`ArrowDown` 의 `defaultPrevented` 가 true(핸들러가 막은 경우)로 보인다. 가상 키 코드: ←37 ↑38 →39 ↓40, Space 32, Enter 13, Z 90, X 88, P 80, M 77.
- `AudioContext` 는 키를 누르기 전 `suspended`, CDP 키 뒤 `running`(`--mute-audio` 를 줘도 같다. `--autoplay-policy` 는 주지 않는다 — 실제 자동재생 정책 아래서 확인한다).
- 두 번째 탭을 `Target.createTarget` 한 뒤 `Target.activateTarget` 하면 첫 탭의 `document.visibilityState` 가 실제로 `hidden` 이 되고 `visibilitychange` 가 오며, 다시 활성화하면 `visible` 이 된다(합성 이벤트가 아니라 진짜 전환).
- `Emulation.setDeviceMetricsOverride { width, height, deviceScaleFactor: 1, mobile: false }` 로 창 크기를 바꾼다. `Page.captureScreenshot { format: 'png' }` 은 base64.
- 정리: `child.kill()` 직후 임시 `--user-data-dir` 을 지우면 `ENOTEMPTY` 가 난다. 자식의 `exit` 를 기다린 뒤 `rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })` 로 지운다. 정상·실패·SIGINT 모두 같은 정리 경로(`try/finally`)를 탄다. 전체 제한 시간(기본 5분)을 두고 넘으면 정리 후 실패.

**수집과 판정**: 페이지를 열기 전에 `Runtime.enable`, `Log.enable`, `Network.enable`, `Page.enable` 을 켜고 끝까지 모은다. **실패**로 센다: `Runtime.exceptionThrown`, `console.error`(`Runtime.consoleAPICalled` type `error`), `Log.entryAdded` level `error`(404 같은 자원 오류 포함), 응답 상태 ≥ 400, `Network.loadingFailed`, 서버(`127.0.0.1:<포트>`)·`data:` 가 아닌 곳으로 간 요청(외부 요청). **경고**는 출력만 하되 `AudioContext` 가 들어간 경고는 실패(자동재생 위반).

**시나리오** (결과는 줄마다 `PASS`/`FAIL`/`미확인(사유)`. 임계값은 CDP 지연·실시간 지터를 감안해 넉넉하게 잡는다. 게임 상태는 `window.__game.snapshot()` 만 읽는다. 상태 대기는 페이지 안에서 rAF 로 폴링하는 `Runtime.evaluate { awaitPromise: true }` 로 한다)

| ID | 시나리오 | 판정 | 화면 |
|---|---|---|---|
| M1 | 로드 | 수집 오류 0(최종 판정은 M12). `snapshot().world.status === 'title'`, `audio.started === false`(키 전에 소리를 시작하지 않는다), canvas 속성 640×360 | `01-title.png` |
| M2 | 시작과 고정 간격 | Enter → `status 'playing'`, `audio.started === true`, `AudioContext` 경고 없음. 2초 동안 `steps` 증가량이 100~130(60Hz 고정 간격), `frames` 는 증가 | `02-playing.png` |
| M3 | 이동·카메라·점프·앉기 | → 를 1초 누르면 `player.x` 가 +60~+220, facing 1. 계속 눌러 `x > 320` 이 되면 같은 snapshot 안에서 `cameraX === min(2560, max(0, x − 320))`(1e-6 이내). Space → `state 'jump'` 이고 `y < 300` 이다가 착지. ↓ 누르는 동안 `state 'crouch'` | `03-camera.png` |
| M4 | 공격과 한글 입력 | Z → `state 'punch'`, X → `kick`. `key: 'ㅋ', code: 'KeyZ'` 도 punch | — |
| M5 | 적 등장·처치 | `x ≥ 300` 에서 적 2마리 이상 등장. 제자리에서 250ms 마다 Z 를 눌러 25초 안에 `score ≥ 100`(적 처치) | `04-enemies.png` |
| M6 | 일시정지 | P → `paused`. 0.5초 사이 `time`·`player.x`·적 x 가 같다. P → `playing` 이고 `time` 이 다시 늘어난다 | `05-paused.png` |
| M7 | 탭 벗어남 | 두 번째 탭 활성화 → 첫 탭 `visibilityState 'hidden'` 이고 `status 'paused'`. 돌아와도 `paused` 유지(자동 재개 없음), P 로 재개. 실제 전환이 안 일어나면 합성 `visibilitychange` 로 바꿔 시험하고 `부분 확인(합성 이벤트)` 으로 표시 | — |
| M8 | 음소거 | M → `audio.muted === true`, 한 번 더 → `false` | — |
| M9 | 스크롤 방지 | 스모크가 페이지에 프로브 리스너(`window` 버블 단계, `main.js` 뒤에 등록)를 심어 `defaultPrevented` 를 기록: ←→↑↓·Space 는 true, Z·Enter·P·M 은 false. `scrollX/scrollY` 는 0 | — |
| M10 | 화면 맞춤 | 1000×500 과 500×800 에서 canvas 의 `getBoundingClientRect()` 가 가로세로비 16:9(±0.5%)이고 뷰포트 안이며, 속성은 여전히 640×360, `getComputedStyle().imageRendering` 이 `pixelated`(또는 `crisp-edges`). 끝나면 1280×720 으로 복귀 | `06-wide.png`, `07-narrow.png` |
| M11 | `--full` 만: 게임오버·재시작 | 새 페이지 → Enter → 오른쪽으로 `x ≈ 310` → 멈춰서 Z 연타로 `score ≥ 100` 을 만든 뒤 입력을 멈추고 `gameover` 를 최대 150초 기다린다(남은 적이 없으면 오른쪽으로 걸어 다음 웨이브를 부른다). `status 'gameover'`·`lives 0` → Enter → `status 'playing'`, `score 0`, `lives 3`, `player.hp 100`, `player.x 80`, `enemies` 비어 있음, `bossSpawned false`, `cameraX 0`. 오른쪽으로 `x > 300` → 적 2마리 이상 **다시** 등장 | `08-gameover.png`, `09-restart.png`, `10-wave-again.png` |
| M12 | 최종 | 위에서 모은 오류·예외·실패 요청·외부 요청·`AudioContext` 경고 0. 스크린샷 파일이 실제로 PNG 시그니처로 저장됨 | — |

`findChrome()` 의 탐색 순서: `--chrome <경로>`, 환경 변수 `CHROME_PATH`, `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`, 그다음 `google-chrome`·`google-chrome-stable`·`chromium` 같은 일반 경로. 찾지 못하면 종료 코드 2.

시나리오 사이에 실플레이 중 플레이어가 죽어 `status` 가 `gameover` 가 되어 있으면(M5 이후 남은 적에게) Enter 로 새 게임을 시작하고 이어간다. 그 사실도 출력에 남긴다(M11 의 검증과 섞이지 않게 `--full` 이 아닐 때만).

종료 코드: 0 = 실행한 항목 모두 통과, 1 = 하나라도 실패, 2 = 환경 없음(Chrome 또는 전역 `WebSocket` 없음). `미확인` 은 실패가 아니고 출력에 남는다. 서버는 `import { startServer } from './serve.mjs'` 로 같은 프로세스에서 `port: 0` 으로 띄운다(포트 8080 에 기대지 않는다).

**스모크 넷(dev-discipline) 적용**: 이 작업의 화면은 메뉴·목록·등록·서버 오류 화면이 없는 게임 한 장이라 네 항목 모두 원 문구로는 해당 없음이다. 같은 취지의 대응: ① 메뉴 이동 → 해당 없음(대신 M1: 주소를 열면 title 이 뜬다) ② 목록·빈 상태 → 해당 없음(서버 데이터 없음) ③ 등록·수정 한 번 → 해당 없음(대신 M2~M5: 키 조작 한 번이 화면 상태에 반영) ④ 서버 오류 → 해당 없음(API 없음, 대신 SV6~SV8 의 404·405 와 M12 의 콘솔 오류 0).

**스모크가 확인하는 것과 미확인으로 남는 것**

| 확인 | 미확인(사유) |
|---|---|
| 콘솔·예외·네트워크 오류 0, 외부 요청 0 | 브라우저에서 **보스 처치·clear 까지의 실플레이**: 사람 없이 실시간으로 약 1분 전투를 맞추는 봇을 CDP 로 돌리면 지연에 따라 흔들린다. 대신 Node 시험 `P1` 이 같은 모듈로 title→clear 를 결정적으로 확인하고, clear 화면 그리기는 2.4 의 `R11` 과 `tools/preview.html` 이 맡는다 |
| 키 배선(Enter·방향·Z·X·Space·P·M), 스크롤 방지, 한글 키 값 | 실제 한글 IME 조합 중의 입력(CDP 는 `key` 값을 한글로 흉내만 낸다. `event.code` 사용은 `I2`·`W2` 로 확인) |
| 카메라 추종·고정 간격(2초 내 steps), 일시정지, 탭 전환, 음소거, 첫 키 뒤 소리 시작 | 소리가 실제로 들리는지(상태만 본다: `running`·`muted`) |
| 화면 맞춤·보간 없는 확대, 적 등장·처치, `--full`: 게임오버·재시작 초기화 | Chrome 외 브라우저, 고주사율 모니터 실기, 모바일(범위 밖) |

`npm start` 로 **기본 포트 8080** 을 실제로 여는 것은 스모크가 아니라 Verify 가 직접 한다: `npm start &` → `curl -i http://127.0.0.1:8080/` 가 200 → 종료. 8080 을 다른 프로그램이 쓰고 있으면 그 사실을 적고 `미확인` 으로 보고한다.

### 변이 검증 지침

「불변 규칙」 항목마다 일부러 틀린 구현을 넣어 빨강이 나는지 본다. 위 표의 「잡는 시험」 열이 기준이다. Verify 는 전체 스위트(`npm test`)로 확인한다. `main.js`·`index.html` 의 변이는 Node 시험(`W1`~`W2`)과 스모크가 나눠 잡는다 — 스모크가 없으면 못 잡는 변이(예: `visibilitychange` 핸들러 제거, `initAudio` 호출 위치)는 "스모크에서만 잡힘"으로 보고한다. 못 잡는 변이는 숨기지 않고 보고한다.

## 수용 기준 매핑

| spec 수용 기준 | 검증 | 상태 |
|---|---|---|
| `npm start` 뒤 http://127.0.0.1:8080 에서 게임이 열리고 콘솔 오류가 없다 | 서버: `SV1`~`SV11`(주소 127.0.0.1, 기본 포트 8080, `index.html`·`src/*.js` 제공, JS MIME). 정적 배선: `W1`~`W3`, `W5`. 브라우저: 스모크 `M1`·`M12`(콘솔·예외·네트워크 오류 0, title 화면 스크린샷). 기본 포트: Verify 의 `npm start` + `curl` 수동 확인 | 스모크·수동 확인 뒤 보고. 실행 못 하면 **미확인** |
| 시작, 이동, 공격, 적 처치, 보스 처치, clear까지 이어진다 | Node: `P1`(title→Enter→이동→공격→적 처치→보스 등장→보스 처치→clear, 점수 공식), `S1`, `F2`·`F3`·`F4`, `I11`. 브라우저: `M2`~`M5`(시작·이동·카메라·공격·적 등장·적 처치) | 시작~적 처치는 Node+브라우저 확인. **보스 처치·clear 의 브라우저 실플레이는 미확인**(Node `P1` 로 대체, 사유는 위 표) |
| 게임오버와 재시작 뒤 점수, 목숨, 적 등장이 초기화된다 | Node: `S5`·`S6`(clear·gameover 모두), `S7`(웨이브 재등장), `P2`(실제 gameover 흐름). 브라우저: `M11`(`--full`) | Node 확인. 브라우저는 `--full` 을 돌렸을 때만 확인, 안 돌리면 **미확인** |
| 화면 없이 `stepGame` 을 60초 분량(3600회) 실행하는 테스트가 오류 없이 끝난다 | `H1`(정확히 3600회, 매 갱신 불변식), `H2`(결정성), `H3`(빈 실행 방지) | Node 확인 |
| 모든 모듈의 테스트를 포함해 `npm test` 가 통과한다 | `npm test` 를 실제로 실행: 기준선 176개·실패 0 대비 신규 실패 0, 총수는 176 + 신규(약 70) 이상 | Verify 에서 확인 |

spec 「기능」 각 줄의 대응(빠짐 확인용)

| spec 기능 | 시험 |
|---|---|
| 프레임 순서, 1/60초 고정 간격, 최대 5회 따라잡기 | `F1`~`F11`, `L1`~`L8`, 브라우저 `M2` |
| 조작 키 7종(방향키 이동·앉기, Z, X, Space, P, Enter, M)과 `event.code` | `I1`~`I4`, `I11`, 브라우저 `M3`~`M9` |
| 방향키·Space 스크롤 방지 | `I8`, `I9`, 브라우저 `M9` |
| Pressed 한 갱신만 true, 키를 계속 눌러도 반복 없음 | `I3`~`I6`, `L7`, `I11` |
| title → playing ⇄ paused, clear/gameover 에서 Enter 새 게임 | `S1`~`S8`, 브라우저 `M2`·`M6`·`M11` |
| 카메라 플레이어 중앙, 0~2560 | `C1`~`C4`, `F6`, 브라우저 `M3` |
| 비율 유지 맞춤, 도트 흐려지지 않음 | `W1`, 브라우저 `M10`(스크린샷으로 눈 확인 — 서브픽셀 번짐은 결정 11) |
| 탭을 벗어나면 일시정지 | `S8`(`pauseIfPlaying`), `W2`, 브라우저 `M7` |
| 소리는 첫 키 입력 뒤 시작 | `W2`, 브라우저 `M1`(키 전 `started false`)·`M2`(키 뒤 true)·`M8` |
| 2.1~2.4 최소 수정, 수정 파일·이유 보고 | 이 문서 「수정 없음」, Verify 의 `git diff` |
| `scripts/serve.mjs`, `npm start`, README | `SV1`~`SV12`, `W5` |

## 불변 규칙

이 작업에서 바꾸면 안 되는 정의·경계·계산식이다. Build·Verify 는 항목마다 「변이」를 실제로 넣어 보고 「잡는 시험」이 빨강이 나는지 확인한다. 안 깨지는 변이는 시험을 늘려 덮고, 못 덮으면 보고한다.

| # | 불변 규칙 | 변이(일부러 넣는 틀린 구현) | 잡는 시험 |
|---|---|---|---|
| R1 | 프레임 순서: 1 `updatePlayer` → 2 `updateEnemies` → 3 `resolveCombat` → 4 카메라(+`time`) → 5 `draw` → 6 `playEvents` → 7 `events` 비우기 | 1·2 맞바꿈, 2·3 맞바꿈, 카메라를 2 앞으로, `play` 를 `draw` 앞으로, 비우기를 `play` 앞으로, 비우기 생략 | F2 F3 F4 F5 F6 F9 |
| R2 | `status !== 'playing'` 이면 1~4(player 갱신·카메라·`time` 포함)를 모두 건너뛴다 | `updatePlayer` 를 status 검사 밖에서 호출, `time`·카메라를 검사 밖에서 갱신 | F1 F7 |
| R3 | status 전환 표 5행과 그 밖의 무전환: title+Enter→playing, playing+P→paused, paused+P→playing, clear+Enter·gameover+Enter→새 게임 | paused 에서 Enter 가 재개, title 에서 P 가 시작, playing 에서 Enter 가 재시작, clear 에서 P 가 재시작, 전환 하나 누락 | S1 S2 S3 S4 S6 |
| R4 | 전환이 일어난 갱신은 1~4 를 건너뛴다 | 전환 뒤 이어서 갱신 | S1 S2 |
| R5 | 새 게임 = `newGame()` 으로 만든 **새 world 객체**, `status 'playing'`, `score 0`, `lives 3`, `enemies`·`projectiles`·`events` 빈 배열, `bossSpawned false`, `cameraX 0`, `time 0`, player 는 새 `createPlayer()`(x 80, hp 100). 옛 world 는 바꾸지 않는다 | 같은 world 를 제자리 초기화(웨이브 재등장 실패), 점수·lives·`bossSpawned`·적 배열 중 하나 누락, 같은 player 재사용, `title` 로 복귀, 옛 world 변경 | S5 S6 S7 P1 P2 |
| R6 | title→playing 은 같은 world 에서 `status` 만 바꾼다 | 새 world 로 교체, entity·배열 비움 | S1 |
| R7 | 카메라 = `min(2560, max(0, player.x − 320))`, 반올림 없음, **갱신된** player.x 기준 | 중심 340·300, 상한 3200·2600, 하한 제거, `Math.round`, 갱신 전 x 사용 | C1 C2 C3 F6 |
| R8 | `world.time += dt` 는 playing 갱신에서만, 인자 `dt` 로 | 모든 호출에서 증가, 고정 1/60, 전환 갱신에서 증가 | F7 F11 |
| R9 | `advanceClock`: `DT = 1/60`(config), 오차 흡수 1e-9, 최대 5회, 5회를 넘는 밀린 시간은 버림, `[0, DT)` 나머지만 유지, 비정상 경과 시간은 0 | 상한 6·4·무제한, 밀린 시간 누적 유지, 나머지까지 버림, 오차 흡수 제거(3·DT 가 2회), 음수·NaN 허용 | L1 L2 L3 L4 L5 L6 L8 |
| R10 | 갱신마다 `sample()` 정확히 1회(steps 0 이면 0회), 따라잡는 5회 중 Pressed 는 첫 갱신만 | 화면 프레임당 1회 `sample` 후 5갱신에 재사용, steps 0 인데 `sample` 호출(Pressed 소실) | L7 I11 |
| R11 | Pressed 규칙: `sample()` 한 번에서만 true, 자동 반복·중복 keydown 무시, 뗐다 누르면 새 입력, 짧은 탭도 한 번 보존, hold 키는 Pressed 가 아니다 | 반복 허용, 반복 무시 제거, `sample` 이 pending 을 안 비움, keyup 이 pending 을 지움, hold 키가 Pressed 로 | I3 I4 I5 I6 |
| R12 | `KEY_MAP` 은 9개: ArrowLeft·ArrowRight·ArrowDown·KeyZ·KeyX·Space·KeyP·Enter·KeyM. `event.code` 만 사용 | 코드 하나 바꿈·추가(NumpadEnter, ArrowUp 동작), `event.key`·`keyCode` 사용 | I1 I2 W2 |
| R13 | `PREVENT_DEFAULT_CODES` 는 ArrowLeft·ArrowRight·ArrowUp·ArrowDown·Space 5개. keydown 에서만(자동 반복 포함), 수정키가 없을 때만 | ArrowUp·Space 누락, keyup 에서도 호출, `repeat` 일 때 생략, 수정키에도 호출, Z·Enter 도 막음 | I1 I8 I9 |
| R14 | ctrl·meta·alt 조합 keydown 은 입력으로 치지 않는다. shift 는 친다. keyup 은 수정키와 무관하게 처리 | 수정키 무시 제거, shift 도 무시, keyup 을 수정키 때문에 버림(키가 눌린 채 남음) | I9 |
| R15 | 탭을 벗어나면(`visibilitychange` 에서 `document.hidden`) `pauseIfPlaying` + `keys.reset()`. playing 일 때만 paused. 돌아와도 자동 재개 없음. 시계(`lastTs`)는 null 로 | hidden 무시, visible 에서 자동 재개, title·clear 를 paused 로, 시계 안 지움(복귀 시 5회 몰림) | S8 W2 M7 |
| R16 | 소리: 첫 키 입력 전에 `initAudio()` 호출 없음, 키 뒤 시작(수정키만으로 못 켜졌을 때를 위해 이후 keydown 에서도 멱등 호출). M 은 `setMuted` 로 효과음·음악 모두 즉시 반영(토글) | 로드 때 `initAudio`, M 무시, 토글 반대로, 음소거 상태를 안 보관 | W2 M1 M2 M8 |
| R17 | 서버: `HOST === '127.0.0.1'`, `DEFAULT_PORT === 8080`, GET·HEAD 만, 허용 목록(`/`, `/index.html`, `/src/<이름>.js`, `/favicon.ico` 204)만, 경로 탈출 차단, JS 는 `text/javascript; charset=utf-8`, `Cache-Control: no-store`, 포트 충돌은 `EADDRINUSE` 로 명확히 실패 | `0.0.0.0`·`localhost`, 포트 8000, 루트 전체 서빙(`.env` 노출), `..` 허용, MIME `text/plain`, POST 허용 | SV1~SV11 |
| R18 | `index.html`: canvas#game 640×360 하나, module script `./src/main.js` 하나, 외부 주소 없음, `data:,` 파비콘, `min(100vw, 100vh*16/9)` 비율 유지, `image-rendering: pixelated`. `main.js` 는 `imageSmoothingEnabled = false`, canvas 를 640×360 으로 유지 | 크기 변경, 외부 CDN, 파비콘 요청(404 콘솔 오류), 비율 깨짐, 보간 | W1 W2 W6 M1 M10 |
| R19 | `package.json`: `start` 와 `smoke` 추가, `test` 는 `node --test tests/` 그대로, 의존성 없음 | `test` 변경, 의존성 추가 | W5 |
| R20 | 2.1~2.4·`config.js`·`world.js`·`CONTRACT.md`·`tools/preview.html` 무수정 | 연결을 위해 모듈을 고침 | Verify 의 `git diff f262ab6 -- …` 가 비어 있음 |
| R21 | `stepGame` 은 `events` 를 비우지도 새 배열로 바꾸지도 않는다. 비우기는 `presentFrame` 의 `length = 0` 뿐 | `stepGame` 에서 비움·교체, `presentFrame` 이 교체(참조 끊김) | F8 F9 |
| R22 | `game.js`·`input.js` 는 DOM·난수·시계를 쓰지 않고 Node 에서 불러와진다 | `Math.random`·`Date.now`·`performance.now`·`window` 접근 | W4 H2 |
| R23 | `window.__game` 은 읽기 전용 복제본(`snapshot`)만 내주고 항상 설치한다. 상태를 바꾸는 입구가 없다 | 라이브 world 참조 노출, 설정 함수 추가, 조건부 설치 | W2 M1 |
| R24 | 갱신이 0회인 프레임에도 `presentFrame`(그리기) 은 매 rAF 마다 1번 | steps 가 0 이면 그리기 생략 | W2 M2(`frames` 증가) |
| R25 | `stepGame` 은 받은 `dt` 를 모듈과 `time` 에 그대로 쓴다(검증·고정 없음) | `dt` 를 상수로 대체 | F11 |
| R26 | 스모크: 의존성 0(Node 내장만), 종료 코드 0/1/2, Chrome 정리(자식 `exit` 대기 뒤 임시 폴더 삭제), 오류 수집은 로드 전부터, `AudioContext` 경고는 실패 | 외부 패키지, 환경 없음을 0 으로 종료, Chrome 프로세스 누수 | SV12 + Verify 가 실행 뒤 `pgrep -f remote-debugging-port` 로 확인 |

## 코드베이스 메모

- **실행**: ES 모듈(`"type": "module"`), `import` 경로에 `.js` 를 쓴다. Node >= 20(로컬 v26.10). 스타일은 들여쓰기 2칸, 세미콜론 없음, 작은따옴표, 주석은 한국어, 파일 머리에 작업 번호·규격 정본·바꾸는 범위를 적는다(`src/player.js` 참고). `src/` 는 브라우저 전용 객체 없이 불러와져야 한다. 다만 `src/main.js` 는 예외다 — DOM 을 쓰는 유일한 파일이고 Node 에서 불러오지 않는다(시험은 소스 문자열만 읽는다).
- **`tests/`**: `node --test tests/` 가 `tests/` 아래 파일을 돈다. 새 시험은 `tests/game.test.js`, `tests/serve.test.js`. `scripts/smoke.mjs` 는 `tests/` 밖이라 `npm test` 에 안 잡힌다. `tests/contract.test.js` 는 `config.js` 의 숫자 내보내기 전부를 CONTRACT 표와 대조하므로 **`config.js` 에 상수를 추가하지 않는다**(3.1 의 상수 `MAX_CATCHUP_STEPS`·키 표는 `game.js`·`input.js` 에 둔다).
- **`src/config.js`**: 이 작업이 읽는 것 — `DT`, `SCREEN_WIDTH`(640), `CAMERA_MAX_X`(2560), `GROUND_Y`, `WORLD_WIDTH`(3200), `PLAYER`, `SCORE`, `STATUSES`. 시험에서는 `ENEMIES` 도.
- **`src/world.js`**: `createWorld()` 의 `status` 는 `'title'`, `player` 는 `null`. `createEntity` 는 규격 밖의 필드·kind·state·facing 을 `TypeError` 로 거부한다. `nextId()` 는 모듈 전역 증가.
- **`src/player.js`(2.1)**: `createPlayer()` 는 x 80·y 300·hp 100·28×56. `updatePlayer` 는 **status 를 보지 않는다**. 입력은 `left right down jumpPressed punchPressed kickPressed` 만 읽는다. 지면에서만 점프·펀치·킥, 공중에서 `kickPressed` 는 점프킥. `hurt` 0.3초 뒤 idle 로 복귀, `down` 은 입력 무시. `p.x` 는 `[14, 3186]` 로 잘린다. `setState` 는 이미 그 state 면 `stateTime` 을 0 으로 되돌리지 않는다.
- **`src/enemies.js`(2.2)**: `WAVES = [{at 300: grunt 2}, {800: 2+thrower 1}, {1300: 3}, {1800: 2+2}, {2300: 3+1}]`(내보내기, 동결), 합계 grunt 12·thrower 4 = 16마리. 등장 x = `world.cameraX + 680 + 40·i`(직전 카메라 기준). **웨이브 기록은 `WeakMap`(키 = world 객체)** — 새 게임은 새 world 여야 한다. 보스는 `player.x >= 2800` 이고 `world.enemies.length === 0`(죽은 적도 0.6초 남는다) 일 때 x=3100 에 한 번. `status !== 'playing'` 이거나 `player` 가 없으면 즉시 return. 투사체는 `world.projectiles = filter(...)` 로 배열을 **교체**하고 `world.enemies` 도 그렇다 — 이 배열 참조를 캐시하지 않는다(`events` 는 교체하지 않는다).
- **`src/combat.js`(2.3)**: `status !== 'playing'` 이면 return. 한 갱신에 invuln 감소 → 플레이어 공격 → 적 공격 → 투사체. hp 0 이면 `lives - 1`, 남으면 hp 100·invuln 2초로 제자리 부활, 없으면 `status 'gameover'`. 보스 처치 시 `status 'clear'` + `clear` 이벤트. `score` 는 `SCORE` 표로(grunt 100, thrower 150, boss 2000). `player.dead` 는 설정하지 않는다.
- **`src/render.js`(2.4)**: `drawWorld(ctx, world)` 는 world 를 바꾸지 않고, `world.events` 를 읽지 않는다. title 에서는 배경과 안내만, `player` 가 `null` 이어도 된다. 쓰는 ctx 메서드는 `fillRect fillText save restore translate scale beginPath arc fill` 등(이미지·패턴 없음), 글꼴은 `bold Npx sans-serif`. 소수 좌표를 그대로 `fillRect` 한다. `world.time` 은 무적 깜빡임(playing 일 때)과 경고등에만 쓴다.
- **`src/audio.js`(2.4)**: `initAudio()` 는 context 를 한 번만 만들고 BGM 을 시작한다(다시 부르면 `resume()`). `AudioContext` 가 없거나 만들다 실패하면 `false`. `playEvents(events)` 는 초기화 전·모르는 type 은 무시하고 같은 type 은 한 번만. `setMuted(value)` 는 초기화 전에도 기억하고 master gain 을 0/1 로. `stopMusic()` 은 있지만 이 작업은 쓰지 않는다(BGM 은 일시정지·게임오버에도 계속 흐른다). 음소거 상태를 읽는 함수는 없다.
- **`tools/preview.html`(2.4)**: 브라우저에서 모듈을 쓰는 예 — `<script type="module">` 에서 `../src/…` 상대 import, `initAudio()` 는 버튼 클릭 안에서. 이 파일은 고치지 않고 `serve.mjs` 도 서빙하지 않는다(`python3 -m http.server` 로 연다).
- **저장소 루트에 `.env`(비밀 가능)가 있다**(gitignore 됨). 정적 서버를 루트 전체에 열면 안 되는 이유다.
- **시험 함정**: `node:assert/strict` 의 `equal`·`deepEqual` 은 `Object.is` 비교라 `-0` 과 `0` 이 다르다(2.3 메모). 부동소수 누적은 `1e-9` 허용으로 비교한다(`player.x` 는 `80 + 140·k/60` 꼴). 적 AI 는 난수가 없어 결정적이지만 `nextId()` 는 전역이라 id 값을 단언하지 않는다. 시험은 `world = stepGame(world, …)` 로 반환값을 받아야 한다.
- **CDP 메모**는 「브라우저 스모크」의 사전 실측 절을 본다. `Page.captureScreenshot` 은 뷰포트(1280×720)를 PNG 로, 단색 면 위주라 파일이 작다(4~60KB 예상).
- **사전 실측 봇(P1 의 근거)**: 같은 순서로 이은 `updatePlayer → updateEnemies → resolveCombat → 카메라` 위에서, 가장 가까운 살아 있는 적에게 접근해 15갱신마다 펀치하는 봇이 3184갱신에 clear, 무입력으로 x=300 에 서 있으면 2999갱신에 gameover. 두 경로 모두 예외 없이 끝났다.

## 담당자 확인 필요 결정

spec 과 CONTRACT 의 빈틈을 아래처럼 정했다. 구현·시험은 여기 적은 선택을 따른다. 바꾸고 싶으면 해당 항목과 불변 규칙 한 줄만 고치면 된다. 1~10 은 3.1 이 자기 파일 안에서 메운 빈틈이고, 11~16 은 사람의 판단이 필요한 열린 항목이다.

1. **새 게임은 새 world 객체, `stepGame` 은 world 를 돌려준다.** 규격에 "새 게임" 절차가 없다. 2.2 의 웨이브 기록이 world 객체에 묶여 있어 제자리 초기화는 웨이브를 다시 내지 못한다(실측). 2.2 를 고치는 대신(최소 수정 원칙) 새 world 를 만든다. 호출자는 `world = stepGame(world, input, dt)` 로 받아야 하며, 반환값을 버리면 새 게임 때 옛 world 를 계속 쓰게 된다. 이 규칙은 `docs/CONTRACT.md` 에 올리는 것이 맞다(후속 제안 a).
2. **clear·gameover 에서 Enter 는 title 이 아니라 바로 playing 인 새 게임.** 화면 안내가 "Enter 를 눌러 재시작"이고 spec 이 "Enter로 새 게임"이다. title 은 처음 한 번만 쓴다. 옛 world 의 status 를 바꾸지 않으므로 CONTRACT 의 필드 소유권(3.1 은 status 를 title·playing·paused 사이에서만)도 지켜진다.
3. **input 에 필드 3개를 더한다**(`startPressed`, `pausePressed`, `mutePressed`). 규격 input 은 6개라 Enter·P·M 을 담을 곳이 없다. `updatePlayer` 는 모르는 필드를 무시하고 규격 6개의 뜻은 그대로다. CONTRACT 에 올리는 것이 맞다(후속 제안 b).
4. **이벤트는 화면 프레임 단위로 모아 `presentFrame` 이 비운다.** 규격은 프레임 순서 1~7 을 한 덩어리로 적었는데, 고정 간격 따라잡기에서는 1~4 가 한 화면 프레임에 0~5번이다. 갱신마다 비우면 따라잡는 동안의 효과음이 사라진다. `playEvents` 는 같은 type 을 한 번만 내므로 쌓아도 소리가 겹치지 않는다(후속 제안 c).
5. **`world.time` 은 4단계(카메라)에서 playing 갱신마다 `+dt`.** 규격이 자리를 정하지 않았다. 일시정지·title·clear·gameover 에서는 흐르지 않는다(2.4 의 경고등·깜빡임이 playing 중에만 움직인다).
6. **전환이 일어난 갱신은 1~4 를 건너뛴다.** 일시정지 해제 직후 같은 갱신에서 바로 움직이게 할 수도 있지만 한 갱신(1/60초) 차이라 단순한 규칙을 택했다.
7. **수정키(ctrl·meta·alt) 조합은 입력으로 치지 않고 `preventDefault` 도 안 한다.** Cmd+Z·Cmd+P·Alt+← 같은 브라우저 단축키를 가로채지 않기 위해서다. spec 에 없는 판단이다. `ArrowUp` 은 게임에서 쓰지 않지만 "방향키가 스크롤하지 않게" 를 따라 스크롤 방지 대상에 넣는다.
8. **탭을 벗어남 = `visibilitychange`(hidden)만.** `blur`(다른 창으로 포커스 이동)는 일시정지가 아니라 눌린 키 비우기만 한다(창을 나란히 놓고 보는 사용자를 방해하지 않기 위해서). 돌아와도 자동으로 재개하지 않는다(P 로 재개).
9. **`initAudio()` 는 첫 키 전에 부르지 않고, 그 뒤 반복이 아닌 모든 keydown 에서 부른다**(멱등). 첫 키가 수정키라 브라우저가 소리를 허락하지 않았을 때 다음 키에서 `resume()` 되게 하려는 것이다. BGM 은 일시정지·게임오버에서도 계속 흐른다(spec 이 정하지 않음, `stopMusic` 은 쓰지 않는다).
10. **시험 훅 `window.__game.snapshot()` 을 항상 설치한다**(복제본, 읽기 전용). 브라우저에서 게임 상태를 읽을 다른 방법이 없고(캔버스 픽셀 해석은 과하다), 시험 때만 켜면 시험 대상과 배포 대상이 달라진다. 스모크 전용 코드가 프로덕션 파일에 들어간다는 비용을 받아들인다.
11. **서브픽셀 번짐(열림).** 2.4 가 소수 좌표로 `fillRect` 해서 이동 중 도트 가장자리가 번질 수 있다. 이 작업은 `render.js` 를 고치지 않았다(연결에 필요한 수정이 아니다). 기본은 "스모크 스크린샷을 보고 거슬리면 후속 작업에서 `drawEntity`·`drawProjectile`·배경 타일 좌표를 반올림". 어떤 값이든 `cameraX` 자체는 반올림하지 않는다(규격의 중앙 정렬 수식을 지킨다). 화면 맞춤은 정수 배율을 강제하지 않고 창에 가득 채운다(`image-rendering: pixelated` 로 보간만 없앤다).
12. **`npm test` 의 Node 22 문제(열림, 기존).** `node --test tests/` 가 Node 22 에서 실패한다고 2.2·2.4 가 보고했다(이 환경 Node 26 에서는 통과, 기준선 176). 게이트가 `npm test` 로 정의돼 있어 이 작업은 `test` 스크립트를 건드리지 않는다. 고친다면 `node --test tests/*.test.js` 가 후보지만 1.1 소유의 `package.json` 정책이라 사람이 정한다.
13. **스모크는 `npm test` 밖(`npm run smoke`).** `dev-discipline.md` 의 "러너를 늘리지 않는다" 와 기본값(playwright)에서 이탈한다. 근거는 「테스트 전략」. Verify 가 직접 실행해 기록한다.
14. **브라우저 실플레이로 보스 처치·clear 를 확인하지 않는다(미확인).** Node 봇 시험 `P1` 이 같은 모듈 조합으로 대신한다. 브라우저에서 clear 화면을 보려면 사람이 직접 플레이해야 한다.
15. **`PORT` 환경 변수를 지원한다**(기본 8080은 불변). spec 이 8080 고정이지만 이미 쓰는 포트일 때 막히지 않게 하는 보조 수단이고, 시험이 임시 포트를 쓰려면 필요하다.
16. **선행 2.3·2.4 가 승인 대기다.** 이 작업은 두 모듈이 합쳐진 기점 위에 쌓였다. 둘 중 하나가 반려되어 규격이나 동작이 바뀌면 이 문서의 「연결 점검」·`F2`·`F3`·`P1`·`P2` 를 다시 확인해야 한다.

**규격(CONTRACT) 후속 변경 제안**(이 작업에서 고치지 않는다. 1.1 소유): (a) 새 게임은 새 world 객체로 만든다 — 2.2 의 world 별 웨이브 기록 때문. (b) input 에 `startPressed`·`pausePressed`·`mutePressed` 를 3.1 의 확장 필드로 명시. (c) 프레임 순서를 "갱신(1~4)은 고정 간격마다, 마무리(5~7)는 화면 프레임마다"로 구분하고 `world.time` 증가 위치를 4단계로 명시. (d) 모듈 함수 표에 `setMuted(value)` 추가. (e) 2.3 행에 맞은 entity 의 `attack = null` 추가(2.3 이 이미 요청).

## 구현 중 이탈

Build(Phase 03)에서 설계와 다르게 한 곳과 설계 목록에 더한 것이다. 2.1~2.4·`config.js`·`world.js`·`CONTRACT.md`·`tools/preview.html` 은 한 줄도 고치지 않았다(R20).

| # | 설계 | 구현 | 이유 |
|---|---|---|---|
| 1 | `serve.mjs` 는 `new URL(req.url, …)` 로 경로를 푼다 | 원시 `req.url` 에서 `?`·`#` 앞부분만 직접 뗀다 | `new URL` 은 `//호스트/경로` 를 호스트로 읽고 `..`·`%2e%2e` 를 먼저 정규화해 버려 검사가 약해진다. 원시 경로를 `decodeURIComponent` 한 뒤 `\`·NUL·`..` 조각이 있으면 400 이다. 결과: `/src/../index.html` 도 400(설계 문구로는 200 도 가능). 허용 목록과 시험 SV7 의 기대(200 이 아니다)는 그대로다 |
| 2 | 스냅샷 `{ world, audio, steps, frames }` | `draws`(실제로 그린 횟수)를 더했다. `frames` 는 `requestAnimationFrame` 횟수 | R24(갱신 0회 프레임에도 그린다)를 스모크가 볼 수 있게 한다. 단 Chrome headless 60Hz 에서는 갱신이 0회인 프레임이 2초 안에 없어 이 변이는 스모크에서도 못 잡혔다. Node 정적 시험 `W2b`(`presentFrame` 호출이 조건 없는 문장)가 잡는다 |
| 3 | `smoke.mjs` 는 `main`, `findChrome` 을 내보낸다 | `exitCodeOf(results)` 를 더 내보내고 `main(argv, env, log, find = findChrome)` 의 4번째 인자로 탐색 함수를 주입할 수 있다 | 종료 코드 0/1/2 와 「환경 없음」 경로를 Chrome 없이 Node 시험(`SV12b`·`SV12c`)으로 고정하려는 것이다 |
| 4 | 시나리오 대기는 `rAF` 폴링 | `setTimeout` 폴링(25ms) | 탭이 hidden 일 때(M7) rAF 는 멈춘다. M4·M5 의 Z 간격은 250ms 가 아니라 300ms(펀치가 정확히 250ms 라 경계에서 한 번씩 씹히지 않게) |
| 5 | H1 스크립트 「90갱신마다 Space」 | Space 위상을 `step % 90 === 17` 로 | 위상 0 이면 90·270·450… 가 모두 20갱신 주기의 펀치 중이거나 같은 갱신에서 펀치가 우선해 점프가 한 번도 일어나지 않았다(`H3` 가 잡았을 빈 실행). 실측: 3600갱신 끝에 playing, 점수 1300, 목숨 2, punch 107·jump 19 |
| 6 | `I11`: 키를 누른 채 5갱신 따라잡아도 Z·Space 이벤트가 1개 | 그 검증은 유지하되 `P` 로 4갱신 따라잡기를 더했다 | 한 번 시작한 펀치·점프는 상태가 끝나기 전에는 다시 시작되지 않아, 「한 sample 만 쓰는」 변이를 Z·Space 이벤트 수만으로는 못 잡는다. P 는 갱신마다 전환(토글)되므로 4갱신에서 갈린다 |
| 7 | `PREVENT_DEFAULT_CODES` 의 자료형 미정 | 동결된 배열 | 시험(`I1`)은 `[...]` 로 풀어 비교하므로 Set 이어도 통과한다 |
| 8 | 스모크 정리는 `child.kill()` 뒤 임시 폴더 삭제 | `Browser.close` → 자식 `exit` 대기 → 안 끝나면 SIGTERM → SIGKILL, 끝난 뒤 임시 폴더 삭제 | 설계 「정리」 절의 취지(자식 종료를 기다린 뒤 지운다)와 같다. 정상·실패·SIGINT·SIGTERM·전체 제한 시간(5분, `--full` 10분)이 모두 같은 경로를 탄다 |
| 9 | 시험 목록 | `I4b`(포커스를 잃어 reset 된 뒤의 자동 반복), `I11b`(갱신 0회 프레임에서 Pressed 보존), `W2b`(소리·탭 이탈·blur·`presentFrame` 배선의 정적 검사), `SV6b`(읽기 오류 500), `SV11b`(포트 사용 중 CLI), `SV12b`·`SV12c`(스모크 환경 없음·종료 코드)를 더했고 `L1` 표에 `31 * DT`(부동소수 오차 흡수가 필요한 값)와 `3 * DT - 1e-12`(나머지가 음수가 되는 값), `F11` 에 플레이어·적·판정이 같은 `dt` 를 받는지 확인을 더했다 | 변이 검증에서 살아남은 변이(자동 반복 무시 제거, 오차 흡수 제거, 나머지 음수, 적·판정에만 고정 DT, `muted`·`presentFrame` 배선, 제한 시간 없는 CLI 시험)를 잡으려는 것이다. 새 시험의 CLI 대기에는 제한 시간을 두어 변이가 시험을 멈추게 하지 않는다 |
| 10 | `index.html` | `<meta name="viewport">` 한 줄을 더했다 | 동작에는 영향이 없다(모바일은 범위 밖). 시험 `W1`·`W6` 의 기대와 충돌하지 않는다 |

**미확인으로 남는 것**: 서브픽셀 번짐(연결 점검 11)은 멈춘 장면의 스크린샷만 봤고 이동 중 장면은 눈으로 확인하지 않았다. 보스 처치·clear 의 브라우저 실플레이, 실제 한글 IME 조합, 실제로 소리가 들리는지는 설계의 「미확인」 표와 같다.

### Verify 에서 고친 것 (2026-12-22)

- **hold 키의 자동 반복(R11 개정).** Verify 가 `src/input.js` 에서 결함을 찾았다: 방향키를 누른 채 창이 포커스를 잃으면 `blur → reset()` 으로 눌림이 비워지고, 포커스가 돌아온 뒤 브라우저는 반복(`repeat: true`) keydown 만 보내는데 그것을 모든 키에서 무시해서 키를 뗐다 다시 눌러야 움직였다. 고친 규칙: **자동 반복 keydown 은 Pressed 키에서는 계속 무시하고, hold 키(ArrowLeft·ArrowRight·ArrowDown)에서는 눌림을 되살린다**(Pressed 는 만들지 않는다). spec 의 "키를 계속 눌러도 반복되지 않는다"는 Pressed 에 대한 규칙이라 그대로 지켜진다.
  - 시험: `I4b` 를 Pressed 6종으로 좁히고(반복이 이어져도 무시, 반복 표시 없는 keydown 은 그 필드만 true), `I4c` 를 더했다(hold 3종: reset 직후 false → 반복 keydown 뒤 true 유지 → 떼면 false). `I4c` 가 옛 구현에서 빨강인 것을 확인한 뒤 고쳤다. 테스트 251개.
  - 변이: 옛 동작(반복 전면 무시) → `I4c` 빨강 / 반복 전면 허용 → `I4b` 빨강 / hold 키가 Pressed 도 만듦 → `I5` 빨강 / 이미 눌린 키 검사 제거 → `I4` 빨강.
  - 수정 뒤 `npm run smoke` 11/11 PASS. **실제 브라우저에서 포커스를 잃었다 돌아오는 장면 자체는 미확인**이다(Node 시험으로만 확인). 브라우저가 반복 keydown 대신 다른 것을 보내더라도 옛 구현보다 나빠지는 경우는 없다.
- **기본 포트 8080 의 브라우저 직접 확인.** 스모크는 임시 포트만 쓰므로 오케스트레이터가 따로 확인했다: `npm start` → headless Chrome(`--enable-logging=stderr`)으로 `http://127.0.0.1:8080/` 을 열어 콘솔 줄 0개, title 화면 스크린샷 정상. 같은 방식이 일부러 오류를 내는 페이지에서는 `console.error` 와 잡히지 않은 예외를 모두 잡는 것을 대조로 확인했다. `/.env`·`/package.json` 은 404, `/src/../.env` 는 400.
