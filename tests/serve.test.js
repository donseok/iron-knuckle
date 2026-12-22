// 로컬 서버(작업 3.1) 시험: scripts/serve.mjs. 시험마다 임시 포트(port: 0)로 띄우고 닫는다 — 8080 에 기대지 않는다.
// 경로 탈출 시험은 fetch 가 `..` 를 정규화해 버리므로 node:http 의 request 로 원시 경로를 보낸다.
// 비밀 파일 시험은 실제 .env 를 읽지 않고 임시 폴더에 비밀 문자열이 든 파일을 만들어 root 로 넘긴다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HOST, DEFAULT_PORT, resolvePort, startServer } from '../scripts/serve.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SECRET = 'TOP-SECRET-VALUE-3.1'

/** 서버를 띄워 fn 에 주소를 넘기고 끝나면 닫는다 */
async function withServer(fn, options = {}) {
  const server = await startServer({ port: 0, ...options })
  const { port } = server.address()
  try {
    return await fn(`http://127.0.0.1:${port}`, port, server)
  } finally {
    server.closeAllConnections?.()
    await new Promise((resolve) => server.close(resolve))
  }
}

/** 원시 경로를 그대로 보내는 요청 */
function raw(port, path, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method, agent: false }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }))
    })
    req.on('error', reject)
    req.end()
  })
}

function secretRoot() {
  const dir = mkdtempSync(join(tmpdir(), 'ik-serve-'))
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>t</title>')
  writeFileSync(join(dir, 'src', 'main.js'), 'export const ok = 1\n')
  mkdirSync(join(dir, 'src', 'sub'))
  writeFileSync(join(dir, 'src', 'sub', 'deep.js'), 'export const deep = 1\n')
  writeFileSync(join(dir, 'src', 'data.json'), '{}')
  writeFileSync(join(dir, '.env'), 'KEY=' + SECRET + '\n')
  writeFileSync(join(dir, 'package.json'), '{"secret":"' + SECRET + '"}')
  return dir
}

test('SV1 주소는 127.0.0.1 이고 port 0 이면 빈 포트가 잡힌다', async () => {
  await withServer(async (_url, port, server) => {
    const address = server.address()
    assert.equal(address.address, '127.0.0.1')
    assert.ok(port > 0 && port !== DEFAULT_PORT)
  })
})

test('SV2 HOST·DEFAULT_PORT·resolvePort', () => {
  assert.equal(HOST, '127.0.0.1')
  assert.equal(DEFAULT_PORT, 8080)
  assert.equal(resolvePort({}), 8080)
  assert.equal(resolvePort({ PORT: '' }), 8080)
  assert.equal(resolvePort({ PORT: '8081' }), 8081)
  assert.equal(resolvePort({ PORT: '0' }), 0)
  for (const bad of ['abc', '-1', '70000', '80.5', ' 8081', '8081x']) {
    assert.throws(() => resolvePort({ PORT: bad }), RangeError, bad)
  }
})

test('SV3 / 와 /index.html 은 index.html 을 text/html 로 준다', async () => {
  const file = readFileSync(join(ROOT, 'index.html'), 'utf8')
  await withServer(async (url) => {
    for (const path of ['/', '/index.html']) {
      const res = await fetch(url + path)
      assert.equal(res.status, 200, path)
      assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8')
      assert.equal(res.headers.get('cache-control'), 'no-store')
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
      assert.equal(await res.text(), file)
    }
  })
})

test('SV4 src/ 의 모든 *.js 를 text/javascript 로 준다', async () => {
  const files = readdirSync(join(ROOT, 'src')).filter((f) => f.endsWith('.js'))
  assert.ok(files.length >= 10, files.join(','))
  await withServer(async (url) => {
    for (const name of files) {
      const res = await fetch(url + '/src/' + name)
      assert.equal(res.status, 200, name)
      assert.equal(res.headers.get('content-type'), 'text/javascript; charset=utf-8', name)
      assert.equal(res.headers.get('cache-control'), 'no-store', name)
      assert.equal(await res.text(), readFileSync(join(ROOT, 'src', name), 'utf8'), name)
    }
  })
})

test('SV5 쿼리 문자열은 무시하고 HEAD 는 같은 헤더에 본문이 없다', async () => {
  await withServer(async (url, port) => {
    assert.equal((await fetch(url + '/src/main.js?v=1')).status, 200)
    assert.equal((await fetch(url + '/?x=1#y')).status, 200)
    const get = await fetch(url + '/src/main.js')
    const head = await raw(port, '/src/main.js', 'HEAD')
    assert.equal(head.status, 200)
    assert.equal(head.body, '')
    assert.equal(head.headers['content-type'], 'text/javascript; charset=utf-8')
    assert.equal(head.headers['content-length'], get.headers.get('content-length'))
    assert.ok(Number(head.headers['content-length']) > 0)
  })
})

