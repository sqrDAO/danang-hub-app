// The Cloud Functions region is written in several places that must move
// together (CLAUDE.md: region pin). functions/index.js is the source of truth.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const REGION = read('functions/index.js').match(/const REGION = "([a-z0-9-]+)";/)?.[1]

test('functions/index.js declares REGION', () => {
  assert.match(REGION ?? '', /^[a-z]+-[a-z]+\d+$/)
})

test('the client callables use REGION', () => {
  assert.match(read('src/services/firebase.js'), new RegExp(`getFunctions\\(app, '${REGION}'\\)`))
})

test('the raw MCP function URL uses REGION', () => {
  assert.ok(read('src/services/mcpTokens.js').includes(`https://${REGION}-\${firebaseConfig.projectId}.cloudfunctions.net/mcp`))
})

const hosting = JSON.parse(read('firebase.json')).hosting

test('every hosting rewrite to a function uses REGION', () => {
  const regions = hosting.rewrites.filter((r) => r.function).map((r) => r.function.region)
  assert.ok(regions.length > 0)
  assert.deepEqual(regions.filter((region) => region !== REGION), [])
})

test('the CSP connect-src allows the REGION functions host', () => {
  const csp = hosting.headers
    .flatMap((h) => h.headers)
    .find((h) => h.key === 'Content-Security-Policy')
  assert.ok(csp, 'Content-Security-Policy header present')
  const hosts = csp.value.match(/https:\/\/[a-z0-9-]+-danang-hub-app\.cloudfunctions\.net/g) ?? []
  assert.deepEqual(hosts, [`https://${REGION}-danang-hub-app.cloudfunctions.net`])
})
