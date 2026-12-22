// 키보드 입력 변환(작업 3.1): 브라우저 키 이벤트(event.code)를 규격의 input 으로 바꾼다.
// 규격(docs/CONTRACT.md)의 input 6개 필드에 3.1 이 시작·일시정지·음소거 3개(startPressed, pausePressed, mutePressed)를 더한다.
// 이 파일은 DOM 을 직접 읽지 않는다 — 이벤트 모양 객체만 받으므로 Node 에서도 불러와 시험할 수 있다.

/** event.code → 동작 이름. 한글 입력 상태에서도 code 는 물리 키(KeyZ)라서 key 가 아니라 code 로만 판정한다 */
export const KEY_MAP = Object.freeze({
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowDown: 'down',
  KeyZ: 'punch',
  KeyX: 'kick',
  Space: 'jump',
  KeyP: 'pause',
  Enter: 'start',
  KeyM: 'mute',
})

/** 브라우저 기본 동작(스크롤)을 막을 키. ArrowUp 은 게임에서 쓰지 않지만 스크롤은 막는다 */
export const PREVENT_DEFAULT_CODES = Object.freeze(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'])

/** 동작 이름 → sample() 의 필드 이름 */
const FIELD = Object.freeze({
  left: 'left',
  right: 'right',
  down: 'down',
  jump: 'jumpPressed',
  punch: 'punchPressed',
  kick: 'kickPressed',
  start: 'startPressed',
  pause: 'pausePressed',
  mute: 'mutePressed',
})
/** 누르고 있는 동안 true 인 동작. 나머지는 누른 첫 갱신에만 true(Pressed) */
const HOLD = new Set(['left', 'right', 'down'])

/** 9개 필드가 모두 false 인 새 input */
export function emptyInput() {
  return {
    left: false,
    right: false,
    down: false,
    jumpPressed: false,
    punchPressed: false,
    kickPressed: false,
    startPressed: false,
    pausePressed: false,
    mutePressed: false,
  }
}

/** 눌린 키를 모았다가 sample() 로 한 갱신 분의 input 을 내준다. 인스턴스마다 독립이다 */
export function createInput() {
  /** 지금 눌려 있는 물리 키 */
  const held = new Set()
  /** 마지막 sample() 뒤에 새로 눌린 Pressed 동작의 필드 */
  const pending = new Set()

  return {
    keyDown(code, repeat = false) {
      if (!Object.hasOwn(KEY_MAP, code)) return
      // 이미 눌려 있는 키의 keydown 은 새 입력이 아니다
      if (held.has(code)) return
      const hold = HOLD.has(KEY_MAP[code])
      // 자동 반복도 새 입력이 아니다(Pressed 는 되풀이되지 않는다). 단 hold 키는 눌림을 되살린다 —
      // 키를 누른 채 창이 포커스를 잃었다 돌아오면 reset 으로 비워진 뒤 브라우저가 반복 keydown 만 보내기 때문이다
      if (repeat && !hold) return
      held.add(code)
      if (!hold) pending.add(FIELD[KEY_MAP[code]])
    },
    keyUp(code) {
      held.delete(code)
    },
    /** 창이 포커스를 잃을 때: 눌린 키와 아직 읽지 않은 Pressed 를 모두 버린다 */
    reset() {
      held.clear()
      pending.clear()
    },
    /** 갱신 한 번에 한 번만 부른다. Pressed 는 여기서 읽히면서 비워진다 */
    sample() {
      const input = emptyInput()
      for (const [code, action] of Object.entries(KEY_MAP)) {
        if (HOLD.has(action) && held.has(code)) input[FIELD[action]] = true
      }
      for (const field of pending) input[field] = true
      pending.clear()
      return input
    },
  }
}

/**
 * keydown·keyup 이벤트 모양 객체({ type, code, repeat, ctrlKey, metaKey, altKey, preventDefault })를 input 에 연결한다.
 * 게임이 쓰는 키(또는 스크롤 키)를 처리했으면 true. 모르는 코드나 code 가 없는 이벤트는 던지지 않고 false.
 */
export function handleKeyEvent(input, event) {
  const code = event?.code
  if (typeof code !== 'string') return false
  const used = Object.hasOwn(KEY_MAP, code) || PREVENT_DEFAULT_CODES.includes(code)

  if (event.type === 'keyup') {
    // 수정키를 누른 채 뗀 키도 뗀 것으로 친다(눌린 채로 남으면 안 된다)
    input.keyUp(code)
    return used
  }
  if (event.type !== 'keydown') return false
  // Cmd+Z, Cmd+P, Alt+← 같은 브라우저 단축키는 가로채지 않는다
  if (event.ctrlKey || event.metaKey || event.altKey) return false
  if (!used) return false
  // 키를 누른 채 자동 반복되는 keydown 에서도 막는다(스크롤되면 안 된다)
  if (PREVENT_DEFAULT_CODES.includes(code)) event.preventDefault()
  input.keyDown(code, event.repeat === true)
  return true
}
