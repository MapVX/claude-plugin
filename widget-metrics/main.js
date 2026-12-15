// The metrics widget: an MCP App page the Claude desktop app draws under a viewer_metrics call.
// It draws only what the result carries (no network, no credential): KPI tiles, a chart of
// sessions per day and sortable tables of searches and routes.
import { App } from "@modelcontextprotocol/ext-apps"

const ORIGIN_COLORS = {
  Totem: "#9e8cfc",
  QR: "#f0b429",
  Web: "#3fb68b",
  "SDK web": "#58a6ff",
  Lazarillo: "#f47067",
  "Lazarillo app": "#d2a8ff",
}
const REPORT_TITLES = { overview: "Overview", searches: "Searches", routes: "Routes" }

const $ = (id) => document.getElementById(id)
const el = (tag, attributes = {}, ...children) => {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attributes)) {
    if (value === undefined || value === null) continue
    if (key === "class") node.className = value
    else node.setAttribute(key, value)
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue
    node.append(child instanceof Node ? child : document.createTextNode(String(child)))
  }
  return node
}
const svg = (tag, attributes = {}) => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag)
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value))
  return node
}

const number = new Intl.NumberFormat(undefined)
const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 })
const fmt = (value) => (value === null || value === undefined ? "—" : number.format(value))
const pct = (value) => (value === null || value === undefined ? "—" : percent.format(value))

const tile = (label, value, delta) =>
  el(
    "div",
    { class: "tile" },
    el("div", { class: "label" }, label),
    el("div", { class: "value" }, value),
    delta === undefined
      ? null
      : el(
          "div",
          { class: `delta ${delta > 0 ? "up" : delta < 0 ? "down" : ""}` },
          delta === null
            ? "no previous data"
            : `${delta > 0 ? "+" : ""}${percent.format(delta)} vs previous`
        )
  )

/** A sortable, filterable table. `columns`: { key, label, num?, bar? }. */
const table = (columns, rows, { filter = false, empty = "No data in this period." } = {}) => {
  if (!rows.length) return el("div", { class: "empty" }, empty)
  let sortKey = columns.find((column) => column.num)?.key ?? columns[0].key
  let descending = true
  let needle = ""
  const max = Math.max(
    1,
    ...rows.map((row) => Number(row[columns.find((column) => column.bar)?.key] ?? 0))
  )
  const body = el("tbody")
  const head = el("tr")
  const render = () => {
    const shown = rows
      .filter(
        (row) =>
          !needle ||
          columns.some((column) =>
            String(row[column.key] ?? "")
              .toLocaleLowerCase()
              .includes(needle)
          )
      )
      .sort((a, b) => {
        const x = a[sortKey]
        const y = b[sortKey]
        const order =
          typeof x === "number" && typeof y === "number"
            ? x - y
            : String(x ?? "").localeCompare(String(y ?? ""))
        return descending ? -order : order
      })
    body.replaceChildren(
      ...shown.map((row) =>
        el(
          "tr",
          {},
          columns.map((column) =>
            column.bar
              ? el(
                  "td",
                  { class: "bar" },
                  el("span", { style: `width:${(100 * Number(row[column.key] ?? 0)) / max}%` })
                )
              : el(
                  "td",
                  { class: column.num ? "num" : null },
                  column.num ? fmt(row[column.key]) : (row[column.key] ?? "—")
                )
          )
        )
      )
    )
    for (const th of head.children) {
      if (th.dataset.key === sortKey)
        th.setAttribute("aria-sort", descending ? "descending" : "ascending")
      else th.removeAttribute("aria-sort")
    }
  }
  for (const column of columns) {
    const th = el("th", { class: column.num ? "num" : null }, column.label)
    if (column.bar) {
      th.style.cursor = "default"
    } else {
      th.dataset.key = column.key
      th.addEventListener("click", () => {
        descending = sortKey === column.key ? !descending : Boolean(column.num)
        sortKey = column.key
        render()
      })
    }
    head.append(th)
  }
  render()
  const input = filter
    ? el("input", {
        class: "filter",
        type: "search",
        placeholder: "Filter…",
        "aria-label": "Filter rows",
      })
    : null
  input?.addEventListener("input", () => {
    needle = input.value.trim().toLocaleLowerCase()
    render()
  })
  return el(
    "div",
    {},
    input,
    el("div", { class: "scroll" }, el("table", {}, el("thead", {}, head), body))
  )
}

