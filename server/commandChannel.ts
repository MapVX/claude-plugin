import { randomUUID } from "node:crypto"
import type http from "node:http"

/** No viewer page is connected, or the one that was went away mid-command. */
export class ViewerNotConnectedError extends Error {
  override readonly name = "ViewerNotConnectedError"
}

/** The viewer did not answer in time (for example, its pane is hidden and the map cannot load). */
export class CommandTimeoutError extends Error {
  override readonly name = "CommandTimeoutError"
}

/** The viewer answered, but could not do what was asked. */
export class CommandFailedError extends Error {
  override readonly name = "CommandFailedError"
}

export interface CommandChannel {
  /** Takes a viewer page's event stream. The newest page receives the commands. */
  attach(res: http.ServerResponse): void
  /** Settles a pending command with the page's answer; false when no such command is waiting. */
  settle(answer: unknown): boolean
  /** Sends a command to the newest page and resolves with its result. */
  send(type: string, args: Readonly<Record<string, unknown>>, timeoutMs: number): Promise<unknown>
  isConnected(): boolean
  close(): void
}

interface Client {
  readonly res: http.ServerResponse
  /** Commands sent to this page that it has not answered yet. */
  readonly pending: Set<string>
}

interface Pending {
  readonly client: Client
  readonly timer: NodeJS.Timeout
  resolve(value: unknown): void
  reject(error: Error): void
}

const HEARTBEAT_MS = 15000

interface Answer {
  readonly id: string
  readonly ok: boolean
  readonly result?: unknown
  readonly error?: unknown
}

const isAnswer = (value: unknown): value is Answer => {
  if (!value || typeof value !== "object") return false
  const answer = value as Record<string, unknown>
  return typeof answer.id === "string" && typeof answer.ok === "boolean"
}

/**
 * Server → page commands over Server-Sent Events, page → server answers by POST.
 * The page opens the stream with `fetch` (not `EventSource`) so it can send the
 * launch key in a header instead of the address.
 */
export const createCommandChannel = (): CommandChannel => {
  const clients: Client[] = []
  const pending = new Map<string, Pending>()

  const forget = (id: string): Pending | undefined => {
    const entry = pending.get(id)
    if (!entry) return undefined
    pending.delete(id)
    clearTimeout(entry.timer)
    entry.client.pending.delete(id)
    return entry
  }

  const drop = (client: Client): void => {
    const index = clients.indexOf(client)
    if (index !== -1) clients.splice(index, 1)
    for (const id of [...client.pending]) {
      forget(id)?.reject(new ViewerNotConnectedError("The viewer was closed before it answered."))
    }
  }

  const heartbeat = setInterval(() => {
    for (const client of clients) client.res.write(": ping\n\n")
  }, HEARTBEAT_MS)
  heartbeat.unref()

  return {
    attach(res) {
      res.writeHead(200, {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        connection: "keep-alive",
      })
      res.write(": connected\n\n")
      const client: Client = { res, pending: new Set() }
      clients.push(client)
      res.on("close", () => drop(client))
    },

    settle(answer) {
      if (!isAnswer(answer)) return false
      const entry = forget(answer.id)
      if (!entry) return false
      if (answer.ok) entry.resolve(answer.result ?? {})
      else
        entry.reject(
          new CommandFailedError(
            typeof answer.error === "string" ? answer.error : "The viewer failed."
          )
        )
      return true
    },

    send(type, args, timeoutMs) {
      const client = clients.at(-1)
      if (!client) {
        return Promise.reject(
          new ViewerNotConnectedError(
            "The viewer is not open. Call viewer_open and open the address it returns."
          )
        )
      }
      const id = randomUUID()
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          forget(id)
          reject(
            new CommandTimeoutError(
              "The viewer did not answer in time. It may be hidden: a hidden pane or tab cannot draw the map."
            )
          )
        }, timeoutMs)
        pending.set(id, { client, timer, resolve, reject })
        client.pending.add(id)
        client.res.write(`event: command\ndata: ${JSON.stringify({ id, type, args })}\n\n`)
      })
    },

    isConnected() {
      return clients.length > 0
    },

    close() {
      clearInterval(heartbeat)
      for (const client of [...clients]) {
        drop(client)
        client.res.end()
      }
    },
  }
}
