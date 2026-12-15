// What the site says about each tool, skill and agent of the plugin, in Spanish and (`en`) English: the group a tool
// belongs to and what it is for, in words for people. Names, descriptions as Claude reads them and
// schemas come from the code (src/generated/reference.json); this file adds only what the code
// does not say.
//
// test/docsCoverage.test.ts (at the repository root) fails when a tool, skill or agent of the
// plugin has no entry here, or an entry names one that no longer exists.

export type ToolGroup = "viewer" | "data" | "routes" | "chat" | "personalization" | "layout"

export interface ToolGroupInfo {
  readonly label: string
  readonly intro: string
  /** The same, in English. */
  readonly en: { readonly label: string; readonly intro: string }
}

export const TOOL_GROUPS: Readonly<Record<ToolGroup, ToolGroupInfo>> = {
  viewer: {
    label: "Mover el viewer",
    intro:
      "Abren el viewer y lo mueven: qué mapa, qué piso, qué lugares se ven. Necesitan el viewer abierto y visible.",
    en: {
      label: "Move the viewer",
      intro:
        "Open the viewer and move it: which map, which floor, which places are on screen. They need the viewer open and visible.",
    },
  },
  data: {
    label: "Leer lugares y mapas",
    intro:
      "Leen el contenido publicado de MapVX a través del viewer, como lo ve la cuenta con sesión iniciada. Devuelven ids reales para pasar a las demás herramientas.",
    en: {
      label: "Read places and maps",
      intro:
        "Read MapVX's published content through the viewer, as the signed-in account sees it. They return real ids to pass to the other tools.",
    },
  },
  routes: {
    label: "Rutas y revisión",
    intro: "Calculan rutas y revisan qué lugares no tienen forma o posición en el mapa.",
    en: {
      label: "Routes and checks",
      intro: "Work out routes and check which places have no shape or position on the map.",
    },
  },
  chat: {
    label: "En el chat (MCP Apps)",
    intro:
      "Además del texto, la app de escritorio de Claude las dibuja dentro de la conversación: un mapa interactivo, gráficos y tablas, o la vista previa del kiosco. En la terminal el resultado es solo texto.",
    en: {
      label: "In the chat (MCP Apps)",
      intro:
        "Besides the text, the Claude desktop app draws them inside the conversation: an interactive map, charts and tables, or the kiosk preview. In the terminal the result is text only.",
    },
  },
  personalization: {
    label: "Archivos de la personalización",
    intro:
      "Llevan a MapVX los archivos de tu computador que usa una personalización (forma del pin, íconos, tipografía, fotos de categorías). No guardan la personalización: eso lo hace el conector.",
    en: {
      label: "Personalization files",
      intro:
        "Take files from your computer that a personalization uses (pin shape, icons, typeface, category photos) to MapVX. They do not save the personalization: the connector does.",
    },
  },
  layout: {
    label: "Borrador del editor de mapas",
    intro:
      "Muestran el borrador del editor de mapas del portal y previsualizan cambios sin guardar nada. Guardar y publicar es tarea del conector.",
    en: {
      label: "Map editor draft",
      intro:
        "Show the portal's map editor draft and preview changes without saving anything. Saving and publishing are the connector's job.",
    },
  },
}

export interface ToolInfo {
  readonly group: ToolGroup
  /** What it is for, in one or two sentences. */
  readonly summary: string
  /** Who can use it, when not everyone with a MapVX account can. */
  readonly access?: string
  /** The same, in English. */
  readonly en: { readonly summary: string; readonly access?: string }
}

