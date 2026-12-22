# iron-knuckle — 작업 규칙

- 사용자에게 보이는 글은 한국어로 쓴다 — 답변, 질문, 진행 중의 짧은 안내, 끝 보고 모두.
- 모듈을 만들거나 고치기 전에 `docs/CONTRACT.md` 를 읽는다. 여러 모듈이 같이 쓰는 수치는
  `src/config.js` 와 CONTRACT.md 의 「기본 수치」 표에 같이 둔다(`tests/contract.test.js` 가 대조한다).
- 테스트는 `npm test`(`node --test`)다. 다른 명령으로 바꿔 확인하지 않는다 — 실패하면 그 사실을 보고한다.
- 모듈을 합쳐야 드러나는 문제는 `tests/integration.test.js` 에 실제 모듈을 함께 돌리는 시험으로 남긴다.
- D-Flow 작업은 `/dflow-dev` 로 개발한다. `/dflow-work` 는 조회·착수·보고에만 쓴다 —
  `/dflow-work` 로 개발까지 하면 `docs/tasks/<작업>/state.json` 이 없어 승인 뒤 자동 병합이 되지 않는다.
