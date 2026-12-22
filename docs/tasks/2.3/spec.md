# 2.3 타격 판정·체력·점수 개발
> 주문: 72a25dd4-6573-40ff-8e15-cec04cb5de80 · stage: ip · tags: agent
> depends: -
> claim 시점 스냅샷(정본은 D-Flow DB). external_ref 가 없어 dflow.sh 가 캐시를 쓰지 않아 오케스트레이터가 show 응답으로 만들었다.

## 목표
공격과 투사체의 충돌을 판정하고 체력, 목숨, 점수, 승패를 처리한다.

## 선행 작업
1.1. `docs/CONTRACT.md`와 `src/config.js`를 먼저 읽고 그대로 따른다. 규격을 바꿔야 하면 직접 고치지 말고 결정 대기로 보고한다.

## 산출물
- `src/combat.js`: `resolveCombat(world, dt)`, `getBodyBox(entity)`, `boxesOverlap(a, b)`
- `tests/combat.test.js`

## 판정
- 몸 상자: `{x: x - w/2, y: y - h, w, h}`. 앉은 플레이어는 높이 36
- 투사체 상자는 중심 기준이다. 변이 맞닿기만 한 경우는 충돌이 아니다.
- attack.active가 true이고 상자가 겹치면 명중. 한 공격은 같은 대상을 한 번만 때린다(hitIds에 대상 id 기록).
- 플레이어 공격은 여러 적을 동시에 때릴 수 있다. 적끼리는 때리지 않는다.
- 처리 순서: invuln 감소 → 플레이어 공격 → 적 공격 → 투사체. 먼저 처치된 적의 공격은 무효

## 결과 처리
- 명중: damage만큼 hp 감소(0 미만 없음), 공격자 반대쪽으로 넉백, state = hurt, stateTime = 0, attack = null
- boss는 hp만 줄고 넉백, hurt, attack 취소가 없다.
- 적을 맞히면 hit, 플레이어가 맞으면 playerHurt 이벤트를 넣는다. 위치는 대상의 몸 중앙
- 플레이어는 맞은 뒤 0.8초 무적(invuln). 무적이면 피해가 없다. 맞은 투사체는 dead = true
- 적 hp 0: dead = true, state = down, stateTime = 0, attack = null, 점수를 한 번만 더하고 enemyDown 이벤트
- boss 처치: status = clear, clear 이벤트
- 플레이어 hp 0: lives 1 감소. 남아 있으면 hp 100, 무적 2초로 그 자리에서 계속한다. 0이면 state = down, status = gameover, gameover 이벤트
- clear와 gameover가 같은 프레임에 일어나면 clear가 우선한다.
- status가 playing이 아니면 아무 것도 하지 않는다.

## 제약
- 자기 산출물 파일만 수정한다. 적이나 투사체를 배열에서 빼지 않는다(2.2 담당).
- 2.1과 2.2 없이 가짜 world로 테스트한다.

## 수용 기준
- [ ] 같은 공격이 여러 프레임 겹쳐도 피해는 한 번만 들어간다.
- [ ] 무적 시간에는 피해가 없고, 끝나면 다시 맞는다.
- [ ] 앉으면 머리 높이의 공격을 피한다.
- [ ] 적별 점수가 처치 1회당 한 번만 오른다.
- [ ] 목숨 감소, gameover, 보스 처치 clear가 설명대로 동작한다.
- [ ] 위 항목을 확인하는 테스트가 있고 `npm test`가 통과한다.

## 범위 제외
이동, AI, HUD 표시, 소리
