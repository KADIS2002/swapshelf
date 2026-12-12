#!/usr/bin/env node
/**
 * Produces a single paste-ready Apps Script file from the modular backend.
 *
 * Google Apps Script has no imports: every file in the project shares one
 * global scope. That means the four source files can be concatenated into one
 * Code.gs without changing behaviour, which is handy when the project has to be
 * updated by copy-paste instead of clasp.
 *
 * Run: npm run build:backend
 * Output: backend/dist/SwapShelf.gs
 */

import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const SOURCES = ['backend/Exchange.gs', 'backend/Connections.gs', 'backend/WhatsApp.gs', 'backend/Code.gs']
const OUT_DIR = path.join(root, 'backend', 'dist')
const OUT_FILE = path.join(OUT_DIR, 'SwapShelf.gs')

const sources = SOURCES.map((relative) => ({
  relative,
  code: fs.readFileSync(path.join(root, relative), 'utf8'),
}))

const version = (sources.map((s) => s.code).join('\n').match(/VERSION:\s*'([^']+)'/) || [])[1] || 'unknown'

// Guard against a silent override: in one file, a later duplicate declaration
// would win without any error from Apps Script.
const seen = new Map()
for (const { relative, code } of sources) {
  for (const match of code.matchAll(/^function\s+([A-Za-z0-9_$]+)\s*\(/gm)) {
    const name = match[1]
    if (seen.has(name)) {
      console.error(`Duplicate function ${name} in ${relative} and ${seen.get(name)}`)
      process.exit(1)
    }
    seen.set(name, relative)
  }
  for (const match of code.matchAll(/^var\s+([A-Za-z0-9_$]+)\s*=/gm)) {
    const name = `var:${match[1]}`
    if (seen.has(name)) {
      console.error(`Duplicate global ${match[1]} in ${relative} and ${seen.get(name)}`)
      process.exit(1)
    }
    seen.set(name, relative)
  }
}

const banner = [
  '/**',
  ' * ==========================================================================',
  ' *  SWAPSHELF BACKEND - single-file build (v' + version + ')',
  ' *',
  ' *  GENERATED FILE. Do not edit by hand.',
  ' *  Edit backend/Code.gs, backend/Connections.gs, backend/Exchange.gs,',
  ' *  then run: npm run build:backend',
  ' *',
  ' *  Paste this whole file into the Apps Script editor as Code.gs, run',
  ' *  migrateConnectionDatabase() once, then deploy a new Web App version.',
  ' * ==========================================================================',
  ' */',
  '',
].join('\n')

const parts = sources.map(({ relative, code }) =>
  `\n/* ===================== ${relative} ===================== */\n\n${code.replace(/\s*$/, '')}\n`,
)

fs.mkdirSync(OUT_DIR, { recursive: true })
fs.writeFileSync(OUT_FILE, banner + parts.join(''), 'utf8')

const lines = fs.readFileSync(OUT_FILE, 'utf8').split(/\r?\n/).length
console.log(`Wrote ${path.relative(root, OUT_FILE)} (${lines} lines, v${version})`)