export const TOOLS: Readonly<Record<string, ToolInfo>> = {
  viewer_open: {
    group: "viewer",
    summary:
      "Arranca el viewer local si hace falta y devuelve su dirección para abrirla. En la app de escritorio, Claude la abre en el Browser pane; en la terminal, te la da para que la abras en tu navegador.",
    en: {
      summary:
        "Starts the local viewer if needed and returns its address to open. In the desktop app, Claude opens it in the Browser pane; in the terminal, Claude gives it to you to open in your browser.",
    },
  },
  viewer_get_state: {
    group: "viewer",
    summary:
      "Lo que muestra el viewer: el mapa, el piso, el lugar seleccionado, los pisos del mapa y la cuenta (si es staff de MapVX y qué cliente se ve).",
    en: {
      summary:
        "What the viewer shows: the map, the floor, the selected place, the map's floors and the account (whether it is MapVX staff and which client is shown).",
    },
  },
  viewer_show_map: {
    group: "viewer",
    summary: "Carga un mapa en el viewer y lo encuadra en sus lugares.",
    en: { summary: "Loads a map in the viewer and frames its places." },
  },
  viewer_show_place: {
    group: "viewer",
    summary:
      "Selecciona un lugar por id, código o nombre exacto. Cambia de piso si hace falta, lo encuadra y lo marca.",
    en: {
      summary:
        "Selects a place by id, code or exact name. Changes floor if needed, frames it and marks it.",
    },
  },
  viewer_set_floor: {
    group: "viewer",
    summary: "Cambia de piso, por clave o por nombre.",
    en: { summary: "Changes floor, by key or by name." },
  },
  viewer_highlight_places: {
    group: "viewer",
    summary:
      "Colorea varios lugares a la vez y encuadra los del piso que se ve. Dice cuáles quedaron en otros pisos.",
    en: {
      summary:
        "Colors several places at once and frames those on the floor on screen. Says which ones are on other floors.",
    },
  },
  viewer_add_markers: {
    group: "viewer",
    summary:
      "Pone pines con etiqueta en coordenadas. Sirve, por ejemplo, para mostrar dónde iría un lugar que todavía no está publicado.",
    en: {
      summary:
        "Puts labeled pins at coordinates. Useful, for example, to show where a place that is not published yet would go.",
    },
  },
  viewer_clear: {
    group: "viewer",
    summary: "Quita la selección, los destacados, los pines y las rutas. El mapa queda.",
    en: { summary: "Removes the selection, highlights, pins and routes. The map stays." },
  },
  sdk_map_list: {
    group: "data",
    summary: "Los mapas del cliente elegido en el viewer, con sus ids.",
    en: { summary: "The maps of the client chosen in the viewer, with their ids." },
  },
  sdk_map_places: {
    group: "data",
    summary:
      "Todos los lugares de un mapa con los campos de una auditoría (categoría, pisos, posición, descripción, logo, horarios, tags) y conteos por piso y categoría.",
    en: {
      summary:
        "Every place of a map with the fields an audit checks (category, floors, position, description, logo, opening hours, tags) and counts by floor and category.",
    },
  },
  sdk_place_search: {
    group: "data",
    summary: "Busca lugares por nombre, categoría o código y devuelve ids, pisos y posiciones.",
    en: {
      summary: "Searches places by name, category or code and returns ids, floors and positions.",
    },
  },
  viewer_show_route: {
    group: "routes",
    summary:
      "Dibuja la ruta a pie entre dos lugares, si quieres sin escaleras (accesible), y devuelve distancia, tiempo, pisos y pasos.",
    en: {
      summary:
        "Draws the walking route between two places, step-free (accessible) if you want, and returns distance, time, floors and steps.",
    },
  },
  viewer_check_shapes: {
    group: "routes",
    summary:
      "Recorre los pisos y lista, por piso, los lugares que el mapa no dibuja como área y los que no tienen posición.",
    en: {
      summary:
        "Goes through the floors and lists, per floor, the places the map does not draw as an area and those with no position.",
    },
  },
  viewer_inline_map: {
    group: "chat",
    summary:
      "Dibuja dentro del chat un piso del mapa con lo que muestra el viewer: destacados, pines, ruta y el borrador del editor. Es interactivo (zoom, clic en un local) y queda en la conversación.",
    en: {
      summary:
        "Draws a floor of the map inside the chat with what the viewer shows: highlights, pins, route and the editor draft. It is interactive (zoom, click a store) and stays in the conversation.",
    },
  },
  viewer_metrics: {
    group: "chat",
    summary:
      "El uso del cliente según la analítica de MapVX: resumen (sesiones, usuarios, rutas por origen), búsquedas o rutas. En la app de escritorio se ve como indicadores, un gráfico y tablas.",
    access:
      "Cuenta de MapVX con sesión iniciada: el staff ve cualquier cliente; las demás cuentas, su propio cliente si tiene la analítica activa.",
    en: {
      summary:
        "The client's usage from MapVX analytics: overview (sessions, users, routes by origin), searches or routes. In the desktop app it shows as indicators, a chart and tables.",
      access:
        "A signed-in MapVX account: staff see any client; other accounts, their own client when its analytics are on.",
    },
  },
  viewer_appearance: {
    group: "chat",
    summary:
      "La personalización de los kioscos y del directorio QR de un mapa (colores, directorio, diseño, íconos, tipografía), con sus borradores. Previsualiza un cambio con las reglas del portal, sin guardar, y lista las llamadas del conector que lo guardan. En la app de escritorio se ve como la vista previa del kiosco, con pestañas para editar.",
    access: "Staff de MapVX: el portal reserva la configuración al staff.",
    en: {
      summary:
        "How a map's kiosks and QR directory look (colors, directory, layout, icons, typeface), with their drafts. Previews a change with the portal's rules, without saving, and lists the connector calls that save it. In the desktop app it shows as the kiosk preview, with tabs to edit.",
      access: "MapVX staff: the portal keeps this configuration for staff.",
    },
  },
  appearance_file_stash: {
    group: "personalization",
    summary:
      "La usa la vista previa del kiosco cuando eliges un archivo en ella: lo revisa como lo revisa MapVX al subirlo y lo guarda en tu computador hasta que se sube. Claude no la llama.",
    access: "Staff de MapVX, como viewer_appearance.",
    en: {
      summary:
        "Used by the kiosk preview when you pick a file in it: checks the file as MapVX does on upload and keeps it on your computer until it is uploaded. Claude does not call it.",
      access: "MapVX staff, like viewer_appearance.",
    },
  },
  appearance_upload_file: {
    group: "personalization",
    summary:
      "Un paso de guardar una personalización que usa un archivo de tu computador: sube ese archivo al enlace de MapVX que dio el conector. Solo sube archivos que se revisaron en la sesión, y solo al almacenamiento de MapVX.",
    access: "Staff de MapVX, como viewer_appearance.",
    en: {
      summary:
        "One step of saving a personalization that uses a file from your computer: uploads that file to the MapVX link the connector gave. It only uploads files checked in the session, and only to MapVX storage.",
      access: "MapVX staff, like viewer_appearance.",
    },
  },
  viewer_show_layout: {
    group: "layout",
    summary:
      "Dibuja sobre el mapa el borrador del editor de un grupo de mapas (espacios, muros, escaleras y ascensores, puertas, puntos y arcos de ruta) con los planos de cada piso.",
    en: {
      summary:
        "Draws a maps group's editor draft over the map (spaces, walls, stairs and lifts, doors, route points and arcs) with each floor's plan.",
    },
  },
  viewer_layout_features: {
    group: "layout",
    summary:
      "Los elementos de un piso del borrador: nombre, tipo, lugar vinculado, categoría, tags, y si lo pides, sus puntos en lat/lng o en píxeles del plano.",
    en: {
      summary:
        "The features of a floor of the draft: name, type, linked place, category, tags and, if asked, their points in lat/lng or in plan pixels.",
    },
  },
  viewer_layout_plane_image: {
    group: "layout",
    summary:
      "Un plano de piso (o una parte) como imagen con una grilla en píxeles, para que Claude lo lea.",
    en: {
      summary: "A floor plan (or part of it) as an image with a pixel grid, for Claude to read.",
    },
  },
  viewer_layout_preview: {
    group: "layout",
    summary:
      "Dibuja en naranja elementos propuestos, los revisa como el editor y devuelve exactamente lo que hay que guardar. No guarda nada.",
    en: {
      summary:
        "Draws proposed features in orange, checks them as the editor does and returns exactly what to save. Saves nothing.",
    },
  },
  viewer_layout_capture: {
    group: "layout",
    summary:
      "Una imagen del mapa tal como se ve, con el borrador, el plano y la vista previa, para revisar antes de guardar.",
    en: {
      summary:
        "An image of the map as it looks, with the draft, the plan and the preview, to check before saving.",
    },
  },
  viewer_layout_hide: {
    group: "layout",
    summary: "Quita el borrador, los planos y la vista previa. El mapa queda.",
    en: { summary: "Removes the draft, the plans and the preview. The map stays." },
  },
}

