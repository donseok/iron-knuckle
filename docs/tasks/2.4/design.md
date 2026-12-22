# 2.4 설계 — 배경·도트 그래픽·HUD·효과음

## 1. 접근 방식

이미지·음원 파일 없이 모두 코드로 만든다. 도트는 「문자열 배열 + 색상표」를 `fillRect` 로 찍고, 배경은 도형, 소리는 WebAudio 합성이다. `drawWorld` 는 world 만 보는 순수 그리기(난수·벽시계·모듈 상태 없음)라 가짜 ctx 로 Node 에서 시험할 수 있다. 런타임/개발 의존성은 추가하지 않는다.

### 코드베이스 관례·함정

- ES 모듈, 파일 머리 주석·상수는 위에 두고 한국어 주석. 시험은 `node:test` + `node:assert/strict`.
- `src/` 는 Node 에서 불러올 수 있어야 한다. 브라우저 객체는 함수 안에서만.
- `world.player` 는 `null` 일 수 있다(title).
- 크기: player 28×56, grunt/thrower 28×52, boss 60×80, 투사체 10×10(중심 좌표).
- thrower 는 `punch` state 로 **들어가지 않는다**(idle/walk 중에 투척). boss 돌진은 state `walk` + attack, 내려치기는 `punch`. 적은 jump·crouch·kick·jumpkick 이 없다. 처치된 적은 0.6초 동안 `dead` + `down` 으로 남는다.
- 게이트: `npm test` 는 Node 22 에서 `node --test tests/` 가 폴더를 못 받아 **기존부터 실패**(1.1 의 package.json, 이 작업이 고치지 않는다). 게이트 명령은 `node --test tests/*.test.js`, 기준선 83 tests / 0 fail.

### sprites.js 형식

- `SPRITES[kind] = { scale, palette: { 문자: '#rrggbb' }, frames: { state: [frame, …] } }`, frame = 같은 길이 문자열의 배열, `.` 은 투명.
- `getSprite(kind, state, frameIndex = 0)` → frame. state 가 없으면 `idle`, frameIndex 는 `((i % n) + n) % n`.
- 프레임마다 크기가 달라도 된다(기준점은 프레임의 아래 중앙). 몸통은 열 중앙에 둔다.

| kind | scale | 기본 칸(열×행) | 윤곽·색 |
|---|---|---|---|
| player | 2 | 24×28 (crouch 24×18, down 28×10) | 노란 안전모, 파란 작업복, 사람형 |
| grunt | 2 | 20×26 | 네모 머리, 회녹색, 주황 눈 |
| thrower | 2 | 20×26 | 둥근 돔+안테나, 긴 팔, 보라 |
| boss | 3 | 26×27 (78×81px) | 넓은 어깨, 검붉은 강철, 주황 노심 |

| kind | 전용 그림(프레임 수) | idle 대체 |
|---|---|---|
| player | idle1 walk2 jump1 crouch1 punch1 kick1 jumpkick1 hurt1 down1 | 없음 |
| grunt·thrower·boss | idle1 walk2 punch1 hurt1 down1 | jump crouch kick jumpkick |

### render.js

- 내보내기: `drawWorld`, `drawSprite(ctx, kind, state, frameIndex, x, y, facing)`(x,y = 화면 좌표의 발 중앙), `drawFarLayer(ctx, cameraX, time)`, `drawNearLayer(ctx, cameraX, time)`, `PARALLAX = {far: 0.4, near: 1}`, `CONTROLS`.
- 그리는 순서: 원경 → 근경 → 적 → 플레이어 → 투사체 → HUD(title 제외) → status 안내. title 은 배경+안내만.
- 기준점: `ctx.save(); translate(x - cameraX, y); scale(facing, 1)` 뒤 `left = -cols*scale/2`, `top = -rows*scale` 부터 같은 색 가로 구간을 `fillRect` 한 번으로 찍는다.
- 프레임: `walk` 는 `floor(stateTime * 8)`, 그 밖은 0.
- thrower 투척 자세: state 가 idle/walk 이고, `vy === 0`, `p.y === e.y - 30`, `vx` 부호 = facing, `0 ≤ (p.x - (e.x + facing*e.w/2))*facing ≤ 45` 인 투사체가 있으면 `punch` 그림(발사 뒤 약 0.25초). world 만 읽는다.
- 깜빡임: `status === 'playing'` 이고 `invuln > 0` 이며 `floor(world.time * 6) % 2 === 1` 이면 그 sprite 만 건너뛴다(3Hz).
- 투사체: 10×10 마젠타 `#ff2bd6` + 가운데 4×4 흰색.
- 배경: 원경 = 공장 벽·큰 가열로(붉은 입구)·배관. 근경 = 바닥(y=300 부터)·압연 롤·붉게 달은 강판·기둥·경고등. 타일 반복, 화면 x = `i*주기 + 오프셋 - cameraX*계수`. 경고등은 1Hz 로 작은 원만 바뀐다. 전체 화면 번쩍임, 실제 회사명·로고 없음.
- HUD: hp 막대(16,16,160×12, 채움 폭 = 160×clamp(hp/maxHp,0,1)), `목숨 N`, `점수 N`. 보스 막대는 `bossSpawned` 이고 `enemies` 에 boss 가 있을 때만(화면 아래 320×10, 이름표 `보스`).

