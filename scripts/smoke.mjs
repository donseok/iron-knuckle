// 브라우저 스모크(작업 3.1): 설치된 Google Chrome 을 headless 로 띄워 실제 키 입력으로 게임을 조작하고 확인한다.
// 사용: node scripts/smoke.mjs [--full] [--chrome <경로>] [--shots <폴더>]   (npm run smoke)
//   --full  게임오버·재시작 시나리오(M11)까지 돈다(약 2분). 없으면 약 30초.
// 외부 패키지 없이 Node 내장(http 서버·fetch·WebSocket)과 Chrome DevTools Protocol 만 쓴다. Node 22 이상(전역 WebSocket)이 필요하다.
// 종료 코드: 0 = 실행한 항목 모두 통과, 1 = 하나라도 실패, 2 = 환경 없음(Chrome 또는 전역 WebSocket 이 없다).
// `미확인` 은 실패가 아니고 출력에 남는다. 게임 상태는 window.__game.snapshot()(읽기 전용 복제본)로만 읽는다.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer } from './serve.mjs'

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url))
const DEFAULT_SHOTS = join(REPO_ROOT, 'docs', 'tasks', '3.1', 'screens')
const MAC_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
/** 전체 제한 시간(ms). 넘으면 정리하고 실패한다 */
const LIMIT_MS = 5 * 60 * 1000
const LIMIT_FULL_MS = 10 * 60 * 1000

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Chrome 실행 파일을 찾는다. 순서: --chrome, 환경 변수 CHROME_PATH, macOS 기본 위치, 일반 리눅스 경로·PATH. 없으면 null */
export function findChrome({ chrome, env = process.env } = {}) {
  const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']
  const fromPath = (env.PATH ?? '').split(delimiter).filter(Boolean).flatMap((dir) => names.map((name) => join(dir, name)))
  const candidates = [
    chrome,
    env.CHROME_PATH,
    MAC_CHROME,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
    ...fromPath,
  ]
  return candidates.find((path) => path && existsSync(path)) ?? null
}

function parseArgs(argv) {
  const options = { full: false, chrome: undefined, shots: DEFAULT_SHOTS }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--full') options.full = true
    else if (arg === '--chrome') options.chrome = argv[++i]
    else if (arg === '--shots') options.shots = argv[++i]
    else throw new RangeError('알 수 없는 인자: ' + arg + ' (사용: --full, --chrome <경로>, --shots <폴더>)')
  }
  return options
}

