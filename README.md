# iron-knuckle
아이언 너클: 열연공장 대소동 - 열연공장을 배경으로 한 오리지널 횡스크롤 격투 액션 웹게임 (HTML5 Canvas + JavaScript)

## 폴더 구조

```
docs/
  CONTRACT.md     모듈 연결 규격 — 화면·좌표, 데이터 구조, 모듈 함수, 필드별 책임, 기본 수치
index.html        게임 화면(canvas 하나, src/main.js 를 불러온다)
scripts/
  serve.mjs       (3.1) 로컬 서버(127.0.0.1:8080). index.html 과 src/*.js 만 내보낸다
  smoke.mjs       (3.1) 브라우저 스모크(설치된 Chrome 을 headless 로 띄워 확인)
src/
  config.js       공유 상수(화면·좌표, 기본 수치, 열거 값)
  world.js        createWorld(), createEntity(props), nextId()
  player.js       (2.1) createPlayer(), updatePlayer(world, input, dt)
  enemies.js      (2.2) updateEnemies(world, dt)
  combat.js       (2.3) resolveCombat(world, dt)
  render.js       (2.4) drawWorld(ctx, world)
  audio.js        (2.4) initAudio(), playEvents(events)
  game.js         (3.1) newGame(), stepGame(world, input, dt), 카메라, 고정 간격 시계. 화면 없이 Node 에서 돈다
  input.js        (3.1) 키보드(event.code)를 규격의 input 으로 바꾼다
  main.js         (3.1) 브라우저 접착: canvas, 키 이벤트, requestAnimationFrame 루프
tests/
  *.test.js       node:test 테스트
```

괄호 안 번호의 파일은 해당 작업에서 만든다. 모듈을 만들기 전에 `docs/CONTRACT.md` 를 읽는다.

## 실행 방법

```bash
npm start
```

브라우저에서 http://127.0.0.1:8080 을 연다. 종료는 터미널에서 Ctrl+C.
포트가 이미 사용 중이면 `PORT=8081 npm start` 처럼 다른 포트를 쓴다(주소는 시작할 때 출력된다).
서버는 `index.html` 과 `src/*.js` 만 내보내고 같은 컴퓨터(127.0.0.1)에서만 접속된다. 설치할 의존성은 없다.

| 키 | 동작 |
|---|---|
| 방향키 ← → | 이동 |
| 방향키 ↓ | 앉기 |
| Z | 펀치 |
| X | 킥(공중에서는 점프킥) |
| Space | 점프 |
| P | 일시정지 / 재개 |
| Enter | 시작, 클리어·게임오버 뒤 재시작 |
| M | 음소거 / 해제 |

- 소리는 첫 키를 누른 뒤에 시작한다.
- 브라우저 탭을 벗어나면 일시정지한다. 돌아와서 P 를 누르면 이어진다.
- 한글 입력 상태에서도 조작된다(키의 글자가 아니라 물리 키 위치로 판정한다).

## 기술 조건

- HTML5 Canvas + 순수 JavaScript(ES 모듈). 런타임 외부 라이브러리와 빌드 도구는 쓰지 않는다.
- Node.js 20 이상(테스트 실행용).
- `src/` 의 모듈은 브라우저 전용 객체 없이 Node 에서 불러올 수 있어야 한다.

## 테스트

```bash
npm test
```

`node --test` 를 실행한다(Node 가 `tests/*.test.js` 를 찾는다). 설치할 의존성은 없다.
`tests/contract.test.js` 는 `src/config.js` 의 수치가 `docs/CONTRACT.md` 의 「기본 수치」 표와 같은지 대조하므로,
수치를 바꿀 때는 두 곳을 함께 바꾼다.

## 브라우저 스모크

```bash
npm run smoke            # 약 30초
npm run smoke -- --full  # 게임오버·재시작까지 포함, 약 2분
```

설치된 Google Chrome 을 headless 로 띄워 실제 키 입력으로 시작·이동·공격·일시정지·탭 전환·음소거·화면 맞춤과 콘솔 오류를 확인하고,
`docs/tasks/3.1/screens/` 에 화면 캡처를 남긴다. Node 22 이상과 Chrome 이 필요하다(`--chrome <경로>` 또는 환경 변수 `CHROME_PATH` 로 위치를 알려 줄 수 있다).
Chrome 이나 `WebSocket` 이 없으면 종료 코드 2 와 `미확인` 을 출력한다. `npm test` 에는 포함되지 않는다.