| status | 문구(`fillText`, `sans-serif`) |
|---|---|
| title | `아이언 너클`, `열연공장 대소동`, `Enter 를 눌러 시작`, 조작 안내 |
| playing | 안내 없음(HUD 만) |
| paused | `일시정지`, `P 를 눌러 계속`, 조작 안내 |
| clear | `클리어!`, `점수 N`, `Enter 를 눌러 재시작` |
| gameover | `게임 오버`, `점수 N`, `Enter 를 눌러 재시작` |

`CONTROLS` 는 7항목을 한 줄씩: `방향키 이동·앉기`, `Z 펀치`, `X 킥`, `Space 점프`, `P 일시정지`, `Enter 시작·재시작`, `M 음소거`.

- 쓰는 ctx 는 다음뿐: fillRect fillText save restore translate scale beginPath rect arc moveTo lineTo fill stroke globalAlpha fillStyle strokeStyle font textAlign textBaseline lineWidth. drawImage·createPattern·gradient·getImageData 는 쓰지 않는다.

### audio.js

- 내보내기: `initAudio()`, `playEvents(events)`, `setMuted(value)`, `startMusic()`, `stopMusic()`, `SOUNDS`, `MUSIC`.
- `initAudio()`: `globalThis.AudioContext ?? globalThis.webkitAudioContext` 가 없으면 `false`. 있으면 처음 한 번만 context + master gain 을 만들고 `startMusic()`, `true`. 다시 부르면 `resume()` 만. 생성 오류는 삼키고 `false`.
- `playEvents`: 초기화 전·배열 아님·모르는 type 은 조용히 무시. 한 프레임의 같은 type 은 한 번만. events 를 바꾸지 않는다.
- `setMuted(v)`: 초기화 전에도 기억한다. master gain = 음소거면 0, 아니면 1(효과음·음악 모두).
- `startMusic/stopMusic`: 초기화 전에는 no-op, 중복 시작 없음. `setInterval` 100ms 마다 `currentTime + 0.3`초까지 음표를 예약(`timer.unref?.()`). `stopMusic` 은 타이머를 지우고 음악 gain 을 끊어 예약분도 멈춘다.

| type | 합성법(파형, 주파수 Hz 시작→끝, 길이 s, gain) |
|---|---|
| punch | square 220→110, 0.08, 0.20 |
| kick | sawtooth 160→60, 0.14, 0.22 |
| jump | square 260→620, 0.15, 0.15 |
| throw | triangle 700→300, 0.18, 0.18 |
| hit | 노이즈(lowpass 1800) 0.08, 0.35 |
| playerHurt | sawtooth 330→80, 0.30, 0.25 |
| enemyDown | square 400→50, 0.40, 0.20 + 노이즈 0.20 |
| bossSpawn | sawtooth 70→140, 0.90, 0.30 (2회 경보) |
| clear | square 음열 523 659 784 1047, 각 0.12, 0.20 |
| gameover | triangle 음열 392 330 262 196, 각 0.20, 0.25 |

`SOUNDS[type] = { wave, notes 또는 from/to, dur, gain, noise? }` — 키는 `EVENT_TYPES` 와 정확히 같다. 노이즈 버퍼만 `Math.random` 을 쓴다(소리 전용).

**BGM**: 새로 만든 8마디, 4/4, 132 BPM, 8분음표 64칸(한 칸 60/132/2 s). `MUSIC = { bpm: 132, melody, bass }` — 값은 MIDI 번호, 0 은 쉼. 주파수 `440*2^((n-69)/12)`. melody 는 square(gain 0.05), bass 는 triangle(gain 0.10).

| 마디 | melody(8칸) | bass 근음(짝수 칸에 반복, 홀수 칸 0) |
|---|---|---|
| 1 | 64 0 67 69 0 67 64 0 | 40 |
| 2 | 64 64 0 62 64 0 59 0 | 40 |
| 3 | 67 0 71 72 0 71 67 0 | 43 |
| 4 | 69 0 69 67 64 0 62 0 | 45 |
| 5 | 72 0 72 71 69 0 67 0 | 48 |
| 6 | 71 0 66 0 71 74 0 71 | 47 |
| 7 | 69 72 0 76 0 72 69 0 | 45 |
| 8 | 71 0 69 0 66 0 63 0 | 47 |

