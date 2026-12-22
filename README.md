# iron-knuckle
아이언 너클: 열연공장 대소동 - 열연공장을 배경으로 한 오리지널 횡스크롤 격투 액션 웹게임 (HTML5 Canvas + JavaScript)

## 폴더 구조

```
docs/
  CONTRACT.md     모듈 연결 규격 — 화면·좌표, 데이터 구조, 모듈 함수, 필드별 책임, 기본 수치
src/
  config.js       공유 상수(화면·좌표, 기본 수치, 열거 값)
  world.js        createWorld(), createEntity(props), nextId()
  player.js       (2.1) createPlayer(), updatePlayer(world, input, dt)
  enemies.js      (2.2) updateEnemies(world, dt)
  combat.js       (2.3) resolveCombat(world, dt)
  render.js       (2.4) drawWorld(ctx, world)
  audio.js        (2.4) initAudio(), playEvents(events)
tests/
  *.test.js       node:test 테스트
```

괄호 안 번호의 파일은 해당 작업에서 만든다. 모듈을 만들기 전에 `docs/CONTRACT.md` 를 읽는다.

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
