#!/usr/bin/env node
/**
 * MOFENG-RDP readiness probe (zero dependency, bundled node only).
 * Polls GET /api/health on the WEB gateway; exit 0 when 200, exit 1 on timeout.
 * Used by start.bat before opening the browser. Never writes any file.
 */
'use strict'
const http = require('node:http')

const PORT = Number(process.env.WEB_PORT || 8080)
const HOST = process.env.WEB_HOST_PROBE || '127.0.0.1'
const MAX = Number(process.env.MOFENG_READY_TRIES || 30)
let n = 0

function probe() {
  const req = http.get({ host: HOST, port: PORT, path: '/api/health' }, (res) => {
    let body = ''
    res.on('data', (c) => { body += c })
    res.on('end', () => {
      if (res.statusCode === 200) {
        console.log('[MOFENG-RDP] ready after ' + (n + 1) + ' probe(s)')
        process.exit(0)
      }
      retry()
    })
  })
  req.setTimeout(1500, () => req.destroy(new Error('timeout')))
  req.on('error', retry)
}
function retry() {
  n += 1
  if (n >= MAX) {
    console.error('[MOFENG-RDP] not ready after ' + MAX + ' probes')
    process.exit(1)
  }
  setTimeout(probe, 1000)
}
probe()