### tools/preview.html

- 단독 페이지, `<script type="module">` 에서 `../src/{config,sprites,render,audio,world}.js` 를 상대 경로로 import.
- `KINDS × STATES × FACINGS` 를 반복해 `drawSprite` 로 그리고 walk 는 움직인다. `EVENT_TYPES` 마다 효과음 버튼, BGM 시작/정지, 음소거 버튼(누르면 먼저 `initAudio()`), status 선택으로 `drawWorld` 장면 미리보기.
- ES 모듈은 `file://` 에서 안 열린다. 리포 루트에서 `python3 -m http.server` 후 `/tools/preview.html`(페이지에 안내 문구를 둔다).

## 2. 변경 파일 목록

| 파일 | 구분 | 내용 |
|---|---|---|
| src/sprites.js | 생성 | SPRITES, getSprite |
| src/render.js | 생성 | 배경·sprite·HUD·안내 |
| src/audio.js | 생성 | 효과음·BGM |
| tools/preview.html | 생성 | 확인 화면 |
| tests/render.test.js | 생성 | 그리기 시험 |
| tests/sprites.test.js | 생성 | 도트 자료 시험(spec 산출물 목록에 없는 추가 시험) |
| tests/audio.test.js | 생성 | 소리·preview·외부 주소 시험(위와 같음) |

기존 파일(config, world, player, enemies, package.json, CONTRACT)은 수정하지 않는다.

**Build 주의**: 한 응답 출력 한도 때문에 큰 파일은 나눠 쓴다. sprites.js 는 ① 틀+player 앞 5프레임 ② player 나머지 ③ grunt ④ thrower ⑤ boss 순으로 append(호출당 약 2500 토큰 이하). render.js·audio.js·시험도 2~3번에 나눈다. 미완성 kind 가 있는 동안에는 시험이 빨강인 것이 정상이다.

## 3. 테스트 전략

Build 는 시험을 먼저 쓰고 빨강을 확인한 뒤 구현한다. 가짜 ctx 는 translate/scale/save/restore 스택을 적용해 `fillRect` 를 **화면 좌표 + 색**으로, `fillText` 를 문자열로 기록한다. 위 ctx 목록에 없는 메서드·속성을 쓰면 던진다(Proxy).

### tests/sprites.test.js
- `S1 player 는 9개 state 전부 전용 프레임이 있다`
- `S2 적 3종은 idle·walk·punch·hurt·down 전용 그림이 있다`
- `S3 walk 는 서로 다른 2장 이상이다`
- `S4 모든 프레임은 행 길이가 같고 문자는 팔레트 아니면 '.' 이다`
- `S5 없는 state 는 idle, frameIndex 는 순환한다(음수 포함)`
- `S6 네 kind 의 idle 윤곽과 색 구성이 서로 다르다`
- `S7 서 있는 프레임의 화면 크기가 몸 상자와 맞는다(높이 ±4px, 맨 아랫줄에 픽셀 있음)`

### tests/render.test.js
- `R1 모든 kind×state×facing 이 오류 없이 픽셀을 그린다`
- `R2 다섯 status 의 drawWorld 가 world 를 바꾸지 않는다`(player·적·투사체·events 를 채운 world 를 `structuredClone` 후 deepEqual, player null 인 title 포함)
- `R3 sprite 의 아래 중앙이 (x - cameraX, y) 에 온다`
- `R4 facing -1 은 x 기준 좌우 거울상이다`
- `R5 walk 프레임은 stateTime 으로 바뀌고 같은 world 는 같은 호출 기록을 낸다`
- `R6 무적이면 playing 에서 번갈아 숨고 다른 status·invuln 0 에서는 늘 보인다`
- `R7 투사체는 중심 기준 10×10, 눈에 띄는 색`
- `R8 원경은 0.4배, 근경은 1배로 움직인다`
- `R9 HUD: hp 채움 폭(100·50·0·음수), 목숨, 점수`
- `R10 보스 hp 막대는 bossSpawned 이고 boss 가 있을 때만`
- `R11 status 별 한국어 문구와 클리어·게임오버 점수`
- `R12 title·paused 에 조작 안내 7항목`
- `R13 thrower 는 방금 던진 투사체가 앞에 있으면 punch 그림`
- `R14 화면 전체를 덮는 fillRect 색은 world.time 에 따라 바뀌지 않는다`(번쩍임 없음)

