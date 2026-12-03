#!/usr/bin/env node
/**
 * MOFENG-RDP · 零依赖 WEB 网关（替代 nginx.exe）
 *
 * 职责（与 deploy/nginx.conf.template 同源复刻，PIT-02/PIT-03）：
 *   1. 静态托管注入版前端 web/（base:'./' + createWebHashHistory，深链回退 index.html）；
 *   2. /api/ 反向代理到仅监听 loopback 的后端，并由网关注入
 *      Authorization: Bearer <MOFENG_API_TOKEN>（强制覆盖客户端自带 Authorization）。
 *      —— Token 只存在于网关→后端这一跳，绝不下发浏览器（P0-1 裁决）。
 *   3. 流式 pipe 转发，保留 SSE（/api/ai/chat）与二进制对象下载能力。
 *
 * 零第三方依赖，仅用 Node 内置模块；随包 node.exe 即可运行。
 *
 * 环境变量（全部可覆盖，隔离 dry-run 用）：
 *   MOFENG_WEB_ROOT  WEB_PORT  WEB_HOST  API_HOST  API_PORT  MOFENG_API_TOKEN
 */
'use strict'
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')

const WEB_ROOT = path.resolve(process.env.MOFENG_WEB_ROOT || path.join(__dirname, '..', 'web'))
const WEB_PORT = Number(process.env.WEB_PORT || 8080)
const WEB_HOST = process.env.WEB_HOST || '0.0.0.0'
const API_HOST = process.env.API_HOST || '127.0.0.1'
const API_PORT = Number(process.env.API_PORT || 8787)
const API_TOKEN = String(process.env.MOFENG_API_TOKEN || '').trim()

function fail(msg) {
  console.error('[mofeng-web] FAIL: ' + msg)
  process.exit(1)
}
if (!fs.existsSync(path.join(WEB_ROOT, 'index.html'))) fail('未找到 ' + path.join(WEB_ROOT, 'index.html'))
if (!API_TOKEN) fail('缺少 MOFENG_API_TOKEN，拒绝以无鉴权网关启动（P0-1 fail-closed）')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.wasm': 'application/wasm'
}

function sendText(res, status, msg) {
  const body = Buffer.from(String(msg), 'utf8')
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' })
  res.end(body)
}

// —— 网关：覆盖式注入 Bearer，流式转发（同源复刻 nginx proxy_set_header）——
function proxyApi(req, res, pathname) {
  const headers = Object.assign({}, req.headers)
  // 关键：剥离客户端可能自带的 Authorization，防止浏览器侧伪造 Token
  delete headers.authorization
  headers.authorization = 'Bearer ' + API_TOKEN
  headers.host = API_HOST + ':' + API_PORT

  const upstream = http.request(
    { host: API_HOST, port: API_PORT, method: req.method, path: req.url, headers },
    (upRes) => {
      const outHeaders = Object.assign({}, upRes.headers)
      res.writeHead(upRes.statusCode || 502, outHeaders)
      upRes.pipe(res)
    }
  )
  upstream.on('error', (err) => {
    if (!res.headersSent) sendText(res, 502, '上游 API 不可达：' + err.message)
    else res.end()
  })
  req.on('error', () => { try { upstream.destroy() } catch { /* noop */ } })
  req.pipe(upstream)
}

// —— 静态托管（hash 路由：无扩展名/未知路径统一回退 index.html）——
function serveStatic(req, res, pathname) {
  let rel
  try { rel = decodeURIComponent(pathname) } catch { return sendText(res, 400, 'bad path') }
  if (rel === '/' || rel === '') rel = '/index.html'

  let target = path.resolve(WEB_ROOT, '.' + rel)
  const base = WEB_ROOT + path.sep
  if (target !== WEB_ROOT && !target.startsWith(base)) return sendText(res, 403, 'forbidden')

  let isFile = false
  try { isFile = fs.statSync(target).isFile() } catch { /* 不存在 */ }
  if (!isFile) {
    // assets 缺文件不回退，避免把 HTML 当 JS 返回
    if (rel.startsWith('/assets/')) return sendText(res, 404, 'not found')
    target = path.join(WEB_ROOT, 'index.html')
  }

  const ext = path.extname(target).toLowerCase()
  const type = MIME[ext] || 'application/octet-stream'
  let buf
  try { buf = fs.readFileSync(target) } catch { return sendText(res, 404, 'not found') }
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': buf.length,
    'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=86400',
    'X-Content-Type-Options': 'nosniff'
  })
  if (req.method === 'HEAD') return res.end()
  res.end(buf)
}

const server = http.createServer((req, res) => {
  let parsed
  try { parsed = new URL(req.url, 'http://localhost') } catch { return sendText(res, 400, 'bad url') }
  const p = parsed.pathname
  if (p === '/api' || p.startsWith('/api/')) return proxyApi(req, res, p)
  return serveStatic(req, res, p)
})

server.on('clientError', (_err, socket) => { try { socket.end('HTTP/1.1 400 Bad Request\r\n\r\n') } catch { /* noop */ } })

server.listen(WEB_PORT, WEB_HOST, () => {
  console.log('[mofeng-web] 已启动  http://%s:%d/', WEB_HOST, WEB_PORT)
  console.log('[mofeng-web] 静态目录  %s', WEB_ROOT)
  console.log('[mofeng-web] API 上游  http://%s:%d （网关注入 Bearer，Token 不下发浏览器）', API_HOST, API_PORT)
  console.log('[mofeng-web] 安全模式  fail-closed（缺 MOFENG_API_TOKEN 拒绝启动）')
})

module.exports = { server }
