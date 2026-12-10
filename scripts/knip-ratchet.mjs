// Runs knip and compares its findings with knip-baseline.txt, so the findings
// that existed when knip was added don't fail CI but new ones do. A baseline
// entry that knip no longer reports fails too, so the baseline only shrinks.
// `npm run knip -- --update` rewrites the baseline after a cleanup.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

const BASELINE = new URL('../knip-baseline.txt', import.meta.url)

const report = JSON.parse(execFileSync(
  'npx', ['knip', '--reporter', 'json', '--no-exit-code', '--no-progress'],
  { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
))

// One line per finding: "<issue type> <file> <name>". Duplicate exports come as
// a list of names for one value, joined with "|".
const current = report.issues.flatMap(({ file, ...types }) =>
  Object.entries(types).flatMap(([type, items]) => items.map((item) => {
    const name = Array.isArray(item) ? item.map((i) => i.name).join('|') : item.name
    return `${type} ${file} ${name}`
  }))
).sort()

if (process.argv.includes('--update')) {
  writeFileSync(BASELINE, current.join('\n') + '\n')
  console.log(`knip-baseline.txt: ${current.length} entries`)
  process.exit(0)
}

const baseline = readFileSync(BASELINE, 'utf8').split('\n').filter(Boolean)
const added = current.filter((line) => !baseline.includes(line))
const fixed = baseline.filter((line) => !current.includes(line))

if (added.length) {
  console.error('New knip findings (remove the unused code, or add a knip.jsonc entry if it is used):')
  added.forEach((line) => console.error(`  ${line}`))
}
if (fixed.length) {
  console.error('No longer reported; run `npm run knip -- --update` to drop them from knip-baseline.txt:')
  fixed.forEach((line) => console.error(`  ${line}`))
}
if (added.length || fixed.length) process.exit(1)
console.log(`knip: no new findings (${baseline.length} in baseline)`)
