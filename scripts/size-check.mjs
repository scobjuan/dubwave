// Fails when a gzipped bundle exceeds its budget (RULES.md section 3, PLAN.md section 3).
// The in-page code runs on every page with a video, so it has the tightest budget.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const OUTPUT = '.output/chrome-mv3'

const BUDGETS = [
  { name: 'content scripts', budget: 60 * 1024, dir: 'content-scripts' },
  { name: 'background', budget: 40 * 1024, files: ['background.js'] }
]

if (!existsSync(OUTPUT)) {
  console.error(`${OUTPUT} not found, run "pnpm build" first`)
  process.exit(1)
}

let failed = false
for (const { name, budget, dir, files } of BUDGETS) {
  const paths = dir
    ? existsSync(join(OUTPUT, dir))
      ? readdirSync(join(OUTPUT, dir)).map((file) => join(OUTPUT, dir, file))
      : []
    : files.map((file) => join(OUTPUT, file))
  let total = 0
  for (const path of paths) {
    if (!existsSync(path)) {
      console.error(`${path} not found, run "pnpm build" first`)
      process.exit(1)
    }
    const size = gzipSync(readFileSync(path)).length
    total += size
    console.log(`${path}: ${size} B gzip`)
  }
  if (total > budget) {
    console.error(`The ${name} bundle is ${total} B gzip (budget ${budget} B)`)
    failed = true
  } else {
    console.log(`The ${name} bundle is ok: ${total}/${budget} B gzip`)
  }
}
process.exit(failed ? 1 : 0)
