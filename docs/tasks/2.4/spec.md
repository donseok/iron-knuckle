# 2.4 배경·도트 그래픽·효과음 제작

> D-Flow 주문 3c9b73ee-98a7-4f26-ba75-8488fa9f4c82 · claim 시점 명세 스냅샷(정본은 D-Flow DB)

## 목표
열연공장 배경, 캐릭터 도트 그래픽, HUD, 효과음을 코드로 만든다.

## 선행 작업
1.1. `docs/CONTRACT.md`와 `src/config.js`를 먼저 읽고 그대로 따른다. 규격을 바꿔야 하면 직접 고치지 말고 결정 대기로 보고한다.

## 산출물
- `src/sprites.js`: 문자열 배열과 색상표로 만든 도트 그림
- `src/render.js`: `drawWorld(ctx, world)`
- `src/audio.js`: `initAudio()`, `playEvents(events)`
- `tools/preview.html`: 모든 캐릭터 상태와 효과음을 확인하는 화면
- `tests/render.test.js`

## 그래픽
- 배경: 가열로, 압연 롤, 붉게 달은 강판, 배관, 경고등이 있는 열연공장. 원경과 근경 2겹으로 카메라 속도의 0.4배와 1배로 움직인다. 실제 회사 로고나 이름은 넣지 않는다.
- 플레이어: 안전모와 작업복 차림의 새 캐릭터. idle, walk(2장 이상), jump, crouch, punch, kick, jumpkick, hurt, down
- 적: 서로 윤곽과 색이 구분되는 공장 로봇 grunt, thrower, boss. walk, 공격, hurt, down
- facing이 -1이면 좌우를 뒤집고, 발 중앙 좌표에 맞춰 그린다.
- 무적 중에는 깜빡이고, 투사체는 눈에 잘 띄는 색으로 그린다.
- HUD: hp 막대, 목숨, 점수, 보스 hp 막대(등장한 뒤)
- status별 안내: 제목과 조작법, 일시정지, 클리어와 점수, 게임오버와 재시작 안내. 문구는 한국어
- 조작 안내: 방향키 이동·앉기, Z 펀치, X 킥, Space 점프, P 일시정지, Enter 시작·재시작, M 음소거

## 소리
- WebAudio로 합성한다. 규격의 모든 event type에 효과음을 하나씩 둔다.
- 배경음악은 새로 만든 8마디 반복곡. `setMuted(value)`도 제공한다.
- 초기화 전이나 AudioContext가 없는 환경에서도 오류를 내지 않는다.

## 제약
- 외부 이미지, 음원, 글꼴을 내려받거나 가져오지 않는다. 기존 게임의 캐릭터, 화면, 음악을 따라 하지 않는다.
- 자기 산출물 파일만 수정한다. world 값을 바꾸지 않는다.
- 화면 전체가 빠르게 번쩍이는 효과를 쓰지 않는다.

## 수용 기준
- [ ] 모든 kind와 state 조합이 오류 없이 그려진다. 없는 그림은 idle로 대체한다.
- [ ] 가짜 ctx로 5개 status의 `drawWorld`를 실행하는 테스트가 있고, 실행 전후 world가 같다.
- [ ] Node에서 audio.js를 불러와 `playEvents`를 불러도 오류가 없다.
- [ ] preview.html에서 캐릭터 4종과 모든 효과음을 확인할 수 있다.
- [ ] 외부 주소로 나가는 요청이 없다.
- [ ] `npm test`가 통과한다.

## 범위 제외
조작, AI, 판정, 게임 루프