export interface SkillInfo {
  /** What it is for. */
  readonly summary: string
  /** Requests that trigger it, as people write them. */
  readonly examples: readonly string[]
  /** The team page that shows it at work. */
  readonly useCase?: string
  /** The same, in English. */
  readonly en: { readonly summary: string; readonly examples: readonly string[] }
}

export const SKILLS: Readonly<Record<string, SkillInfo>> = {
  mapvx: {
    summary:
      "Abrir y mover el viewer: qué herramienta usar para cada pregunta, cómo mostrar lugares y rutas, y qué hacer cuando el viewer no responde.",
    examples: ["Muéstrame el mapa de ETM Day", "¿Dónde está el stand de MapVX?", "/mapvx"],
    useCase: "/use-cases/find-places/",
    en: {
      summary:
        "Open and move the viewer: which tool to use for each question, how to show places and routes, and what to do when the viewer does not answer.",
      examples: ["Show me the ETM Day map", "Where is the MapVX stand?", "/mapvx"],
    },
  },
  "map-audit": {
    summary:
      "Auditar el contenido de un mapa: lugares sin forma o posición, categorías faltantes, nombres duplicados o mal escritos, pisos vacíos, fichas sin descripción, logo u horario; con el conector, también sus kioscos, eventos, campañas, anuncios y ofertas y, para el staff de MapVX, sus errores de ruta y el Sync Center. Muestra cada hallazgo en el mapa y no cambia nada.",
    examples: ["Audita el mapa de ETM Day", "¿Qué le falta a este mapa antes del evento?"],
    useCase: "/use-cases/audit-map/",
    en: {
      summary:
        "Audit a map's content: places with no shape or position, missing categories, duplicated or misspelled names, empty floors, places with no description, logo or opening hours; with the connector, also its kiosks, events, campaigns, ads and offers and, for MapVX staff, its route errors and the Sync Center. Shows each finding on the map and changes nothing.",
      examples: ["Audit the ETM Day map", "What is this map missing before the event?"],
    },
  },
  "layout-mapping": {
    summary:
      "Mapear un piso con IA en el borrador del editor: leer el plano, proponer espacios, puertas y rutas, previsualizarlos, guardarlos como borrador con el conector y pedir publicar solo si se lo pides.",
    examples: ["Mapea el piso 1 desde el plano", "Agrega la entrada del stand 12"],
    useCase: "/use-cases/map-a-floor/",
    en: {
      summary:
        "Map a floor with AI on the editor draft: read the plan, propose spaces, doors and routes, preview them, save them as a draft with the connector, and request publishing only if you ask.",
      examples: ["Map floor 1 from the plan", "Add the entrance of stand 12"],
    },
  },
  personalization: {
    summary:
      "Ver y cambiar cómo se ven los kioscos y el directorio QR de un mapa: colores de marca, directorio, íconos y tipografía, con la vista previa en el chat. Guarda borradores con el conector y publica solo si se lo pides.",
    examples: ["Pon los colores de marca en el kiosco", "Cambia el texto de bienvenida del QR"],
    useCase: "/use-cases/personalize/",
    en: {
      summary:
        "See and change how a map's kiosks and QR directory look: brand colors, directory, icons and typeface, with the preview in the chat. Saves drafts with the connector and publishes only if you ask.",
      examples: ["Put our brand colors on the kiosk", "Change the QR welcome text"],
    },
  },
  operations: {
    summary:
      "Operación para el staff de MapVX con el conector: revisar el Sync Center (cambios del CMS de un cliente y sus fallas), investigar los errores de ruta y el caché de rutas, ajustar los avisos de errores y administrar las API keys de un cliente por su referencia, sin ver nunca un token. Lo que ejecuta al instante lo pregunta antes; lo demás son propuestas que el staff aprueba.",
    examples: [
      "¿Qué cambios del CMS esperan en el Sync Center?",
      "¿Qué mapas fallan más al calcular rutas esta semana?",
      "Rota la API key de la web del cliente",
    ],
    useCase: "/use-cases/route-errors/",
    en: {
      summary:
        "Operations for MapVX staff with the connector: review the Sync Center (a client's CMS changes and its failures), investigate route errors and the route cache, adjust the error alerts and manage a client's API keys by reference, never seeing a token. What runs at once it asks first; the rest are proposals staff approve.",
      examples: [
        "Which CMS changes are waiting in the Sync Center?",
        "Which maps fail to route most this week?",
        "Rotate the API key of the client's website",
      ],
    },
  },
  "sdk-integration": {
    summary:
      "Escribir o revisar código que usa el SDK web de MapVX (@mapvx/web-js): inicializar, crear el mapa, lugares, marcadores, pisos, rutas, mapas con sesión, CSP y empaquetado, con mapas reales del viewer como ejemplo.",
    examples: [
      "Integra el mapa de ETM Day en mi app de React",
      "¿Por qué no carga el mapa del SDK en Angular?",
    ],
    useCase: "/use-cases/integrate-sdk/",
    en: {
      summary:
        "Write or review code that uses the MapVX web SDK (@mapvx/web-js): initializing, creating the map, places, markers, floors, routes, signed-in maps, CSP and bundling, with real maps from the viewer as examples.",
      examples: [
        "Put the ETM Day map in my React app",
        "Why does the SDK map not load in Angular?",
      ],
    },
  },
}

export const AGENTS: Readonly<
  Record<string, { readonly summary: string; readonly en: { readonly summary: string } }>
> = {
  "map-expert": {
    summary:
      "Un subagente para el trabajo de mapas que pide más que una consulta: auditorías, preguntas sobre todos los lugares de un mapa, rutas explicadas paso a paso y ayuda con el SDK. También revisa kioscos, eventos, campañas, errores de ruta y el Sync Center. Trabaja en su propio contexto con las herramientas del viewer y las de lectura del conector: no cambia nada en MapVX ni edita archivos.",
    en: {
      summary:
        "A subagent for map work that takes more than a lookup: audits, questions about every place of a map, routes explained step by step and help with the SDK. It also reviews kiosks, events, campaigns, route errors and the Sync Center. It works in its own context with the viewer's tools and the connector's read tools: it changes nothing in MapVX and does not edit files.",
    },
  },
}
