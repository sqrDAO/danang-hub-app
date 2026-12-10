// Fails when eslint-suppressions.json grows compared with the base branch.
// Usage: node scripts/check-suppressions.mjs <base.json> <head.json>
// Lower counts and removed entries pass; a higher count or a new file/rule fails.
import { existsSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function suppressionIncreases(base, head) {
  const increases = []
  for (const [file, rules] of Object.entries(head)) {
    for (const [rule, { count }] of Object.entries(rules)) {
      const before = base[file]?.[rule]?.count ?? 0
      if (count > before) increases.push(`${file} ${rule}: ${before} -> ${count}`)
    }
  }
  return increases
}

const readJson = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {})

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [basePath, headPath] = process.argv.slice(2)
  const increases = suppressionIncreases(readJson(basePath), readJson(headPath))
  if (increases.length > 0) {
    console.error('eslint-suppressions.json grew. Fix the code instead of suppressing it:')
    for (const line of increases) console.error(`  ${line}`)
    process.exit(1)
  }
  console.log('eslint-suppressions.json did not grow.')
}