/** Sessions per day, one line per origin that has any. */
const lineChart = (series) => {
  const lines = series.filter((line) => line.points.some((point) => point.sessions > 0))
  if (!lines.length) return el("div", { class: "empty" }, "No sessions in this period.")
  const days = lines[0].points.map((point) => point.day)
  const max = Math.max(1, ...lines.flatMap((line) => line.points.map((point) => point.sessions)))
  const W = 640
  const H = 190
  const pad = { top: 10, right: 10, bottom: 22, left: 36 }
  const x = (index) =>
    pad.left + ((W - pad.left - pad.right) * index) / Math.max(1, days.length - 1)
  const y = (value) => H - pad.bottom - ((H - pad.top - pad.bottom) * value) / max
  const chart = svg("svg", {
    class: "chart",
    viewBox: `0 0 ${W} ${H}`,
    preserveAspectRatio: "none",
  })
  for (const step of [0, 0.5, 1]) {
    const value = Math.round(max * step)
    chart.append(
      svg("line", { class: "grid", x1: pad.left, x2: W - pad.right, y1: y(value), y2: y(value) })
    )
    const label = svg("text", { x: pad.left - 6, y: y(value) + 3, "text-anchor": "end" })
    label.textContent = number.format(value)
    chart.append(label)
  }
  for (const index of [0, Math.floor((days.length - 1) / 2), days.length - 1]) {
    const label = svg("text", {
      x: x(index),
      y: H - 6,
      "text-anchor": index === 0 ? "start" : index === days.length - 1 ? "end" : "middle",
    })
    label.textContent = days[index].slice(5)
    chart.append(label)
  }
  for (const line of lines) {
    const d = line.points
      .map(
        (point, index) =>
          `${index ? "L" : "M"}${x(index).toFixed(1)},${y(point.sessions).toFixed(1)}`
      )
      .join("")
    chart.append(
      svg("path", {
        d,
        fill: "none",
        stroke: ORIGIN_COLORS[line.origin] ?? "#888",
        "stroke-width": 2,
        "vector-effect": "non-scaling-stroke",
      })
    )
  }
  const cursor = svg("line", {
    class: "grid",
    y1: pad.top,
    y2: H - pad.bottom,
    visibility: "hidden",
  })
  chart.append(cursor)
  const tip = $("tip")
  chart.addEventListener("mousemove", (event) => {
    const box = chart.getBoundingClientRect()
    const ratio = (event.clientX - box.left) / box.width
    const index = Math.max(
      0,
      Math.min(
        days.length - 1,
        Math.round(((ratio * W - pad.left) / (W - pad.left - pad.right)) * (days.length - 1))
      )
    )
    cursor.setAttribute("x1", x(index))
    cursor.setAttribute("x2", x(index))
    cursor.setAttribute("visibility", "visible")
    tip.replaceChildren(
      el("strong", {}, days[index]),
      ...lines.map((line) => el("div", {}, `${line.origin}: ${fmt(line.points[index].sessions)}`))
    )
    tip.hidden = false
    tip.style.left = `${Math.min(event.clientX + 12, window.innerWidth - tip.offsetWidth - 8)}px`
    tip.style.top = `${event.clientY + 12}px`
  })
  chart.addEventListener("mouseleave", () => {
    cursor.setAttribute("visibility", "hidden")
    tip.hidden = true
  })
  const legend = el(
    "div",
    { class: "legend" },
    lines.map((line) =>
      el(
        "span",
        {},
        el("i", { style: `background:${ORIGIN_COLORS[line.origin] ?? "#888"}` }),
        `${line.origin} · ${fmt(line.points.reduce((sum, point) => sum + point.sessions, 0))}`
      )
    )
  )
  return el("div", {}, chart, legend)
}