test('SV6 허용 목록 밖은 404 다(.env 를 포함한 저장소 파일은 나가지 않는다)', async () => {
  await withServer(async (url) => {
    for (const path of [
      '/.env', '/.git/config', '/package.json', '/README.md', '/docs/CONTRACT.md', '/tests/game.test.js',
      '/scripts/serve.mjs', '/tools/preview.html', '/src/', '/src', '/src/없는파일.js', '/src/하위/x.js',
      '/src/sub/x.js', '/src/main.js.map', '/src/main.mjs', '/nothing',
    ]) {
      const res = await fetch(url + path)
      assert.equal(res.status, 404, path)
      assert.ok(!(await res.text()).includes('KEY='), path)
    }
  })
  // 임시 루트에서도 비밀 파일은 허용 목록에 없다
  const root = secretRoot()
  try {
    await withServer(async (url) => {
      for (const path of ['/.env', '/package.json']) {
        const res = await fetch(url + path)
        assert.equal(res.status, 404, path)
        assert.ok(!(await res.text()).includes(SECRET), path)
      }
      assert.equal((await fetch(url + '/src/main.js')).status, 200)
      // 실제로 있는 파일이어도 하위 폴더·.js 가 아닌 파일은 허용 목록 밖이다
      for (const path of ['/src/sub/deep.js', '/src/data.json', '/src/sub']) {
        assert.equal((await fetch(url + path)).status, 404, path)
      }
    }, { root })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('SV6b 파일을 읽지 못하면 500 이고 본문에 경로나 스택을 내보내지 않는다', async (t) => {
  const root = secretRoot()
  try {
    writeFileSync(join(root, 'src', 'locked.js'), 'export const x = 1\n', { mode: 0o000 })
    if (process.getuid?.() === 0) return t.skip('root 는 권한이 없는 파일도 읽는다')
    await withServer(async (url) => {
      const res = await fetch(url + '/src/locked.js')
      assert.equal(res.status, 500)
      const body = await res.text()
      assert.ok(!body.includes(root) && !/\bat\s/.test(body) && !body.includes('EACCES'), body)
    }, { root })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('SV7 경로 탈출이 막힌다(200 이 아니고 비밀이 새지 않는다)', async () => {
  const root = secretRoot()
  try {
    await withServer(async (_url, port) => {
      for (const path of [
        '/src/../.env', '/src/%2e%2e/.env', '/%2e%2e/%2e%2e/etc/passwd', '/src/..%2f.env', '/src/..%5c.env',
        '/src/main.js%00', '/src/%ZZ', '/../.env', '/src/../package.json', '/src/%2E%2E%2F.env',
      ]) {
        const res = await raw(port, path)
        assert.notEqual(res.status, 200, path + ' → ' + res.status)
        assert.ok(!res.body.includes(SECRET), path)
        assert.ok(!res.body.includes('root:'), path)
      }
    }, { root })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('SV8 POST·PUT·DELETE 는 405 와 Allow: GET, HEAD 다', async () => {
  await withServer(async (url) => {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const res = await fetch(url + '/', { method, body: method === 'DELETE' ? undefined : 'x' })
      assert.equal(res.status, 405, method)
      assert.equal(res.headers.get('allow'), 'GET, HEAD', method)
    }
  })
})

test('SV9 /favicon.ico 는 204 다', async () => {
  await withServer(async (url) => {
    const res = await fetch(url + '/favicon.ico')
    assert.equal(res.status, 204)
    assert.equal(await res.text(), '')
  })
})

test('SV10 이미 쓰는 포트에 startServer 하면 EADDRINUSE 로 실패한다', async () => {
  await withServer(async (_url, port) => {
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('startServer 가 끝나지 않는다')), 3000).unref())
    await assert.rejects(Promise.race([startServer({ port }), timeout]), (err) => err.code === 'EADDRINUSE')
  })
})

/** 자식이 끝나기를 기다려 종료 코드를 돌려준다. 제한 시간 안에 끝나지 않으면 죽이고 'timeout' 을 돌려준다(시험이 멈추지 않게) */
function waitExit(child, ms = 8000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      resolve('timeout')
    }, ms)
    child.once('exit', (code) => {
      clearTimeout(timer)
      resolve(code)
    })
  })
}

/** 자식 프로세스의 첫 출력 줄을 기다린다 */
function firstLine(child) {
  return new Promise((resolve, reject) => {
    let buffer = ''
    const timer = setTimeout(() => reject(new Error('출력 없음: ' + buffer)), 8000)
    child.stdout.on('data', (chunk) => {
      buffer += chunk
      const i = buffer.indexOf('\n')
      if (i >= 0) {
        clearTimeout(timer)
        resolve(buffer.slice(0, i))
      }
    })
    child.on('exit', (code) => {
      clearTimeout(timer)
      reject(new Error('먼저 종료 ' + code + ': ' + buffer))
    })
  })
}

test('SV11 CLI: PORT=0 으로 띄우면 주소를 한 줄 출력하고 GET / 이 200 이다. 잘못된 PORT 는 종료 코드 1 이다', async () => {
  const child = spawn(process.execPath, ['scripts/serve.mjs'], {
    cwd: ROOT, env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'],
  })
  try {
    const line = await firstLine(child)
    const match = line.match(/http:\/\/127\.0\.0\.1:(\d+)/)
    assert.ok(match, line)
    const res = await fetch(match[0] + '/')
    assert.equal(res.status, 200)
  } finally {
    const exited = new Promise((resolve) => child.once('exit', resolve))
    child.kill()
    await exited
  }

  const bad = spawn(process.execPath, ['scripts/serve.mjs'], {
    cwd: ROOT, env: { ...process.env, PORT: 'abc' }, stdio: ['ignore', 'pipe', 'pipe'],
  })
  assert.equal(await waitExit(bad), 1)
})

test('SV11b CLI: 포트가 이미 사용 중이면 안내를 출력하고 종료 코드 1 이다', async () => {
  const blocker = net.createServer()
  await new Promise((resolve) => blocker.listen(0, '127.0.0.1', resolve))
  try {
    const { port } = blocker.address()
    const child = spawn(process.execPath, ['scripts/serve.mjs'], {
      cwd: ROOT, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    child.stdout.on('data', (c) => { output += c })
    child.stderr.on('data', (c) => { output += c })
    assert.equal(await waitExit(child), 1)
    assert.ok(output.includes('PORT='), output)
  } finally {
    await new Promise((resolve) => blocker.close(resolve))
  }
})

test('SV12 scripts 의 import 는 node: 내장과 상대 경로뿐이고, smoke.mjs 를 불러와도 Chrome 이 뜨지 않는다', async () => {
  for (const file of ['scripts/serve.mjs', 'scripts/smoke.mjs']) {
    const src = readFileSync(join(ROOT, file), 'utf8')
    const specs = [
      ...[...src.matchAll(/\bfrom\s+'([^']+)'/g)].map((m) => m[1]),
      ...[...src.matchAll(/\bimport\(\s*'([^']+)'\s*\)/g)].map((m) => m[1]),
    ]
    assert.ok(specs.length > 0, file)
    for (const spec of specs) assert.ok(spec.startsWith('node:') || spec.startsWith('./') || spec.startsWith('../'), file + ' → ' + spec)
  }
  const smokeSource = readFileSync(join(ROOT, 'scripts/smoke.mjs'), 'utf8')
  assert.match(smokeSource, /^if \(isMain\(\)\) /m, '직접 실행했을 때만 돈다')
  assert.ok(!/^(await\s+)?main\(/m.test(smokeSource), 'import 만으로 main 이 실행되지 않는다')
  const started = Date.now()
  const smoke = await import('../scripts/smoke.mjs')
  assert.ok(Date.now() - started < 5000, 'import 가 오래 걸린다 — 스모크가 실행됐을 수 있다')
  assert.equal(typeof smoke.main, 'function')
  assert.equal(typeof smoke.findChrome, 'function')
})

test('SV12c 스모크 종료 코드: 실패가 하나라도 있으면 1, 미확인·부분 확인은 실패가 아니다', async () => {
  const { exitCodeOf } = await import('../scripts/smoke.mjs')
  assert.equal(exitCodeOf([]), 0)
  assert.equal(exitCodeOf([{ status: 'PASS' }, { status: '미확인' }, { status: '부분 확인' }]), 0)
  assert.equal(exitCodeOf([{ status: 'PASS' }, { status: 'FAIL' }]), 1)
})

test('SV12b findChrome 의 탐색 순서와 smoke.main 의 종료 코드(환경 없음 2, 잘못된 인자 1)', async () => {
  const { main, findChrome } = await import('../scripts/smoke.mjs')
  const dir = mkdtempSync(join(tmpdir(), 'ik-chrome-'))
  try {
    const first = join(dir, 'first')
    const second = join(dir, 'second')
    writeFileSync(first, '')
    writeFileSync(second, '')
    assert.equal(findChrome({ chrome: first, env: { CHROME_PATH: second, PATH: '' } }), first, '--chrome 이 먼저')
    assert.equal(findChrome({ env: { CHROME_PATH: second, PATH: '' } }), second, '그다음 CHROME_PATH')
    assert.notEqual(findChrome({ chrome: join(dir, '없음'), env: { PATH: '' } }), join(dir, '없음'), '없는 경로는 고르지 않는다')
    const named = join(dir, 'chromium')
    writeFileSync(named, '')
    const found = findChrome({ env: { PATH: dir } })
    assert.ok(found === named || (found !== null && !found.startsWith(dir)), 'PATH 의 chromium 도 후보다: ' + found)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }

  const lines = []
  const log = (line) => lines.push(line)
  assert.equal(await main(['--nope'], {}, log), 1, '잘못된 인자')
  assert.equal(await main([], {}, log, () => null), 2, 'Chrome 이 없으면 2')
  assert.ok(lines.some((line) => line.includes('미확인(환경 없음')), lines.join('|'))

  const saved = globalThis.WebSocket
  try {
    globalThis.WebSocket = undefined
    lines.length = 0
    assert.equal(await main([], {}, log, () => '/bin/echo'), 2, '전역 WebSocket 이 없으면 2')
    assert.ok(lines.some((line) => line.includes('WebSocket')), lines.join('|'))
  } finally {
    globalThis.WebSocket = saved
  }
})
