// Captures a real terminal session for the documentation: runs each command, as a person would
// type it, and saves the commands and their output (redacted) to docs/src/data/terminal/<id>.json.
//
//   node docs/capture/terminal.mjs <id> [--isolated] -- "<command>" "<command>" …
//
// --isolated runs Claude Code with a fresh, empty configuration (CLAUDE_CONFIG_DIR in a temporary
// folder): a first install exactly as a new user sees it, without touching yours. The saved
// commands are the ones typed, without that variable.
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { redact } from "./redact.mjs"

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.resolve(here, "../src/data/terminal")
const args = process.argv.slice(2)
const id = args[0]
const isolated = args.includes("--isolated")
const commands = args.slice(args.indexOf("--") + 1)
if (!id || args.indexOf("--") < 0 || commands.length === 0) {
  process.stderr.write('usage: terminal.mjs <id> [--isolated] -- "<command>" …\n')
  process.exit(2)
}

const cwd = mkdtempSync(path.join(tmpdir(), "mapvx-docs-"))
const env = { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" }
if (isolated) env.CLAUDE_CONFIG_DIR = mkdtempSync(path.join(tmpdir(), "mapvx-docs-claude-"))

// Strips terminal escapes a program prints even without colors (cursor moves, spinners).
// eslint-disable-next-line no-control-regex
const plain = (text) => text.replace(/\u001b\[[0-9;?]*[A-Za-z]|\u001b\][^\u0007]*\u0007|\r/g, "")

const steps = commands.map((command) => {
  let output
  let exitCode = 0
  try {
    output = execFileSync("/bin/zsh", ["-c", `${command} 2>&1`], {
      cwd,
      env,
      encoding: "utf8",
      timeout: 600_000,
      stdio: ["ignore", "pipe", "pipe"],
    })
  } catch (error) {
    output = `${error.stdout ?? ""}${error.stderr ?? ""}`
    exitCode = error.status ?? 1
  }
  process.stderr.write(`$ ${command}\n${output}\n`)
  // Paths of this machine say nothing to a reader: shown as the folder names a person sees.
  const cleaned = plain(output)
    .replaceAll(env.CLAUDE_CONFIG_DIR ?? "\u0000", "~/.claude")
    .replaceAll(cwd, "~/proyecto")
    .replaceAll(process.env.HOME ?? "\u0000", "~")
  return { command, output: redact(cleaned), exitCode }
})

mkdirSync(out, { recursive: true })
writeFileSync(
  path.join(out, `${id}.json`),
  `${JSON.stringify(
    { id, cwd: "~/proyecto", isolated, capturedAt: new Date().toISOString(), steps },
    null,
    2
  )}\n`
)
process.stderr.write(`saved ${path.relative(process.cwd(), path.join(out, `${id}.json`))}\n`)
