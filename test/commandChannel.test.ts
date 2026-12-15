import assert from "node:assert/strict"
import http from "node:http"
import path from "node:path"
import { after, before, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import {
  CommandFailedError,
  CommandTimeoutError,
  ViewerNotConnectedError,
} from "../server/commandChannel.ts"
import { startViewerServer, type ViewerServer } from "../server/viewerServer.ts"

const viewerDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../plugin/viewer")

interface Command {
  id: string
  type: string
  args: Record<string, unknown>
}

/** A fake viewer page: opens the event stream and collects the commands it receives. */
const connectPage = (
  port: number,
  headers: Record<string, string>
): Promise<{
  status: number
  commands: Command[]
  nextCommand(): Promise<Command>
  close(): void
}> =>
  new Promise((resolve, reject) => {
    const commands: Command[] = []
    const waiters: ((command: Command) => void)[] = []
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        path: "/events",
        method: "GET",
        headers: { host: `localhost:${port}`, ...headers },
      },
      (res) => {
        let buffer = ""
        res.setEncoding("utf8")
        res.on("data", (chunk: string) => {
          buffer += chunk
          let end
          while ((end = buffer.indexOf("\n\n")) !== -1) {
            const block = buffer.slice(0, end)
            buffer = buffer.slice(end + 2)
            const data = block
              .split("\n")
              .filter((line) => line.startsWith("data:"))
              .map((line) => line.slice(5).trim())
              .join("")
            if (!data) continue
            const command = JSON.parse(data) as Command
            const waiter = waiters.shift()
            if (waiter) waiter(command)
            else commands.push(command)
          }
        })
        resolve({
          status: res.statusCode ?? 0,
          commands,
          nextCommand: () =>
            new Promise((done) => {
              const queued = commands.shift()
              if (queued) done(queued)
              else waiters.push(done)
            }),
          close: () => req.destroy(),
        })
      }
    )
    req.on("error", (error) => {
      if ((error as NodeJS.ErrnoException).code !== "ECONNRESET") reject(error)
    })
    req.end()
  })

const postAnswer = (port: number, headers: Record<string, string>, body: string): Promise<number> =>
  new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        path: "/result",
        method: "POST",
        headers: { host: `localhost:${port}`, "content-type": "application/json", ...headers },
      },
      (res) => {
        res.resume()
        res.on("end", () => resolve(res.statusCode ?? 0))
      }
    )
    req.on("error", reject)
    req.end(body)
  })

describe("command channel", () => {
  let viewer: ViewerServer
  let pageHeaders: Record<string, string>

  before(async () => {
    viewer = await startViewerServer(
      { environment: "production", lang: "es", port: 0 },
      { viewerDir, version: "test" }
    )
    const key = new URL(viewer.url()).hash.replace("#k=", "")
    pageHeaders = {
      "x-viewer-key": key,
      origin: `http://localhost:${viewer.port}`,
      "sec-fetch-site": "same-origin",
    }
  })

  after(async () => {
    await viewer.close()
  })

  describe("send", () => {
    it("should fail at once when no viewer page is connected", async () => {
      assert.equal(viewer.isViewerConnected(), false)
      await assert.rejects(viewer.command("getState", {}, 1000), ViewerNotConnectedError)
    })

    it("should deliver a command to the page and resolve with its answer", async () => {
      const page = await connectPage(viewer.port, pageHeaders)
      try {
        assert.equal(page.status, 200)
        await waitFor(() => viewer.isViewerConnected())
        const pending = viewer.command("showPlace", { place: "Falabella" }, 2000)
        const command = await page.nextCommand()
        assert.equal(command.type, "showPlace")
        assert.deepEqual(command.args, { place: "Falabella" })
        const status = await postAnswer(
          viewer.port,
          pageHeaders,
          JSON.stringify({ id: command.id, ok: true, result: { selected: "Falabella" } })
        )
        assert.equal(status, 204)
        assert.deepEqual(await pending, { selected: "Falabella" })
      } finally {
        page.close()
      }
    })

    it("should reject with the page's message when the page reports a failure", async () => {
      const page = await connectPage(viewer.port, pageHeaders)
      try {
        await waitFor(() => viewer.isViewerConnected())
        const outcome = assert.rejects(
          viewer.command("setFloor", { floor: "Piso 9" }, 2000),
          (error: unknown) => error instanceof CommandFailedError && error.message === "No floor"
        )
        const command = await page.nextCommand()
        await postAnswer(
          viewer.port,
          pageHeaders,
          JSON.stringify({ id: command.id, ok: false, error: "No floor" })
        )
        await outcome
      } finally {
        page.close()
      }
    })

    it("should time out when the page does not answer", async () => {
      const page = await connectPage(viewer.port, pageHeaders)
      try {
        await waitFor(() => viewer.isViewerConnected())
        await assert.rejects(viewer.command("getState", {}, 50), CommandTimeoutError)
      } finally {
        page.close()
      }
    })

    it("should reject the pending command when the page goes away", async () => {
      const page = await connectPage(viewer.port, pageHeaders)
      await waitFor(() => viewer.isViewerConnected())
      const outcome = assert.rejects(viewer.command("getState", {}, 5000), ViewerNotConnectedError)
      await page.nextCommand()
      page.close()
      await outcome
      await waitFor(() => !viewer.isViewerConnected())
    })
  })

  describe("GET /events", () => {
    it("should refuse a caller without the launch key or from another site", async () => {
      const noKey = await connectPage(viewer.port, { origin: `http://localhost:${viewer.port}` })
      const otherSite = await connectPage(viewer.port, {
        ...pageHeaders,
        origin: "https://evil.example",
      })
      noKey.close()
      otherSite.close()
      assert.equal(noKey.status, 403)
      assert.equal(otherSite.status, 403)
      assert.equal(viewer.isViewerConnected(), false)
    })
  })

  describe("POST /result", () => {
    it("should refuse an answer without the launch key", async () => {
      const status = await postAnswer(
        viewer.port,
        { origin: `http://localhost:${viewer.port}` },
        JSON.stringify({ id: "x", ok: true })
      )
      assert.equal(status, 403)
    })

    it("should answer 404 for an unknown command and 400 for a body that is not JSON", async () => {
      assert.equal(
        await postAnswer(viewer.port, pageHeaders, JSON.stringify({ id: "unknown", ok: true })),
        404
      )
      assert.equal(await postAnswer(viewer.port, pageHeaders, "{not json"), 400)
    })

    it("should refuse a body over the size limit", async () => {
      const status = await postAnswer(
        viewer.port,
        pageHeaders,
        JSON.stringify({ id: "x", ok: true, result: "a".repeat(5 * 1024 * 1024) })
      )
      assert.equal(status, 413)
    })
  })
})

const waitFor = async (condition: () => boolean, timeoutMs = 2000): Promise<void> => {
  const started = Date.now()
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw new Error("condition not met in time")
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}
