// 로컬 서버(작업 3.1): `npm start` 로 index.html 과 src/*.js 만 127.0.0.1 에서 내보낸다. Node 내장 모듈만 쓴다.
// 저장소 루트에는 .env 같은 비밀 파일이 있을 수 있어 루트 전체가 아니라 허용 목록만 내보낸다.
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { realpathSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** 바꿀 수 없다: 같은 기계의 브라우저만 접속한다 */
export const HOST = '127.0.0.1'
export const DEFAULT_PORT = 8080

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url))
const HTML = 'text/html; charset=utf-8'
const JS = 'text/javascript; charset=utf-8'
const SRC_FILE = /^\/src\/([A-Za-z0-9_-]+)\.js$/

/** 환경 변수 PORT 를 포트 번호로. 없거나 빈 문자열이면 8080, 0~65535 정수 문자열이 아니면 RangeError */
export function resolvePort(env = process.env) {
  const text = env.PORT
  if (text === undefined || text === '') return DEFAULT_PORT
  if (!/^\d{1,5}$/.test(text) || Number(text) > 65535) throw new RangeError('PORT 는 0~65535 사이의 정수: ' + text)
  return Number(text)
}

/** 요청 경로(쿼리 제외)를 내보낼 파일로 바꾼다. 허용 목록 밖이면 { status } 만 돌려준다 */
function route(rawPath, root) {
  let path
  try {
    path = decodeURIComponent(rawPath)
  } catch {
    return { status: 400 }
  }
  // 경로 탈출 차단: 역슬래시, NUL, `..` 조각이 하나라도 있으면 거절한다(인코딩된 것도 디코드한 뒤에 본다)
  if (path.includes('\\') || path.includes('\0') || path.split('/').includes('..')) return { status: 400 }
  if (path === '/' || path === '/index.html') return { file: join(root, 'index.html'), type: HTML }
  if (path === '/favicon.ico') return { status: 204 }
  const match = SRC_FILE.exec(path)
  if (match) return { file: join(root, 'src', match[1] + '.js'), type: JS }
  return { status: 404 }
}

function reply(res, status, headers = {}, body = '') {
  res.writeHead(status, { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers })
  res.end(body)
}

function makeHandler(root) {
  return async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return reply(res, 405, { Allow: 'GET, HEAD' })
    }
    // new URL 은 `..` 를 먼저 정규화해 버리므로 원시 요청 줄에서 직접 경로를 뗀다
    const target = req.url ?? ''
    if (!target.startsWith('/')) return reply(res, 400)
    const found = route(target.split(/[?#]/)[0], root)
    if (found.status) return reply(res, found.status)
    try {
      const body = await readFile(found.file)
      reply(res, 200, { 'Content-Type': found.type, 'Content-Length': body.length }, req.method === 'HEAD' ? '' : body)
    } catch (err) {
      if (err?.code === 'ENOENT' || err?.code === 'EISDIR') return reply(res, 404)
      reply(res, 500)
    }
  }
}

/** 서버를 띄운다. listen 이 시작된 뒤 server 로 resolve, 실패(예: EADDRINUSE)하면 reject. port 0 이면 빈 포트 */
export function startServer({ port = DEFAULT_PORT, root = REPO_ROOT } = {}) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(makeHandler(root))
    server.once('error', reject)
    server.listen(port, HOST, () => {
      server.off('error', reject)
      resolve(server)
    })
  })
}

/** `node scripts/serve.mjs` 로 직접 실행했는지(import 하면 서버가 켜지지 않는다) */
function isMain() {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
}

if (isMain()) {
  try {
    const server = await startServer({ port: resolvePort() })
    console.log(`아이언 너클: http://${HOST}:${server.address().port}`)
  } catch (err) {
    if (err?.code === 'EADDRINUSE') {
      console.error('포트가 사용 중이다. `PORT=8081 npm start` 로 다른 포트를 쓴다.')
    } else {
      console.error('서버를 시작하지 못했다: ' + (err?.message ?? err))
    }
    process.exitCode = 1
  }
}