### tests/audio.test.js
- `A1 AudioContext 없이 import·initAudio·playEvents·setMuted·start/stopMusic 이 오류 없다`
- `A2 초기화 전 playEvents 는 아무것도 만들지 않는다`
- `A3 SOUNDS 키는 EVENT_TYPES 와 정확히 같고 합성법이 서로 다르다`
- `A4 가짜 AudioContext: 각 type 이 음원 노드를 시작한다, 같은 type 중복은 한 번`
- `A5 initAudio 를 두 번 불러도 context 1개, BGM 1개`
- `A6 setMuted 는 초기화 전후 모두 master gain 0/1`
- `A7 MUSIC 은 8마디(64칸)이고 끝까지 가면 처음으로 돈다`
- `A8 playEvents 는 events 를 바꾸지 않는다`
- `X1 src/*.js·tools/preview.html 에 http(s)://·'//' 시작 src/href·fetch(·XMLHttpRequest·WebSocket·@import·url( 이 없다`
- `X2 preview.html 은 KINDS·STATES·FACINGS·EVENT_TYPES 를 config 에서 import 해 반복하고, 상대 import 대상 파일이 존재한다`

가짜 AudioContext 시험은 `globalThis.AudioContext` 를 심고 `import('../src/audio.js?fake')` 로 새 모듈 인스턴스를 쓰며 끝에 `stopMusic()` 과 원복을 한다.

### 브라우저 E2E

**해당 없음**: spec 에 `entry-point`·frontend domain 이 없고 메뉴·목록·등록·서버가 없어 스모크 넷의 대상이 없다(게임 진입 화면 `index.html` 은 3.1 몫). playwright 를 추가하지 않고 X1·X2 정적 시험으로 대신한다. Verify 는 가능하면 `python3 -m http.server` 로 preview.html 을 열어 눈으로 확인하고 콘솔 오류·외부 요청이 없는지 본다(못 하면 보고에 적는다).

## 4. 수용 기준 매핑

| 수용 기준 | 검증 |
|---|---|
| 모든 kind·state 가 오류 없이 그려지고 없으면 idle | S1, S2, S5, R1 |
| 가짜 ctx 로 5 status drawWorld, world 불변 | R2, R11 |
| Node 에서 audio.js import·playEvents 무오류 | A1, A2 |
| preview.html 에서 4종과 모든 효과음 확인 | X2, A3, 브라우저 눈 확인 |
| 외부 주소 요청 없음 | X1, 브라우저 네트워크 확인 |
| `npm test` 통과 | `node --test tests/*.test.js` 전부 초록(기준선 83 + 신규). `npm test` 자체는 Node 22 에서 기존 package.json 문제로 실패 — 보고에 명시 |

## 5. 불변 규칙

| # | 규칙 | 시험 |
|---|---|---|
| I1 | drawWorld·drawSprite·playEvents 는 입력(world, events)을 바꾸지 않는다 | R2, A8 |
| I2 | 없는 state 는 idle 그림. frameIndex 는 음수 포함 순환 | S5 |
| I3 | sprite 아래 중앙 = (x - cameraX, y). 화면 y = 월드 y | R3 |
| I4 | facing -1 은 x 축 거울상, 1 은 원본 | R4 |
| I5 | 투사체는 (x, y)가 중심, 10×10 | R7 |
| I6 | 원경 계수 0.4, 근경 1.0 | R8 |
| I7 | 그리기는 결정적: `Math.random`·`Date`·모듈 상태 없음, world 만으로 정해진다 | R5, X1 확장(render·sprites 에 `Math.random` 없음) |
| I8 | walk 2장 이상, `floor(stateTime*8)` | S3, R5 |
| I9 | 깜빡임: playing && invuln>0 && floor(time*6) 홀수일 때 그 sprite 만 숨김 | R6 |
| I10 | 전체 화면 점멸 없음 | R14 |
| I11 | hp 폭 = 160×clamp(hp/maxHp,0,1) | R9 |
| I12 | 보스 막대는 bossSpawned && boss 존재. title 에는 HUD 없음 | R10, R9 |
| I13 | status 별 한국어 문구(1절 표), playing 은 안내 없음 | R11 |
| I14 | 조작 안내 7항목 문구가 spec 그대로 | R12 |
| I15 | world.player 가 null 이어도 그려진다 | R2 |
| I16 | EVENT_TYPES 마다 효과음 정확히 하나 | A3, A4 |
| I17 | AudioContext 가 없거나 초기화 전이면 어떤 함수도 던지지 않고 노드를 만들지 않는다 | A1, A2 |
| I18 | context·BGM 은 하나뿐 | A5 |
| I19 | 음소거는 효과음·음악 모두, 초기화 전 설정도 유지 | A6 |
| I20 | src 는 Node 에서 불러올 수 있다(최상위에서 브라우저 객체 접근 없음) | A1, R1 |
| I21 | 외부 주소·외부 자원 없음 | X1 |