const sections = {
  overview: ({ kpis, timeseries }) => [
    kpis &&
      el(
        "div",
        { class: "tiles" },
        tile("Sessions", fmt(kpis.totals?.sessions), kpis.deltas?.sessions),
        tile("Interactions", fmt(kpis.totals?.interactions), kpis.deltas?.interactions),
        tile("Routes", fmt(kpis.totals?.routes), kpis.deltas?.routes),
        tile("Users", fmt(kpis.totals?.users), kpis.deltas?.users),
        tile("New users", fmt(kpis.totals?.newUsers), kpis.deltas?.newUsers)
      ),
    timeseries && [el("h2", {}, "Sessions per day"), lineChart(timeseries.series ?? [])],
    kpis && [
      el("h2", {}, "By origin"),
      table(
        [
          { key: "origin", label: "Origin" },
          { key: "sessions", label: "Sessions", num: true },
          { key: "interactions", label: "Interactions", num: true },
          { key: "routes", label: "Routes", num: true },
          { key: "users", label: "Users", num: true },
          { key: "activeDays", label: "Active days", num: true },
        ],
        (kpis.byOrigin ?? []).filter((row) => row.sessions || row.routes)
      ),
    ],
  ],
  searches: ({ topSearches, emptySearches, searchFunnel }) => [
    searchFunnel &&
      el(
        "div",
        { class: "tiles" },
        tile("Searches", fmt(searchFunnel.searches)),
        tile("Opened a place", fmt(searchFunnel.opened)),
        tile("No result", fmt(searchFunnel.empty)),
        tile("Stopped", fmt(searchFunnel.stopped)),
        tile("Noise", fmt(searchFunnel.noise))
      ),
    topSearches && [
      el("h2", {}, "Top searches"),
      table(
        [
          { key: "term", label: "Term" },
          { key: "count", label: "Searches", num: true },
          { key: "count", label: "", bar: true },
        ],
        topSearches.items ?? [],
        { filter: true }
      ),
    ],
    emptySearches && [
      el("h2", {}, "Searches with no result"),
      table(
        [
          { key: "term", label: "Term" },
          { key: "count", label: "Searches", num: true },
          { key: "count", label: "", bar: true },
        ],
        emptySearches.items ?? [],
        { filter: true, empty: "No empty searches in this period." }
      ),
    ],
  ],
  routes: ({ routesSummary, topRoutes }) => [
    routesSummary &&
      el(
        "div",
        { class: "tiles" },
        tile("Routes", fmt(routesSummary.total)),
        tile(
          "Accessible",
          `${fmt(routesSummary.accessible)} · ${pct(routesSummary.accessibleShare)}`
        ),
        tile(
          "Mean distance",
          routesSummary.distanceAvgM === null
            ? "—"
            : `${fmt(Math.round(routesSummary.distanceAvgM))} m`
        ),
        ...(routesSummary.byProduct ?? []).map((row) =>
          tile(`Product: ${row.product}`, fmt(row.routes))
        )
      ),
    topRoutes && [
      el("h2", {}, "Most requested routes"),
      table(
        [
          { key: "destination", label: "Destination" },
          { key: "from", label: "From" },
          { key: "count", label: "Routes", num: true },
          { key: "count", label: "", bar: true },
        ],
        (topRoutes.items ?? []).map((row) => ({
          ...row,
          from: row.originName ? `${row.origin} · ${row.originName}` : row.origin,
        })),
        { filter: true }
      ),
    ],
  ],
}

let last = null

const draw = (result) => {
  last = result
  const range = Object.values(result.parts ?? {}).find((part) => part?.range)?.range
  $("title").textContent =
    `${result.client ?? "MapVX"} — ${REPORT_TITLES[result.report] ?? result.report}`
  $("meta").textContent = range
    ? `${range.from} → ${range.to} · MapVX analytics`
    : "MapVX analytics"
  const errors = Object.entries(result.errors ?? {}).map(([part, message]) =>
    el("div", { class: "error" }, `${part}: ${message}`)
  )
  $("content").replaceChildren(
    ...errors,
    ...[(sections[result.report] ?? sections.overview)(result.parts ?? {})].flat(3).filter(Boolean)
  )
}

const showMessage = (text, error = false) => {
  $("content").replaceChildren(el("div", { class: error ? "error" : "empty" }, text))
}

const applyTheme = (context) => {
  const dark =
    context?.theme === "dark" ||
    (!context?.theme && matchMedia("(prefers-color-scheme: dark)").matches)
  document.documentElement.dataset.theme = dark ? "dark" : "light"
}

const app = new App({ name: "mapvx-metrics", version: "0.1.0" }, {}, { autoResize: true })
app.ontoolresult = (result) => {
  if (result.isError) {
    $("meta").textContent = ""
    showMessage(
      result.content?.find((item) => item.type === "text")?.text ??
        "The metrics could not be read.",
      true
    )
    return
  }
  if (!result.structuredContent?.parts) {
    showMessage("This result carries no metrics to draw.", true)
    return
  }
  try {
    draw(result.structuredContent)
  } catch (error) {
    showMessage(`The metrics could not be drawn: ${error?.message ?? error}`, true)
  }
}
app.onhostcontextchanged = (context) => {
  applyTheme(context)
  if (last) draw(last)
}

applyTheme()
// For a local look at the page outside Claude: `?demo` draws a result kept in sessionStorage.
if (new URLSearchParams(location.search).has("demo")) {
  try {
    const demo = JSON.parse(sessionStorage.getItem("mapvx.metrics.demo") ?? "null")
    if (demo) draw(demo)
  } catch {
    // Nothing to show.
  }
}

try {
  await app.connect()
  applyTheme(app.getHostContext())
} catch (error) {
  // Outside Claude (the local preview) there is no host to answer: keep what is drawn.
  if (!last) showMessage(`Not connected to Claude: ${error?.message ?? error}`, true)
}
