// Real tool calls captured with docs/capture/harness.mjs (src/data/runs/*.json) and real terminal
// sessions captured with docs/capture/terminal.mjs (src/data/terminal/*.json).

export interface Run {
  readonly id: string
  readonly tool: string
  readonly prompt?: string
  readonly arguments: Record<string, unknown>
  readonly isError: boolean
  readonly text: string
  readonly structuredContent?: Record<string, unknown>
  readonly images: number
  readonly widget: boolean
  readonly calledAt: string
  readonly ms: number
  /** Lists shortened for the site (docs/capture/trim.mjs). */
  readonly excerpt?: boolean
  /** Example data in the tool's shape, not a call (docs/capture/harness.mjs, /example). */
  readonly example?: boolean
}

export interface TerminalLog {
  readonly id: string
  readonly cwd: string
  readonly capturedAt: string
  readonly steps: readonly { readonly command: string; readonly output: string; readonly exitCode: number }[]
}

const runs = import.meta.glob<Run>("../data/runs/*.json", { eager: true, import: "default" })
const logs = import.meta.glob<TerminalLog>("../data/terminal/*.json", {
  eager: true,
  import: "default",
})

const byId = <T extends { id: string }>(all: Record<string, T>, id: string, kind: string): T => {
  const found = Object.values(all).find((item) => item.id === id)
  if (!found) throw new Error(`No ${kind} "${id}" in src/data: capture it first.`)
  return found
}

export const getRun = (id: string): Run => byId(runs, id, "run")
export const getTerminalLog = (id: string): TerminalLog => byId(logs, id, "terminal log")
export const allRuns = (): Run[] => Object.values(runs)
