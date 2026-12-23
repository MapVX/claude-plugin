// Who reads MapVX for the viewer: a person signed in with their MapVX portal
// account (Firebase Auth). There is no api key. Plain script, loaded after the
// vendored Firebase bundle and before app.js. app.js calls
// `window.MapVXAccount.connect(session)` once and gets back the SDK surface it
// uses:
//
//   getAvailablePlaces, getPlaceDetail, getSubPlaces, createMap
//
// The SDK runs with the person's ID token: maps come from the person's clients
// (`GET {portal}/users/me`), places from the SDK's bearer routes (/api/portal/*),
// and routes from /api/sdk/v2/route (SDK 4.10 and later, `SDKConfig.authToken`).
// The map reads its places and resolves clicks with the same token.
//
// The Firebase ID token stays in this page. The viewer never logs or stores it
// (Firebase keeps its own session in IndexedDB), and it only goes to the MapVX
// portal API and to the SDK's requests.
;(() => {
  "use strict"

  /** The client last shown, per Firebase project. Holds an id, nothing secret. */
  const CLIENT_STORAGE = "mapvx.viewer.client"
  /** Set while a Google redirect sign-in is away from the page. */
  const REDIRECT_STORAGE = "mapvx.viewer.redirect"
  const PASSWORD_CHANGE_REQUIRED = "PASSWORD_CHANGE_REQUIRED"
  const MAPVX_ADMIN_ROLE_ID = "0b58a191-5af8-4438-88b5-d95d80f4f373"
  const STAFF_ROLE_NAMES = new Set(["MapVX Admin", "MapVX View"])
  const MUST_CHANGE_PASSWORD_CLAIM = "mustChangePassword"
  /** A map waits for its 3D scene before it opens: past this, it opens in 2D. */
  const SCENE_TIMEOUT_MS = 8000

  const AUTH_MESSAGES = {
    "auth/invalid-credential": "The email or password is not right.",
    "auth/invalid-login-credentials": "The email or password is not right.",
    "auth/wrong-password": "The email or password is not right.",
    "auth/user-not-found": "The email or password is not right.",
    "auth/invalid-email": "That email address is not valid.",
    "auth/missing-password": "Enter your password.",
    "auth/user-disabled": "This account is disabled.",
    "auth/too-many-requests": "Too many attempts. Wait a moment and try again.",
    "auth/network-request-failed":
      "Google's sign-in service could not be reached. Check the connection.",
    "auth/popup-closed-by-user": "The Google window was closed before the sign-in finished.",
    "auth/unauthorized-domain":
      "This address is not allowed to sign in to MapVX (Firebase authorized domains).",
    "auth/operation-not-allowed": "This sign-in method is not enabled for MapVX.",
    "auth/account-exists-with-different-credential":
      "This email signs in with another method. Try email and password.",
  }

  const PASSWORD_CHANGE_TEXT =
    "An administrator set this account's password, and it has to be changed before MapVX data can be read. " +
    "Change it in the MapVX portal, then sign in here again."

  const elements = {
    account: document.getElementById("account"),
    notice: document.getElementById("notice"),
    noticeTitle: document.getElementById("notice-title"),
    noticeText: document.getElementById("notice-text"),
    panel: document.getElementById("sign-in"),
    google: document.getElementById("sign-in-google"),
    form: document.getElementById("sign-in-form"),
    email: document.getElementById("sign-in-email"),
    password: document.getElementById("sign-in-password"),
    error: document.getElementById("sign-in-error"),
    environment: document.getElementById("sign-in-environment"),
  }

  const firebase = () => window.MapVXFirebase

  /** The MapVX environment this viewer talks to, shown in the account menu. */
  let environmentName = "production"

  class PasswordChangeRequired extends Error {
    constructor() {
      super(PASSWORD_CHANGE_TEXT)
      this.name = "PasswordChangeRequired"
    }
  }

  // ── Small helpers ──────────────────────────────────────────────────────────

  const storage = {
    get(store, key) {
      try {
        return store.getItem(key)
      } catch {
        return null
      }
    },
    set(store, key, value) {
      try {
        if (value === null) store.removeItem(key)
        else store.setItem(key, value)
      } catch {
        // Unavailable storage only loses a preference.
      }
    },
  }

  /** Which part of the page shows: see the views in app.css. */
  const setView = (view) => {
    document.body.dataset.view = view
  }

  const showNotice = (title, text) => {
    elements.noticeTitle.textContent = title
    elements.noticeText.textContent = text
    elements.notice.hidden = false
    setView("notice")
  }

  /** A Firebase error as a sentence a person can act on. Never includes a token or an email. */
  const messageFor = (error) => {
    if (error instanceof PasswordChangeRequired) return error.message
    const code = typeof error?.code === "string" ? error.code : ""
    if (AUTH_MESSAGES[code]) return AUTH_MESSAGES[code]
    return code ? `The sign-in did not work (${code}).` : String(error?.message ?? error)
  }

  /** Starts over: app.js reads the account once, at start. */
  const restart = ({ keepMap = false } = {}) => {
    // A map of one account may not exist for the next one.
    if (!keepMap) history.replaceState(null, "", location.pathname)
    location.reload()
  }

  const userName = (user) => user.displayName || user.email || "Signed in"

  /** The person as a round badge with their initials (the menu button around it carries the name). */
  const avatar = (name) => {
    const element = document.createElement("span")
    element.className = "avatar"
    element.setAttribute("aria-hidden", "true")
    const words = name.split(/[\s@._-]+/).filter(Boolean)
    element.textContent =
      words.length > 1 ? `${words[0][0]}${words[1][0]}` : (words[0] ?? "?").slice(0, 2)
    return element
  }

  // ── Firebase ───────────────────────────────────────────────────────────────

  const startAuth = async (signIn) => {
    const { initializeApp, initializeAuth, indexedDBLocalPersistence, browserLocalPersistence } =
      firebase()
    const app = initializeApp(signIn.firebase)
    // No popup resolver here: Google's helper script loads only when a person picks Google.
    const auth = initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    })
    let redirectError = null
    if (storage.get(sessionStorage, REDIRECT_STORAGE)) {
      storage.set(sessionStorage, REDIRECT_STORAGE, null)
      try {
        await firebase().getRedirectResult(auth, firebase().browserPopupRedirectResolver)
      } catch (error) {
        redirectError = error
      }
    }
    await auth.authStateReady()
    return { auth, redirectError }
  }

  /** Google in a popup; when the popup is blocked, the same sign-in by redirecting this page. */
  const signInWithGoogle = async (auth) => {
    const {
      GoogleAuthProvider,
      signInWithPopup,
      signInWithRedirect,
      browserPopupRedirectResolver,
    } = firebase()
    const provider = new GoogleAuthProvider()
    try {
      await signInWithPopup(auth, provider, browserPopupRedirectResolver)
    } catch (error) {
      if (error?.code !== "auth/popup-blocked") throw error
      console.warn("The Google popup was blocked; signing in by redirect instead.")
      storage.set(sessionStorage, REDIRECT_STORAGE, "1")
      await signInWithRedirect(auth, provider, browserPopupRedirectResolver)
      // The page leaves for Google here; the result is read when it comes back.
      return new Promise(() => {})
    }
  }

  // ── Sign-in panel ──────────────────────────────────────────────────────────

  const openSignIn = (auth, { error = null, environment = "production" }) => {
    elements.error.hidden = !error
    elements.error.textContent = error ? messageFor(error) : ""
    // Production goes unlabelled; any other environment is named, so a test account is not confused for a real one.
    elements.environment.hidden = environment === "production"
    elements.environment.textContent = environment
    elements.panel.hidden = false
    setView("sign-in")

    const busy = (isBusy) => {
      for (const control of [
        elements.google,
        elements.email,
        elements.password,
        ...elements.form.elements,
      ]) {
        control.disabled = isBusy
      }
    }
    const attempt = async (signInFn) => {
      busy(true)
      elements.error.hidden = true
      try {
        await signInFn()
        restart()
      } catch (failure) {
        if (failure?.code === "auth/cancelled-popup-request") return
        elements.error.textContent = messageFor(failure)
        elements.error.hidden = false
      } finally {
        busy(false)
      }
    }

    elements.google.onclick = () => attempt(() => signInWithGoogle(auth))
    elements.form.onsubmit = (event) => {
      event.preventDefault()
      const email = elements.email.value.trim()
      const password = elements.password.value
      // The password field is cleared at once; Firebase holds nothing of it after the call.
      elements.password.value = ""
      attempt(() => firebase().signInWithEmailAndPassword(auth, email, password))
    }
    elements.email.focus?.()
  }

  // ── Header ─────────────────────────────────────────────────────────────────

  const chooseClient = (auth, client) => {
    storage.set(
      localStorage,
      clientKey(auth),
      JSON.stringify({ id: client.id, name: client.name, uuid: client.uuid ?? null })
    )
    restart()
  }

  let openPopover = null

  /**
   * A button that opens a floating panel under it. One is open at a time; a click
   * elsewhere or Escape closes it.
   */
  const popover = ({ className, label, content, popup = "dialog", onOpen = () => {} }) => {
    const wrapper = document.createElement("div")
    wrapper.className = `popover ${className}`
    const trigger = document.createElement("button")
    trigger.type = "button"
    trigger.className = "popover-trigger"
    trigger.setAttribute("aria-haspopup", popup)
    trigger.setAttribute("aria-expanded", "false")
    trigger.setAttribute("aria-label", label)
    trigger.title = label
    const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg")
    chevron.setAttribute("class", "popover-chevron")
    chevron.setAttribute("aria-hidden", "true")
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use")
    use.setAttribute("href", "#icon-chevron")
    chevron.append(use)
    trigger.append(...content, chevron)
    const panel = document.createElement("div")
    panel.className = "popover-panel"
    panel.hidden = true

    const onPointer = (event) => {
      if (!wrapper.contains(event.target)) close()
    }
    const onKey = (event) => {
      if (event.key !== "Escape") return
      // Handled here: the page's own Escape (unselecting a place) leaves it alone.
      event.preventDefault()
      close()
      trigger.focus()
    }
    const close = () => {
      if (panel.hidden) return
      panel.hidden = true
      trigger.setAttribute("aria-expanded", "false")
      document.removeEventListener("pointerdown", onPointer, true)
      document.removeEventListener("keydown", onKey, true)
      if (openPopover === close) openPopover = null
    }
    const open = () => {
      openPopover?.()
      panel.hidden = false
      trigger.setAttribute("aria-expanded", "true")
      document.addEventListener("pointerdown", onPointer, true)
      document.addEventListener("keydown", onKey, true)
      openPopover = close
      onOpen()
    }
    trigger.addEventListener("click", () => (panel.hidden ? open() : close()))
    wrapper.append(trigger, panel)
    return { wrapper, panel, close }
  }

  const textElement = (tag, className, text) => {
    const element = document.createElement(tag)
    element.className = className
    element.textContent = text
    return element
  }

  /**
   * The client being shown, and the way to change it: one button that opens a search
   * over the person's clients. MapVX staff can show any client, not only the ones they
   * belong to, so for them the search also asks the portal's client list. The portal
   * decides what each account may read; this only keeps the wider search away from
   * people who have no use for it.
   */
  const clientPicker = (auth, { clients, clientId, isStaff, portalApiUrl }) => {
    const current = clients.find((client) => client.id === clientId) ?? null
    const canSearchAll = isStaff && Boolean(portalApiUrl)
    if (!canSearchAll && clients.length <= 1) {
      return current ? textElement("span", "client-name", current.name) : null
    }
    const input = document.createElement("input")
    input.type = "search"
    input.className = "popover-search"
    input.placeholder = canSearchAll ? "Search every client" : "Search your clients"
    input.setAttribute("aria-label", input.placeholder)
    input.autocomplete = "off"
    input.spellcheck = false
    const list = document.createElement("ul")
    list.className = "popover-list"
    list.setAttribute("aria-label", "Clients")
    const hint = textElement("p", "popover-hint", "")

    const render = (shown, note) => {
      list.replaceChildren(
        ...shown.map((client) => {
          const option = textElement("button", "popover-option", client.name)
          option.type = "button"
          if (client.id === clientId) option.setAttribute("aria-current", "true")
          option.addEventListener("click", () => {
            if (client.id === clientId) picker.close()
            else chooseClient(auth, client)
          })
          const item = document.createElement("li")
          item.append(option)
          return item
        })
      )
      hint.textContent = note
      hint.hidden = !note
    }

    const local = (text) => {
      const query = text.toLocaleLowerCase()
      return clients.filter((client) => client.name.toLocaleLowerCase().includes(query))
    }
    let shown = clients
    let timer = null
    let latest = 0
    const update = () => {
      const text = input.value.trim()
      clearTimeout(timer)
      shown = local(text)
      // The portal needs two characters to search.
      if (!canSearchAll || text.length < 2) {
        render(
          shown,
          shown.length
            ? canSearchAll
              ? "Type two letters to search every client."
              : ""
            : "No client matches."
        )
        return
      }
      render(shown, "Searching…")
      const ticket = ++latest
      timer = setTimeout(async () => {
        try {
          const token = await auth.currentUser.getIdToken()
          const found = await searchClients(portalApiUrl, token, text)
          if (ticket !== latest) return
          const known = new Set(shown.map((client) => client.id))
          shown = [...shown, ...found.filter((client) => !known.has(client.id))]
          render(shown, shown.length ? "" : "No client matches.")
        } catch (error) {
          if (ticket !== latest) return
          render(shown, messageFor(error))
        }
      }, 300)
    }
    input.addEventListener("input", update)
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && shown.length > 0) chooseClient(auth, shown[0])
    })

    const name = textElement("span", "popover-value", current?.name ?? "Choose a client")
    const picker = popover({
      className: "client-picker",
      label: current ? `Client: ${current.name}. Change client` : "Choose a client",
      content: [name],
      onOpen: () => {
        input.value = ""
        update()
        input.focus()
      },
    })
    picker.panel.append(input, hint, list)
    return picker.wrapper
  }

  /** The person's menu: who is signed in, to which MapVX environment, and signing out. */
  const accountMenu = (auth, { isStaff }) => {
    const user = auth.currentUser
    const name = userName(user)
    const role = isStaff ? "MapVX staff" : "MapVX account"
    const menu = popover({
      className: "account-menu",
      label: `${name} — account menu`,
      popup: "menu",
      content: [avatar(name), textElement("span", "account-name", name)],
    })
    const who = document.createElement("div")
    who.className = "menu-who"
    who.append(textElement("strong", "menu-name", name))
    if (user.email && user.email !== name)
      who.append(textElement("span", "menu-detail", user.email))
    who.append(textElement("span", "menu-detail", role))

    const environment = document.createElement("div")
    environment.className = "menu-row"
    const badge = textElement("span", "badge", environmentName)
    badge.dataset.environment = environmentName
    environment.append(textElement("span", "menu-label", "Environment"), badge)

    const signOut = textElement("button", "menu-item", "Sign out")
    signOut.type = "button"
    signOut.setAttribute("role", "menuitem")
    signOut.addEventListener("click", async () => {
      await firebase().signOut(auth)
      restart()
    })
    menu.panel.append(who, environment, document.createElement("hr"), signOut)
    return menu.wrapper
  }

  // ── Map styles (MapVX staff) ───────────────────────────────────────────────

  /** A registry name: `{ default, es, en }` or a plain string. */
  const localizedName = (name) =>
    (name && typeof name === "object"
      ? name.es || name.default || name.en || Object.values(name).find(Boolean)
      : name) || ""

  const MAX_LISTED_STYLES = 60

  /**
   * The styles MapVX staff can show a map with, from the portal's staff routes: the client's
   * styles per product (`/map-style-scopes`, client × platform × map × variant) and the whole
   * style registry (`/map-styles/registry`). A style is then read with
   * `/portal/mapStyleJson`, which signs its tiles for the person, as the client's own style is.
   * Never the styles assigned to api keys: the viewer reads no api key.
   */
  const mapStylesReader = (auth, portalApiUrl, clientUuid) => {
    let registry = null
    const read = async (path, what) => {
      const token = await auth.currentUser.getIdToken()
      const body = await portalGet(`${portalApiUrl}${path}`, token, what)
      return body?.data ?? body
    }
    const loadRegistry = () => {
      registry ??= read("/map-styles/registry", "the style registry")
        .then((rows) =>
          (Array.isArray(rows) ? rows : [])
            .map((row) => ({
              ref: row.firebaseId || row.path,
              path: row.path,
              name: localizedName(row.name) || row.path,
            }))
            .filter((style) => style.ref)
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
        )
        .catch((error) => {
          registry = null
          throw error
        })
      return registry
    }
    return {
      /** `{ products, registry }` for one map: its client's per-product styles first, then every style. */
      async options(mapId) {
        const styles = await loadRegistry()
        const nameOf = (ref) =>
          styles.find((style) => style.ref === ref || style.path === ref)?.name ?? ref
        let products = []
        if (clientUuid) {
          const matrix = await read(
            `/map-style-scopes?clientId=${encodeURIComponent(clientUuid)}`,
            "the client's styles"
          ).catch(() => null)
          products = (matrix?.scopes ?? [])
            .filter((scope) => !scope.placeFb || scope.placeFb === mapId)
            .map((scope) => ({
              ref: scope.styleRef,
              theme: scope.variant || "light",
              label: `${scope.platformName ?? "Every product"} · ${scope.variant || "light"}`,
              detail: nameOf(scope.styleRef),
            }))
        }
        return { products, registry: styles }
      },
      /** The style JSON of `ref` for map `mapId`, with its tiles signed for the person. */
      async load(ref, mapId, theme = "light") {
        const query = new URLSearchParams({ place_id: mapId, style_ref: ref, styleTheme: theme })
        const body = await read(`/portal/mapStyleJson?${query}`, "the map style")
        const style = body?.style
        if (!Array.isArray(style?.layers)) throw new Error("The map style could not be read.")
        return style
      },
    }
  }

  /**
   * The style switch of the header (MapVX staff): the client's style, the client's styles per
   * product for the map on screen, and a search over the registry. `choose(choice)` gets
   * `{ ref, theme, label }`, or null for the client's style.
   */
  const stylePicker = (styles, { mapId, choose }) => {
    const input = document.createElement("input")
    input.type = "search"
    input.className = "popover-search"
    input.placeholder = "Search every style"
    input.setAttribute("aria-label", input.placeholder)
    input.autocomplete = "off"
    input.spellcheck = false
    const list = document.createElement("ul")
    list.className = "popover-list"
    list.setAttribute("aria-label", "Map styles")
    const hint = textElement("p", "popover-hint", "")
    let current = null
    let loaded = { products: [], registry: [] }

    const option = (label, detail, choice) => {
      const button = document.createElement("button")
      button.type = "button"
      button.className = "popover-option"
      button.append(textElement("span", "option-label", label))
      if (detail) button.append(textElement("span", "option-detail", detail))
      if ((choice?.ref ?? null) === (current?.ref ?? null))
        button.setAttribute("aria-current", "true")
      button.addEventListener("click", () => {
        picker.close()
        current = choice
        name.textContent = choice?.label ?? "Client style"
        choose(choice)
      })
      const item = document.createElement("li")
      item.append(button)
      return item
    }
    const heading = (text) => {
      const item = textElement("li", "popover-heading", text)
      item.setAttribute("role", "presentation")
      return item
    }

    const render = () => {
      const query = input.value.trim().toLocaleLowerCase()
      const matches = (text) => !query || text.toLocaleLowerCase().includes(query)
      const items = []
      if (matches("client style"))
        items.push(option("Client style", "What the client's own maps use", null))
      const products = loaded.products.filter((choice) =>
        matches(`${choice.label} ${choice.detail}`)
      )
      if (products.length)
        items.push(
          heading("By product"),
          ...products.map((choice) => option(choice.label, choice.detail, choice))
        )
      const found = loaded.registry.filter((style) => matches(style.name))
      if (found.length) {
        items.push(heading(query ? "Styles" : "All styles"))
        items.push(
          ...found
            .slice(0, MAX_LISTED_STYLES)
            .map((style) =>
              option(style.name, null, { ref: style.ref, theme: "light", label: style.name })
            )
        )
      }
      list.replaceChildren(...items)
      hint.textContent =
        found.length > MAX_LISTED_STYLES
          ? `First ${MAX_LISTED_STYLES} of ${found.length}: type to narrow.`
          : loaded.products.length === 0 && !query
            ? "This client has no style per product yet."
            : ""
      hint.hidden = !hint.textContent
    }
    input.addEventListener("input", render)

    const name = textElement("span", "popover-value", "Client style")
    const picker = popover({
      className: "style-picker",
      label: "Map style",
      content: [name],
      onOpen: async () => {
        input.value = ""
        hint.textContent = "Loading styles…"
        hint.hidden = false
        list.replaceChildren()
        input.focus()
        try {
          loaded = await styles.options(mapId())
          render()
        } catch (error) {
          hint.textContent = messageFor(error)
        }
      },
    })
    picker.panel.append(input, hint, list)
    return picker.wrapper
  }

  const renderUserAccount = (
    auth,
    { clients = [], clientId = null, isStaff = false, portalApiUrl }
  ) => {
    const parts = [
      clientPicker(auth, { clients, clientId, isStaff, portalApiUrl }),
      accountMenu(auth, { isStaff }),
    ]
    elements.account.replaceChildren(...parts.filter(Boolean))
    elements.account.hidden = false
  }

  // ── Signed-in mode ─────────────────────────────────────────────────────────

  const clientKey = (auth) => `${CLIENT_STORAGE}.${auth.app.options.projectId}`

  /** The client last chosen: `{ id, name }`, or a bare id as stored before staff could pick any client. */
  const storedClient = (auth) => {
    const raw = storage.get(localStorage, clientKey(auth))
    if (!raw) return null
    try {
      const parsed = JSON.parse(raw)
      if (typeof parsed?.id === "string" && parsed.id) {
        return {
          id: parsed.id,
          name: String(parsed.name || parsed.id),
          uuid: typeof parsed.uuid === "string" ? parsed.uuid : null,
        }
      }
    } catch {
      // A bare id.
    }
    return { id: raw, name: raw }
  }

  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })

  const portalGet = async (url, token, what) => {
    const response = await fetch(url, {
      headers: { authorization: `Bearer ${token}` },
      credentials: "omit",
    })
    if (response.status === 403) {
      const body = await response.json().catch(() => null)
      if (body?.code === PASSWORD_CHANGE_REQUIRED) throw new PasswordChangeRequired()
      throw new Error("The MapVX portal refused this account (403).")
    }
    if (response.status === 404) return null
    if (!response.ok)
      throw new Error(`The MapVX portal answered ${response.status} when asked for ${what}.`)
    return response.json()
  }

  /**
   * The person's clients from the portal, by the id the SDK's bearer routes call
   * `institutionId`, and whether the account is MapVX staff (a role with
   * `isGlobalRole` in any of its spaces — the portal's own test).
   */
  const fetchClients = async (portalApiUrl, token) => {
    const body = await portalGet(`${portalApiUrl}/users/me`, token, "your clients")
    const me = body?.data ?? body
    const spaces = Array.isArray(me?.userSpaces) ? me.userSpaces : []
    const clients = new Map()
    for (const space of spaces) {
      const id = space?.client?.firebaseId
      if (typeof id === "string" && id && !clients.has(id)) {
        // `id` is what the SDK's bearer routes call `institutionId`; `uuid` is what the portal's analytics take.
        clients.set(id, {
          id,
          name: space.client.name || id,
          uuid: typeof space.client.id === "string" ? space.client.id : null,
        })
      }
    }
    return {
      clients: [...clients.values()].sort(byName),
      isStaff: spaces.some((space) => isStaffRole(space?.role)),
    }
  }

  /**
   * The portal web app's own test (`role.utils.ts` in mvx-client-portal): the
   * global flag, or the MapVX roles by id or name. The name matters in production,
   * where the "MapVX Admin" role is stored with `isGlobalRole: false`.
   */
  const isStaffRole = (role) =>
    role?.isGlobalRole === true ||
    role?.id === MAPVX_ADMIN_ROLE_ID ||
    STAFF_ROLE_NAMES.has(role?.name?.trim())

  /** Clients whose name contains `text`, from the portal's client list (staff). */
  const searchClients = async (portalApiUrl, token, text) => {
    const query = new URLSearchParams({
      ...(text ? { search: text } : {}),
      limit: "50",
      offset: "0",
    })
    const body = await portalGet(`${portalApiUrl}/clients?${query}`, token, "clients")
    const rows = Array.isArray(body?.data) ? body.data : []
    return rows
      .filter((row) => typeof row?.firebaseId === "string" && row.firebaseId)
      .map((row) => ({
        id: row.firebaseId,
        name: row.name || row.firebaseId,
        uuid: typeof row.id === "string" ? row.id : null,
      }))
      .sort(byName)
  }

  /**
   * Reads the portal's analytics endpoints for one client. Staff use the staff routes
   * (`/admin/analytics`, any client); everyone else the client routes (`/analytics`),
   * where the portal checks membership and whether analytics are on for that client.
   */
  const analyticsReader =
    (auth, portalApiUrl, { isStaff, clientUuid, clientName }) =>
    async (path, params = {}) => {
      if (!clientUuid) {
        throw new Error(
          `The analytics of ${clientName} need its portal id: pick the client again in the viewer's header.`
        )
      }
      const query = new URLSearchParams({ clientId: clientUuid })
      for (const [key, value] of Object.entries(params)) {
        if (value === undefined || value === null || value === "") continue
        for (const item of Array.isArray(value) ? value : [value]) query.append(key, String(item))
      }
      const base = `${portalApiUrl}${isStaff ? "/admin/analytics" : "/analytics"}`
      const token = await auth.currentUser.getIdToken()
      const response = await fetch(`${base}${path}?${query}`, {
        headers: { authorization: `Bearer ${token}` },
        credentials: "omit",
      })
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        const code = typeof body?.code === "string" ? ` (${body.code})` : ""
        const message = typeof body?.message === "string" ? `: ${body.message}` : ""
        throw new Error(`The MapVX portal answered ${response.status}${code} for ${path}${message}`)
      }
      const body = await response.json()
      return body?.data ?? body
    }

  /**
   * Reads that go out as a POST because they carry a body, and change nothing: the merged
   * configuration of a map (`/config-layers/places/:placeFb/effective`).
   */
  const POST_READS = [/^\/config-layers\/places\/[^/?#]+\/effective$/]

  /**
   * Reads one portal API path (`/maps-groups/…`, `/config-layers/…`) as the signed-in person, for
   * the layout mode (viewer/layout.js) and the personalization (viewer/appearance.js). The viewer
   * writes nothing to MapVX: GET, or a POST only for the reads in `POST_READS`. Answers the body's
   * `data` when it has one, null on 404.
   */
  const portalReader =
    (auth, portalApiUrl) =>
    async (path, { body: query } = {}) => {
      if (query !== undefined && !POST_READS.some((pattern) => pattern.test(path)))
        throw new Error(`The viewer only reads MapVX: ${path} is not a read.`)
      const token = await auth.currentUser.getIdToken()
      const response = await fetch(`${portalApiUrl}${path}`, {
        method: query === undefined ? "GET" : "POST",
        headers: {
          authorization: `Bearer ${token}`,
          ...(query === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(query === undefined ? {} : { body: JSON.stringify(query) }),
        credentials: "omit",
      })
      if (response.status === 404) return null
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        const code = typeof body?.code === "string" ? ` (${body.code})` : ""
        const reason =
          response.status === 403
            ? path.startsWith("/config-layers/")
              ? ": the configuration of maps is for MapVX staff"
              : ": this account cannot open that maps group"
            : typeof body?.message === "string"
              ? `: ${body.message}`
              : ""
        throw new Error(`The MapVX portal answered ${response.status}${code} for ${path}${reason}`)
      }
      const body = await response.json()
      return body && typeof body === "object" && "data" in body ? body.data : body
    }

  /**
   * The SDK with no api key, reading through the person's ID token: places, maps and
   * (SDK 4.10) routes and search all go out with it.
   */
  const bearerSdk = (auth, session, institutionId, initialToken) => {
    const base = window.MapVX.initializeSDK("", {
      lang: session.lang,
      prefetchAvailablePlaces: false,
      authToken: initialToken,
      ...(session.apiUrl ? { apiUrl: session.apiUrl } : {}),
      // The portal's host serves `/api/portal/*`. Without it the SDK sends those requests to `apiUrl`.
      portalApiUrl: new URL(session.signIn.portalApiUrl).origin,
    })
    let token = initialToken
    // Firebase refreshes the token before it expires. `setAuthToken` renews the SDK and every
    // map it created with a token; `token` is kept for createMap, which is synchronous.
    firebase().onIdTokenChanged(auth, (user) => {
      if (!user) {
        // Signed out in another tab of the viewer.
        restart({ keepMap: true })
        return
      }
      user.getIdToken().then((next) => {
        token = next
        base.setAuthToken(next)
      })
    })
    const freshToken = async () => {
      token = await auth.currentUser.getIdToken()
      return token
    }
    const overrides = {
      getAvailablePlaces: async () =>
        base.getPlacesFromInstitution(institutionId, await freshToken()),
      getPlaceDetail: async (place) => base.getAnyPlaceDetail(place, await freshToken()),
      getSubPlaces: async (parentPlaceId) =>
        base.getAnySubPlaces(parentPlaceId, await freshToken()),
      // The map's configuration from the backend (zoom limits, navigation bounds), read as the person.
      getConfiguration: async (placeId) => base.getAnyConfiguration(placeId, await freshToken()),
      // The map's published 3D scene (GLB models with signed addresses). The SDK asks for it with
      // an api key; the portal also answers it to a signed-in person, for the places of their
      // clients (any place for staff). Null when nothing is published, or when the place is not
      // theirs: the portal answers both with 404.
      getScene3DConfig: async (placeId) => {
        const portalApiUrl = session.signIn?.portalApiUrl
        if (!portalApiUrl) return null
        const response = await fetch(
          `${portalApiUrl}/sdk/v2/place/${encodeURIComponent(placeId)}/3d-config?channel=live`,
          {
            headers: { authorization: `Bearer ${await freshToken()}` },
            cache: "no-store",
            signal: AbortSignal.timeout(SCENE_TIMEOUT_MS),
          }
        )
        if (response.status === 404) return null
        if (!response.ok) throw new Error(`The portal answered ${response.status}`)
        const scene = await response.json()
        if (typeof scene?.formatVersion !== "number" || typeof scene.models !== "object") {
          throw new Error("The answer is not a published 3D scene")
        }
        return scene
      },
      // `institutionId` is required with the token: without it the style request 404s and the map never loads.
      // A map does not inherit the SDK's token: it gets its own, and the SDK renews it from then on.
      createMap: (container, config) =>
        base.createMap(container, { ...config, authToken: token, institutionId }),
    }
    return new Proxy(base, {
      get(target, property) {
        if (Object.hasOwn(overrides, property)) return overrides[property]
        const value = Reflect.get(target, property, target)
        return typeof value === "function" ? value.bind(target) : value
      },
    })
  }

  const connectUser = async (auth, session) => {
    renderUserAccount(auth, {})
    const user = auth.currentUser
    try {
      const { claims } = await user.getIdTokenResult()
      if (claims?.[MUST_CHANGE_PASSWORD_CLAIM] === true) throw new PasswordChangeRequired()
      const token = await user.getIdToken()
      const portalApiUrl = session.signIn.portalApiUrl
      const { clients, isStaff } = await fetchClients(portalApiUrl, token)
      const stored = storedClient(auth)
      // Staff may have picked a client they are not a member of: keep it in the list.
      if (isStaff && stored && !clients.some((candidate) => candidate.id === stored.id)) {
        clients.push(stored)
        clients.sort(byName)
      }
      if (clients.length === 0) {
        renderUserAccount(auth, { isStaff, portalApiUrl })
        showNotice(
          isStaff ? "Choose a client" : "No client on this account",
          isStaff
            ? "Choose the client to show with the client button in the header."
            : "This MapVX account is not part of any client with maps."
        )
        return null
      }
      const client = clients.find((candidate) => candidate.id === stored?.id) ?? clients[0]
      // A client chosen before the viewer kept portal ids has none: staff can look it up by name.
      if (!client.uuid && isStaff) {
        const found = await searchClients(portalApiUrl, token, client.name).catch(() => [])
        client.uuid = found.find((candidate) => candidate.id === client.id)?.uuid ?? null
      }
      storage.set(localStorage, clientKey(auth), JSON.stringify(client))
      renderUserAccount(auth, { clients, clientId: client.id, isStaff, portalApiUrl })
      const staffStyles =
        isStaff && portalApiUrl ? mapStylesReader(auth, portalApiUrl, client.uuid ?? null) : null
      return {
        mode: "user",
        isStaff,
        client: { id: client.id, name: client.name },
        // The portal's usage analytics of this client, read with the person's own token.
        analytics: analyticsReader(auth, portalApiUrl, {
          isStaff,
          clientUuid: client.uuid ?? null,
          clientName: client.name,
        }),
        // The layout editor's drafts and floor plans (maps groups), read with the person's own token.
        portal: portalReader(auth, portalApiUrl),
        sdk: bearerSdk(auth, session, client.id, token),
        // MapVX staff can show a map with another style (per product, or any in the registry).
        styles: staffStyles,
        styleSwitch: staffStyles ? (options) => stylePicker(staffStyles, options) : null,
        noMapsMessage: `${client.name} has no map this account can show.`,
      }
    } catch (error) {
      if (error instanceof PasswordChangeRequired)
        showNotice("Change your password first", error.message)
      else showNotice("Your clients could not be loaded", messageFor(error))
      return null
    }
  }

  // ── Entry point ────────────────────────────────────────────────────────────

  /**
   * Signs the person in and returns `{ mode, sdk, noMapsMessage, … }`, or null when the
   * page shows the sign-in or a notice instead of a map.
   */
  const connect = async (session) => {
    // The mode the viewer kept before 0.6, when an api key was an option.
    storage.set(localStorage, "mapvx.viewer.mode", null)
    environmentName = session.environment || "production"
    if (!session.signIn || !firebase()) {
      showNotice(
        "Sign-in is unavailable",
        "The viewer could not load MapVX's sign-in. Reload the page."
      )
      return null
    }
    let auth
    let redirectError = null
    try {
      ;({ auth, redirectError } = await startAuth(session.signIn))
    } catch (error) {
      showNotice("Sign-in is unavailable", messageFor(error))
      return null
    }
    if (auth.currentUser) return connectUser(auth, session)
    openSignIn(auth, { error: redirectError, environment: session.environment })
    return null
  }

  window.MapVXAccount = Object.freeze({ connect })
})()