// ── Chrome 실행과 DevTools Protocol ─────────────────────────────
/** Chrome 을 띄우고 브라우저 수준 WebSocket 주소를 기다린다. 표준 오류의 `DevTools listening on ws://…` 줄을 읽는다 */
function launchChrome(chromePath, profileDir) {
  const child = spawn(chromePath, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profileDir}`,
    '--no-first-run', '--no-default-browser-check', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] })
  const exited = new Promise((resolve) => child.once('exit', resolve))
  const wsUrl = new Promise((resolve, reject) => {
    let buffer = ''
    const timer = setTimeout(() => reject(new Error('Chrome 이 15초 안에 DevTools 주소를 알려 주지 않았다')), 15000)
    child.stderr.on('data', (chunk) => {
      buffer += chunk
      const match = buffer.match(/DevTools listening on (ws:\/\/\S+)/)
      if (match) {
        clearTimeout(timer)
        resolve(match[1])
        buffer = ''
      }
      if (buffer.length > 1e5) buffer = ''
    })
    child.once('error', (err) => { clearTimeout(timer); reject(err) })
    exited.then((code) => { clearTimeout(timer); reject(new Error('Chrome 이 먼저 종료했다(코드 ' + code + ')')) })
  })
  return { child, exited, wsUrl }
}

/** 브라우저 WebSocket 에 연결한 최소 CDP 클라이언트. send(method, params, sessionId) 와 이벤트 구독만 한다 */
function connectCdp(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    let lastId = 0
    const pending = new Map()
    const listeners = new Set()
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data)
      if (msg.id !== undefined) {
        const waiter = pending.get(msg.id)
        pending.delete(msg.id)
        if (!waiter) return
        if (msg.error) waiter.reject(new Error(waiter.method + ': ' + msg.error.message))
        else waiter.resolve(msg.result ?? {})
      } else {
        for (const listener of listeners) listener(msg)
      }
    })
    ws.addEventListener('close', () => {
      for (const waiter of pending.values()) waiter.reject(new Error('DevTools 연결이 닫혔다'))
      pending.clear()
    })
    ws.addEventListener('error', () => reject(new Error('DevTools WebSocket 연결 실패')))
    ws.addEventListener('open', () => resolve({
      send(method, params = {}, sessionId) {
        const id = ++lastId
        return new Promise((res, rej) => {
          pending.set(id, { resolve: res, reject: rej, method })
          ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
        })
      },
      on(listener) { listeners.add(listener); return () => listeners.delete(listener) },
      close() { try { ws.close() } catch { /* 이미 닫힘 */ } },
    }))
  })
}

/** 키 이름(event.code) → CDP 키 정보 */
const KEYS = {
  ArrowLeft: { key: 'ArrowLeft', vk: 37 },
  ArrowUp: { key: 'ArrowUp', vk: 38 },
  ArrowRight: { key: 'ArrowRight', vk: 39 },
  ArrowDown: { key: 'ArrowDown', vk: 40 },
  Space: { key: ' ', vk: 32 },
  Enter: { key: 'Enter', vk: 13 },
  KeyZ: { key: 'z', vk: 90 },
  KeyX: { key: 'x', vk: 88 },
  KeyP: { key: 'p', vk: 80 },
  KeyM: { key: 'm', vk: 77 },
}

// ── 결과 출력과 판정 ────────────────────────────────────────────
function createReporter(log) {
  const results = []
  /** 시나리오 하나를 돌려 결과 한 줄을 남긴다. 예외는 FAIL 이 된다 */
  async function scenario(id, title, run) {
    const fails = []
    const notes = []
    const ctx = {
      ok(condition, message) { if (!condition) fails.push(message) },
      note(message) { notes.push(message) },
      unconfirmed: null,
      partial: null,
    }
    try {
      await run(ctx)
    } catch (err) {
      fails.push('예외: ' + (err?.message ?? err))
    }
    const status = fails.length ? 'FAIL' : ctx.unconfirmed ? '미확인' : ctx.partial ? '부분 확인' : 'PASS'
    const detail = [...fails, ...(ctx.unconfirmed ? [`미확인(${ctx.unconfirmed})`] : []), ...(ctx.partial ? [`부분 확인(${ctx.partial})`] : []), ...notes]
    results.push({ id, status })
    log(`[${status}] ${id} ${title}` + (detail.length ? ' — ' + detail.join(' / ') : ''))
  }
  return { scenario, results }
}

// ── 메인 ────────────────────────────────────────────────────────
/** 스모크를 돌리고 종료 코드(0/1/2)를 돌려준다. import 만으로는 아무것도 실행되지 않는다 */
export async function main(argv = process.argv.slice(2), env = process.env, log = console.log, find = findChrome) {
  let options
  try {
    options = parseArgs(argv)
  } catch (err) {
    log(err.message)
    return 1
  }
  if (typeof WebSocket === 'undefined') {
    log('미확인(환경 없음: 전역 WebSocket 이 없다. Node 22 이상이 필요하다)')
    return 2
  }
  const chromePath = find({ chrome: options.chrome, env })
  if (!chromePath) {
    log('미확인(환경 없음: Chrome 을 찾지 못했다. --chrome <경로> 또는 환경 변수 CHROME_PATH 로 알려 준다)')
    return 2
  }

  const profileDir = mkdtempSync(join(tmpdir(), 'iron-knuckle-smoke-'))
  const resources = { server: null, chrome: null, cdp: null }
  let aborted = null
  const abort = new Promise((_, reject) => { aborted = reject })
  const timer = setTimeout(() => aborted(new Error('전체 제한 시간 초과')), options.full ? LIMIT_FULL_MS : LIMIT_MS)
  const onSignal = (name) => () => aborted(new Error(name + ' 로 중단됐다'))
  const onInt = onSignal('SIGINT')
  const onTerm = onSignal('SIGTERM')
  process.once('SIGINT', onInt)
  process.once('SIGTERM', onTerm)
  abort.catch(() => {}) // 아무도 기다리지 않을 때의 unhandled rejection 을 막는다

  let code = 1
  try {
    code = await Promise.race([runSmoke(options, chromePath, profileDir, resources, log), abort])
  } catch (err) {
    log('[FAIL] 스모크 중단 — ' + (err?.message ?? err))
    code = 1
  } finally {
    clearTimeout(timer)
    process.off('SIGINT', onInt)
    process.off('SIGTERM', onTerm)
    await shutdown(resources, profileDir)
  }
  return code
}

/** 정상·실패·중단 모두 같은 경로로 정리한다: Chrome 종료를 기다린 뒤 임시 프로필을 지우고 서버를 닫는다 */
async function shutdown({ server, chrome, cdp }, profileDir) {
  if (cdp) {
    await Promise.race([cdp.send('Browser.close').catch(() => {}), sleep(2000)])
    cdp.close()
  }
  if (chrome) {
    const { child, exited } = chrome
    let done = child.exitCode !== null || child.signalCode !== null
    exited.then(() => { done = true })
    if (!done) {
      await Promise.race([exited, sleep(3000)])
      if (!done) child.kill('SIGTERM')
      await Promise.race([exited, sleep(3000)])
      if (!done) child.kill('SIGKILL')
      await Promise.race([exited, sleep(3000)])
    }
  }
  rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  if (server) {
    server.closeAllConnections?.()
    await new Promise((resolve) => server.close(resolve))
  }
}

async function runSmoke(options, chromePath, profileDir, resources, log) {
  mkdirSync(options.shots, { recursive: true })
  const server = await startServer({ port: 0 })
  resources.server = server
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  log(`스모크 시작: ${baseUrl} (Chrome: ${chromePath})${options.full ? ' --full' : ''}`)

  resources.chrome = launchChrome(chromePath, profileDir)
  const cdp = await connectCdp(await resources.chrome.wsUrl)
  resources.cdp = cdp

  // ── 오류 수집: 페이지를 열기 전에 켜 두고 끝까지 모은다 ──
  const problems = []
  const warnings = []
  const allowedUrl = (url) => url.startsWith(baseUrl + '/') || url === baseUrl || url.startsWith('data:') || url.startsWith('about:')
  const collect = (sessionId) => cdp.on((msg) => {
    if (msg.sessionId !== sessionId) return
    const p = msg.params ?? {}
    switch (msg.method) {
      case 'Runtime.exceptionThrown':
        problems.push('예외: ' + (p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text))
        break
      case 'Runtime.consoleAPICalled': {
        const text = (p.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ')
        if (p.type === 'error') problems.push('console.error: ' + text)
        else if (p.type === 'warning') (text.includes('AudioContext') ? problems : warnings).push('console.warn: ' + text)
        break
      }
      case 'Log.entryAdded': {
        const { level, text, url } = p.entry ?? {}
        if (level === 'error') problems.push(`로그 오류: ${text} ${url ?? ''}`)
        else if (level === 'warning') (String(text).includes('AudioContext') ? problems : warnings).push('로그 경고: ' + text)
        break
      }
      case 'Network.responseReceived':
        if (p.response?.status >= 400) problems.push(`응답 ${p.response.status}: ${p.response.url}`)
        break
      case 'Network.loadingFailed':
        if (!p.canceled) problems.push(`요청 실패: ${p.errorText}`)
        break
      case 'Network.requestWillBeSent':
        if (!allowedUrl(p.request?.url ?? '')) problems.push('외부 요청: ' + p.request.url)
        break
      default:
    }
  })

  const shots = []
  /** 탭 하나를 열어 조작 도구를 묶어 돌려준다 */
  async function openPage() {
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true })
    const send = (method, params) => cdp.send(method, params, sessionId)
    collect(sessionId)
    for (const domain of ['Runtime', 'Log', 'Network', 'Page']) await send(domain + '.enable')
    const viewport = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await viewport(1280, 720)

    const evaluate = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (r.exceptionDetails) throw new Error('evaluate 실패: ' + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text))
      return r.result.value
    }
    const key = (type, code, extra = {}) => send('Input.dispatchKeyEvent', {
      type, code, key: KEYS[code].key, windowsVirtualKeyCode: KEYS[code].vk, ...extra,
    })
    const page = {
      targetId,
      sessionId,
      send,
      evaluate,
      viewport,
      async open(url) {
        const loaded = new Promise((resolve) => {
          const off = cdp.on((msg) => { if (msg.sessionId === sessionId && msg.method === 'Page.loadEventFired') { off(); resolve() } })
        })
        await send('Page.navigate', { url })
        await loaded
      },
      /** 게임 상태의 복제본({ world, audio, steps, frames, draws }) */
      snap: () => evaluate('window.__game.snapshot()'),
      /** cond(문자열 식, 변수 s = snapshot)가 참이 될 때까지 기다린다. { ok, s } */
      waitFor: (cond, timeoutMs = 5000) => evaluate(`new Promise((resolve) => {
        const t0 = Date.now()
        const tick = () => {
          const s = window.__game.snapshot()
          let ok = false
          try { ok = Boolean(${cond}) } catch { ok = false }
          if (ok || Date.now() - t0 > ${timeoutMs}) return resolve({ ok, s })
          setTimeout(tick, 25)
        }
        tick()
      })`),
      down: (code, extra) => key('rawKeyDown', code, extra),
      up: (code, extra) => key('keyUp', code, extra),
      async tap(code, extra, holdMs = 50) {
        await page.down(code, extra)
        await sleep(holdMs)
        await page.up(code, extra)
      },
      /** 상태 기록기: 그리는 프레임마다 플레이어 state 와 최소 y 를 모은다(짧은 동작을 놓치지 않으려는 것) */
      recStart: () => evaluate(`(() => {
        window.__rec = { states: [], minY: Infinity }
        if (!window.__recLoop) {
          window.__recLoop = true
          const loop = () => {
            const p = window.__game.snapshot().world.player
            if (!window.__rec.states.includes(p.state)) window.__rec.states.push(p.state)
            window.__rec.minY = Math.min(window.__rec.minY, p.y)
            requestAnimationFrame(loop)
          }
          loop()
        }
        return true
      })()`),
      recGet: () => evaluate('window.__rec'),
      async screenshot(name) {
        const { data } = await send('Page.captureScreenshot', { format: 'png' })
        writeFileSync(join(options.shots, name), Buffer.from(data, 'base64'))
        shots.push(name)
      },
      close: () => cdp.send('Target.closeTarget', { targetId }).catch(() => {}),
    }
    return page
  }

  /** 새 게임을 연다: 페이지를 열고 __game 훅이 뜰 때까지 기다린다 */
  async function startPage() {
    const page = await openPage()
    await page.open(baseUrl + '/')
    const ready = await page.waitFor('s.frames > 0', 8000).catch(() => ({ ok: false }))
    return { page, ready: ready.ok }
  }

  const { scenario, results } = createReporter(log)
  const { page, ready } = await startPage()
  /** 직전 시나리오에서 죽어 gameover 가 되어 있으면 Enter 로 새 게임을 시작한다(--full 의 M11 검증과 섞이지 않게 그 사실을 남긴다) */
  const ensurePlaying = async (t) => {
    const s = await page.snap()
    if (s.world.status === 'gameover' || s.world.status === 'clear') {
      await page.tap('Enter')
      await page.waitFor("s.world.status === 'playing'", 2000)
      t.note('이전 시나리오에서 ' + s.world.status + ' 가 되어 Enter 로 새 게임을 시작했다')
      return true
    }
    return false
  }
  /** → 를 눌러 player.x 가 목표 이상이 될 때까지 걷는다 */
  const walkTo = async (x) => {
    await page.down('ArrowRight')
    const r = await page.waitFor(`s.world.player.x >= ${x}`, 15000)
    await page.up('ArrowRight')
    return r
  }

  await scenario('M1', '로드: 오류 없이 title 이 뜨고 키 전에는 소리를 시작하지 않는다', async (t) => {
    t.ok(ready, '__game 훅이 뜨지 않았다')
    const s = await page.snap()
    t.ok(s.world.status === 'title', 'status=' + s.world.status)
    t.ok(s.audio.started === false, '키 입력 전에 소리가 시작됐다')
    const canvas = await page.evaluate("(() => { const c = document.getElementById('game'); return { w: c.width, h: c.height, n: document.querySelectorAll('canvas').length } })()")
    t.ok(canvas.w === 640 && canvas.h === 360 && canvas.n === 1, `canvas ${canvas.w}x${canvas.h} 개수 ${canvas.n}`)
    await page.screenshot('01-title.png')
  })

  await scenario('M2', '시작과 고정 간격: Enter 로 playing, 소리 시작, 2초에 갱신 100~130회', async (t) => {
    await page.tap('Enter')
    const r = await page.waitFor("s.world.status === 'playing'", 3000)
    t.ok(r.ok, 'Enter 뒤 status=' + r.s.world.status)
    t.ok(r.s.audio.started === true, '키 뒤 소리가 시작되지 않았다')
    const a = await page.snap()
    await sleep(2000)
    const b = await page.snap()
    const steps = b.steps - a.steps
    const frames = b.frames - a.frames
    t.ok(steps >= 100 && steps <= 130, `2초 동안 갱신 ${steps}회(기대 100~130)`)
    t.ok(frames >= 30, `2초 동안 그린 프레임 ${frames}`)
    await page.screenshot('02-playing.png')
  })

  await scenario('M3', '이동·카메라·점프·앉기', async (t) => {
    await page.recStart()
    const x0 = (await page.snap()).world.player.x
    await page.down('ArrowRight')
    await sleep(1000)
    const s1 = await page.snap()
    const dx = s1.world.player.x - x0
    t.ok(dx >= 60 && dx <= 220, `→ 1초 이동량 ${dx.toFixed(1)}(기대 60~220)`)
    t.ok(s1.world.player.facing === 1, 'facing=' + s1.world.player.facing)
    const far = await page.waitFor('s.world.player.x > 340', 6000)
    await page.up('ArrowRight')
    t.ok(far.ok, 'x 가 340 을 넘지 못했다')
    const w = far.s.world
    const expected = Math.min(2560, Math.max(0, w.player.x - 320))
    t.ok(Math.abs(w.cameraX - expected) < 1e-6, `같은 snapshot 에서 cameraX=${w.cameraX} 기대 ${expected}`)
    t.ok(w.cameraX > 0, '카메라가 따라 움직였다')
    await sleep(150)
    await page.screenshot('03-camera.png')

    await page.recStart()
    await page.tap('Space')
    await sleep(900)
    const jump = await page.recGet()
    t.ok(jump.states.includes('jump') && jump.minY < 300, `점프: states=${jump.states} 최소 y=${jump.minY}`)
    const landed = await page.waitFor("s.world.player.state !== 'jump' && s.world.player.y === 300", 2000)
    t.ok(landed.ok, '착지하지 않았다')

    await page.down('ArrowDown')
    const crouch = await page.waitFor("s.world.player.state === 'crouch'", 1500)
    await page.up('ArrowDown')
    t.ok(crouch.ok, '↓ 를 누르는 동안 crouch 가 아니다: ' + crouch.s.world.player.state)
  })

  await scenario('M4', '공격과 한글 입력: Z 펀치, X 킥, key=ㅋ·code=KeyZ 도 펀치', async (t) => {
    for (const [label, code, extra, expected] of [
      ['Z', 'KeyZ', undefined, 'punch'],
      ['X', 'KeyX', undefined, 'kick'],
      ['한글 ㅋ', 'KeyZ', { key: 'ㅋ' }, 'punch'],
    ]) {
      await page.waitFor("s.world.player.state === 'idle' || s.world.player.state === 'walk'", 2000)
      await page.recStart()
      await page.tap(code, extra)
      await sleep(450)
      const rec = await page.recGet()
      t.ok(rec.states.includes(expected), `${label}: states=${rec.states} 기대 ${expected}`)
    }
  })

  await scenario('M5', '적 등장·처치: x ≥ 300 에서 적 2마리 이상, Z 연타로 점수 100 이상', async (t) => {
    if (await ensurePlaying(t)) await walkTo(310)
    const spawn = await page.waitFor('s.world.enemies.length >= 2', 5000)
    t.ok(spawn.ok, '적이 2마리 이상 나오지 않았다(' + spawn.s.world.enemies.length + ')')
    const visible = await page.waitFor('s.world.enemies.some((e) => e.x - s.world.cameraX < 560)', 15000)
    if (!visible.ok) t.note('적이 화면 안으로 들어오지 않아 그대로 캡처')
    await page.screenshot('04-enemies.png')
    const deadline = Date.now() + 25000
    let score = 0
    while (Date.now() < deadline) {
      const s = await page.snap()
      score = s.world.score
      if (score >= 100) break
      if (s.world.status === 'gameover') {
        t.note('싸우던 중 gameover 가 되어 Enter 로 새 게임을 시작하고 다시 걸어 나갔다')
        await page.tap('Enter')
        await page.waitFor("s.world.status === 'playing'", 2000)
        await walkTo(310)
      }
      await page.tap('KeyZ')
      await sleep(300)
    }
    t.ok(score >= 100, `25초 안에 score ${score}`)
  })

  await scenario('M6', '일시정지: P 로 멈추고 0.5초 동안 아무것도 변하지 않으며 다시 P 로 재개', async (t) => {
    await ensurePlaying(t)
    await page.tap('KeyP')
    const paused = await page.waitFor("s.world.status === 'paused'", 2000)
    t.ok(paused.ok, 'P 뒤 status=' + paused.s.world.status)
    const a = paused.s.world
    await sleep(500)
    const b = (await page.snap()).world
    t.ok(b.time === a.time, `time ${a.time} → ${b.time}`)
    t.ok(b.player.x === a.player.x, `player.x ${a.player.x} → ${b.player.x}`)
    t.ok(JSON.stringify(b.enemies.map((e) => e.x)) === JSON.stringify(a.enemies.map((e) => e.x)), '적 위치가 달라졌다')
    await page.screenshot('05-paused.png')
    await page.tap('KeyP')
    const back = await page.waitFor("s.world.status === 'playing'", 2000)
    t.ok(back.ok, '다시 P 뒤 status=' + back.s.world.status)
    await sleep(300)
    t.ok((await page.snap()).world.time > b.time, '재개 뒤 time 이 다시 늘지 않는다')
  })

  await scenario('M7', '탭 벗어남: 일시정지되고, 돌아와도 자동 재개되지 않으며, P 로 재개', async (t) => {
    await ensurePlaying(t)
    const other = await cdp.send('Target.createTarget', { url: 'about:blank' })
    await cdp.send('Target.activateTarget', { targetId: other.targetId })
    const hidden = await page.waitFor("document.visibilityState === 'hidden'", 3000).catch(() => ({ ok: false }))
    if (hidden.ok) {
      const paused = await page.waitFor("s.world.status === 'paused'", 3000)
      t.ok(paused.ok, '탭을 벗어났는데 status=' + paused.s.world.status)
      await cdp.send('Target.activateTarget', { targetId: page.targetId })
      const visible = await page.waitFor("document.visibilityState === 'visible'", 3000)
      t.ok(visible.ok, '돌아오지 못했다')
      await sleep(500)
      const still = (await page.snap()).world.status
      t.ok(still === 'paused', '돌아온 뒤 자동 재개됐다: ' + still)
    } else {
      // 실제 전환이 안 일어나면 합성 visibilitychange 로 대신한다
      await cdp.send('Target.activateTarget', { targetId: page.targetId })
      await page.evaluate(`(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
        document.dispatchEvent(new Event('visibilitychange'))
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
      })()`)
      const paused = await page.waitFor("s.world.status === 'paused'", 3000)
      t.ok(paused.ok, '합성 visibilitychange 뒤 status=' + paused.s.world.status)
      t.partial = '실제 탭 전환이 일어나지 않아 합성 이벤트로 확인'
    }
    await page.tap('KeyP')
    const resumed = await page.waitFor("s.world.status === 'playing'", 2000)
    t.ok(resumed.ok, 'P 로 재개되지 않았다: ' + resumed.s.world.status)
    await cdp.send('Target.closeTarget', { targetId: other.targetId }).catch(() => {})
  })

  await scenario('M8', '음소거: M 으로 켜고 한 번 더 누르면 해제', async (t) => {
    await page.tap('KeyM')
    const on = await page.waitFor('s.audio.muted === true', 2000)
    t.ok(on.ok, 'M 뒤 muted=' + on.s.audio.muted)
    await page.tap('KeyM')
    const off = await page.waitFor('s.audio.muted === false', 2000)
    t.ok(off.ok, '다시 M 뒤 muted=' + off.s.audio.muted)
  })

  await scenario('M9', '스크롤 방지: 방향키·Space 는 막고 Z·Enter·P·M 은 막지 않는다', async (t) => {
    await page.evaluate(`(() => {
      window.__probe = []
      window.addEventListener('keydown', (e) => window.__probe.push({ code: e.code, prevented: e.defaultPrevented }))
      return true
    })()`)
    const order = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyZ', 'Enter', 'KeyP', 'KeyP', 'KeyM', 'KeyM']
    for (const code of order) {
      await page.tap(code)
      await sleep(120)
    }
    const probe = await page.evaluate('window.__probe')
    const find = (code) => probe.filter((p) => p.code === code)
    for (const code of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']) {
      t.ok(find(code).length > 0 && find(code).every((p) => p.prevented), code + ' 가 막히지 않았다')
    }
    for (const code of ['KeyZ', 'Enter', 'KeyP', 'KeyM']) {
      t.ok(find(code).length > 0 && find(code).every((p) => !p.prevented), code + ' 가 막혔다')
    }
    const scroll = await page.evaluate('({ x: window.scrollX, y: window.scrollY })')
    t.ok(scroll.x === 0 && scroll.y === 0, `스크롤 위치 ${scroll.x},${scroll.y}`)
    const s = await page.snap()
    t.ok(s.world.status === 'playing' || s.world.status === 'gameover', 'P 두 번 뒤 status=' + s.world.status)
    t.ok(s.audio.muted === false, 'M 두 번 뒤 muted=' + s.audio.muted)
  })

  await scenario('M10', '화면 맞춤: 창 크기가 달라도 16:9 를 유지하고 보간 없이 확대', async (t) => {
    for (const [width, height, shot] of [[1000, 500, '06-wide.png'], [500, 800, '07-narrow.png']]) {
      await page.viewport(width, height)
      await sleep(400)
      const m = await page.evaluate(`(() => {
        const c = document.getElementById('game')
        const r = c.getBoundingClientRect()
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height,
          aw: c.width, ah: c.height, iw: window.innerWidth, ih: window.innerHeight, ir: getComputedStyle(c).imageRendering }
      })()`)
      const label = `${width}x${height}`
      t.ok(Math.abs(m.w / m.h - 16 / 9) / (16 / 9) < 0.005, `${label}: 가로세로비 ${(m.w / m.h).toFixed(4)}`)
      t.ok(m.left >= -0.5 && m.top >= -0.5 && m.right <= m.iw + 0.5 && m.bottom <= m.ih + 0.5, `${label}: 뷰포트 밖으로 나갔다`)
      t.ok(m.aw === 640 && m.ah === 360, `${label}: canvas 속성 ${m.aw}x${m.ah}`)
      t.ok(m.ir === 'pixelated' || m.ir === 'crisp-edges', `${label}: image-rendering=${m.ir}`)
      await page.screenshot(shot)
    }
    await page.viewport(1280, 720)
    await sleep(200)
  })

  if (options.full) {
    await scenario('M11', '게임오버와 재시작 뒤 점수·목숨·적 등장 초기화(--full)', async (t) => {
      await page.close()
      const fresh = await startPage()
      const p = fresh.page
      await p.tap('Enter')
      await p.waitFor("s.world.status === 'playing'", 3000)
      await p.down('ArrowRight')
      await p.waitFor('s.world.player.x >= 310', 15000)
      await p.up('ArrowRight')
      // 제자리에서 Z 연타로 점수를 낸다
      const fightEnd = Date.now() + 40000
      while (Date.now() < fightEnd && (await p.snap()).world.score < 100) {
        await p.tap('KeyZ')
        await sleep(300)
      }
      t.ok((await p.snap()).world.score >= 100, '점수를 내지 못했다')
      // 입력을 멈추고 gameover 를 기다린다. 적이 없으면 걸어서 다음 웨이브를 부른다
      const waitEnd = Date.now() + 150000
      let over = false
      while (Date.now() < waitEnd) {
        const s = (await p.snap()).world
        if (s.status === 'gameover') { over = true; break }
        if (s.enemies.filter((e) => !e.dead).length === 0) {
          await p.down('ArrowRight')
          await p.waitFor('s.world.enemies.length > 0 || s.world.status === "gameover"', 8000)
          await p.up('ArrowRight')
        }
        await sleep(500)
      }
      const dead = (await p.snap()).world
      t.ok(over && dead.status === 'gameover' && dead.lives === 0, `gameover 에 이르지 못했다: status=${dead.status} lives=${dead.lives}`)
      await p.screenshot('08-gameover.png')
      await p.tap('Enter')
      const restarted = await p.waitFor("s.world.status === 'playing'", 3000)
      const w = restarted.s.world
      t.ok(restarted.ok, '재시작 뒤 status=' + w.status)
      t.ok(w.score === 0 && w.lives === 3 && w.player.hp === 100 && w.player.x === 80, `점수 ${w.score} 목숨 ${w.lives} hp ${w.player.hp} x ${w.player.x}`)
      t.ok(w.enemies.length === 0 && w.bossSpawned === false && w.cameraX === 0, `적 ${w.enemies.length} 보스 ${w.bossSpawned} 카메라 ${w.cameraX}`)
      await p.screenshot('09-restart.png')
      await p.down('ArrowRight')
      const again = await p.waitFor('s.world.player.x > 300 && s.world.enemies.length >= 2', 15000)
      await p.up('ArrowRight')
      t.ok(again.ok, '재시작 뒤 x > 300 에서 적이 다시 나오지 않았다(' + again.s.world.enemies.length + ')')
      await p.waitFor('s.world.enemies.some((e) => e.x - s.world.cameraX < 560)', 8000)
      await p.screenshot('10-wave-again.png')
    })
  }

  await scenario('M12', '최종: 콘솔 오류·예외·실패 요청·외부 요청·AudioContext 경고 0, 스크린샷이 PNG', async (t) => {
    t.ok(problems.length === 0, `수집된 오류 ${problems.length}건: ` + problems.slice(0, 5).join(' | '))
    if (warnings.length) t.note(`경고 ${warnings.length}건(실패 아님): ` + warnings.slice(0, 3).join(' | '))
    for (const name of shots) {
      const file = readFileSync(join(options.shots, name))
      t.ok(file.subarray(0, 8).equals(PNG_SIGNATURE) && file.length > 100, name + ' 이 PNG 가 아니다')
    }
    t.note(`스크린샷 ${shots.length}장: ${shots.join(', ')}`)
  })

  const counts = results.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] ?? 0) + 1 }), {})
  log('요약: ' + Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', '))
  return exitCodeOf(results)
}

/** 종료 코드: 실패가 하나라도 있으면 1, 아니면 0(`미확인`·`부분 확인` 은 실패가 아니다). 환경이 없는 경우(2)는 main 이 따로 돌려준다 */
export function exitCodeOf(results) {
  return results.some((r) => r.status === 'FAIL') ? 1 : 0
}

/** `node scripts/smoke.mjs` 로 직접 실행했는지(import 하면 아무것도 하지 않는다) */
function isMain() {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
}
if (isMain()) process.exitCode = await main()
