// What Claude did in each captured run (src/data/runs/<id>.json), in words for people. The example
// conversations show this line instead of the tool call: the reader sees what was asked, what
// Claude did and what came back, not tool names or JSON. The calls themselves stay documented in
// the reference (/reference/tools/).
//
// `kind` picks the line's icon: look (reads MapVX), map (moves the viewer), chat (draws in the
// chat), draft (writes a draft), request (asks MapVX staff to approve) or run (an operation that
// acts at once, after the person's yes).

export type ActionKind = "look" | "map" | "chat" | "draft" | "request" | "run"

export interface ActionInfo {
  readonly kind: ActionKind
  readonly es: string
  readonly en: string
}

export const ACTIONS: Readonly<Record<string, ActionInfo>> = {
  "carga-mapa": {
    kind: "look",
    es: "Revisa qué lugares tiene ya el mapa, para no duplicar",
    en: "Checks which places the map already has, so nothing is duplicated",
  },
  "carga-categorias": {
    kind: "look",
    es: "Busca en el catálogo de MapVX la categoría de cada local",
    en: "Looks up each store's category in the MapVX catalog",
  },
  "carga-revisar": {
    kind: "look",
    es: "Revisa las diez filas sin guardar nada: las diez se pueden crear",
    en: "Checks the ten rows without saving anything: all ten can be created",
  },
  "carga-guardar": {
    kind: "draft",
    es: "Guarda los diez locales como borradores",
    en: "Saves the ten stores as drafts",
  },
  "carga-pines": {
    kind: "map",
    es: "Pone un pin en el viewer donde irá cada local del segundo piso",
    en: "Pins each second-floor store where it will go, in the viewer",
  },
  "completar-buscar": {
    kind: "look",
    es: "Lee los locales del mapa, con su categoría y su piso",
    en: "Reads the map's stores, with their category and floor",
  },
  "completar-ficha": {
    kind: "look",
    es: "Lee la ficha completa de cada local, con su horario",
    en: "Reads each store's full record, with its opening hours",
  },
  "completar-categorias": {
    kind: "look",
    es: "Busca en el catálogo una categoría para cada local que no la tiene",
    en: "Looks up a category in the catalog for each store that has none",
  },
  "completar-categoria": {
    kind: "draft",
    es: "Guarda las dos categorías en los borradores",
    en: "Saves the two categories in the drafts",
  },
  "completar-horario": {
    kind: "draft",
    es: "Guarda el horario de la Heladería Polar en su borrador",
    en: "Saves Heladería Polar's opening hours in its draft",
  },
  "traducir-mapa": {
    kind: "look",
    es: "Revisa los idiomas del mapa: inglés el principal, y español",
    en: "Checks the map's languages: English is the main one, plus Spanish",
  },
  "traducir-ficha": {
    kind: "look",
    es: "Lee la ficha de cada local de comida, con su descripción",
    en: "Reads each food store's record, with its description",
  },
  "traducir-guardar": {
    kind: "draft",
    es: "Guarda las cuatro traducciones como borradores",
    en: "Saves the four translations as drafts",
  },
  "soporte-borrador": {
    kind: "map",
    es: "Abre en el viewer el borrador del editor del Lobby",
    en: "Opens the Lobby's editor draft in the viewer",
  },
  "soporte-red": {
    kind: "look",
    es: "Lee la red de rutas del Lobby: sus puntos y sus arcos",
    en: "Reads the Lobby's route network: its points and arcs",
  },
  "soporte-vista-previa": {
    kind: "map",
    es: "Dibuja en naranja el arco que falta, sin guardarlo",
    en: "Draws the missing arc in orange, without saving it",
  },
  "soporte-guardar": {
    kind: "draft",
    es: "Guarda el arco en el borrador del Lobby",
    en: "Saves the arc in the Lobby's draft",
  },
  "borrador-plano": {
    kind: "map",
    es: "Dibuja en el viewer el borrador del segundo piso",
    en: "Draws the second floor's draft in the viewer",
  },
  "borrador-pin": {
    kind: "map",
    es: "Pone un pin donde irá la Heladería Polar",
    en: "Pins where Heladería Polar will go",
  },
  "borrador-chat": {
    kind: "chat",
    es: "Deja el mismo mapa, con el pin, en el chat",
    en: "Leaves the same map, with the pin, in the chat",
  },
  "comparar-lugares": {
    kind: "look",
    es: "Lee los lugares de los tres pisos, con su categoría",
    en: "Reads the places on all three floors, with their category",
  },
  "campanas-crear": {
    kind: "draft",
    es: "Crea el borrador de la campaña «Temporada de verano»",
    en: "Creates the draft campaign “Temporada de verano”",
  },
  "campanas-video": {
    kind: "draft",
    es: "Agrega el video vertical a la campaña",
    en: "Adds the vertical video to the campaign",
  },
  "campanas-horario": {
    kind: "draft",
    es: "Fija los horarios: viernes a domingo, de 11:00 a 21:00",
    en: "Sets the schedule: Friday to Sunday, 11:00 to 21:00",
  },
  "campanas-activar": {
    kind: "request",
    es: "Pide activar la campaña en los dos kioscos: queda esperando aprobación en el portal",
    en: "Requests activating the campaign on both kiosks: it waits for approval in the portal",
  },
  "desarrollo-lugares": {
    kind: "look",
    es: "Lee los lugares del mapa, con sus ids y pisos",
    en: "Reads the map's places, with their ids and floors",
  },
  "desarrollo-buscar": {
    kind: "look",
    es: "Busca «MapVX» en el mapa y obtiene el id del stand",
    en: "Searches the map for “MapVX” and gets the stand's id",
  },
  "mapeo-borrador": {
    kind: "map",
    es: "Abre el borrador del editor de mapas en el viewer",
    en: "Opens the map editor's draft in the viewer",
  },
  "mapeo-plano": {
    kind: "look",
    es: "Lee el plano del Piso 8, con una grilla para ubicar cada esquina",
    en: "Reads the floor plan of Piso 8, with a grid to place every corner",
  },
  "mapeo-vista-previa": {
    kind: "map",
    es: "Dibuja la propuesta en naranja y la revisa como el editor, sin guardar",
    en: "Draws the proposal in orange and checks it as the editor would, without saving",
  },
  "mapeo-chat": {
    kind: "chat",
    es: "Muestra la vista previa en el chat",
    en: "Shows the preview in the chat",
  },
  "mapeo-guardar": {
    kind: "draft",
    es: "Guarda los 26 elementos y los 16 arcos en el borrador del Piso 8",
    en: "Saves the 26 features and 16 arcs to the Piso 8 draft",
  },
  "mapeo-guardado": {
    kind: "map",
    es: "Vuelve a dibujar el borrador, ya guardado",
    en: "Draws the draft again, now saved",
  },
  "marketing-kiosco": {
    kind: "chat",
    es: "Lee la personalización del kiosco y la muestra en el chat",
    en: "Reads the kiosk's personalization and shows it in the chat",
  },
  "marketing-kiosco-colores": {
    kind: "chat",
    es: "Prueba los colores en la vista previa del kiosco, sin guardar",
    en: "Tries the colors in the kiosk preview, without saving",
  },
  "marketing-metricas": {
    kind: "chat",
    es: "Lee el uso del trimestre y lo dibuja en el chat",
    en: "Reads the quarter's usage and draws it in the chat",
  },
  "uso-busquedas": {
    kind: "chat",
    es: "Lee el informe de búsquedas y lo dibuja en el chat",
    en: "Reads the searches report and draws it in the chat",
  },
  "uso-recorridos": {
    kind: "chat",
    es: "Lee el informe de rutas y lo dibuja en el chat",
    en: "Reads the routes report and draws it in the chat",
  },
  "operaciones-lugares": {
    kind: "look",
    es: "Lee los 248 lugares del mapa con los campos de una auditoría",
    en: "Reads the map's 248 places with the fields an audit checks",
  },
  "operaciones-formas": {
    kind: "look",
    es: "Revisa, piso por piso, qué lugares no tienen forma ni posición",
    en: "Checks, floor by floor, which places have no shape or position",
  },
  "ventas-abrir-mapa": {
    kind: "map",
    es: "Abre ETM Day! en el viewer",
    en: "Opens ETM Day! in the viewer",
  },
  "ventas-buscar-escenarios": {
    kind: "look",
    es: "Busca «escenario» en el mapa: encuentra 6",
    en: "Searches the map for “escenario”: finds 6",
  },
  "ventas-destacar-escenarios": {
    kind: "map",
    es: "Destaca los 6 escenarios en el viewer",
    en: "Highlights the 6 stages in the viewer",
  },
  "ventas-mapa-en-chat": {
    kind: "chat",
    es: "Dibuja el mapa del piso en el chat",
    en: "Draws the floor's map in the chat",
  },
  "ventas-ruta-accesible": {
    kind: "map",
    es: "Calcula la ruta sin escaleras y la dibuja en el viewer",
    en: "Works out the step-free route and draws it in the viewer",
  },
  "auditoria-kioscos": {
    kind: "look",
    es: "Lee los kioscos del Mapa de ejemplo: dos, uno inactivo",
    en: "Reads the Mapa de ejemplo's kiosks: two, one inactive",
  },
  "auditoria-campanas": {
    kind: "look",
    es: "Lee las campañas de su grupo de mapas: ninguna",
    en: "Reads the campaigns of its maps group: none",
  },
  "eventos-crear": {
    kind: "draft",
    es: "Crea el evento como borrador, con sus nombres, sus sábados y el mapa",
    en: "Creates the event as a draft, with its names, its Saturdays and the map",
  },
  "eventos-imagen": {
    kind: "draft",
    es: "Agrega la imagen del enlace al borrador del evento",
    en: "Adds the image from the link to the event's draft",
  },
  "eventos-revisar": {
    kind: "look",
    es: "Lee el borrador: siete sábados, la imagen y su revisión",
    en: "Reads the draft: seven Saturdays, the image and its revision",
  },
  "eventos-publicar": {
    kind: "request",
    es: "Pide publicar el evento, a la revisión que acaba de leer",
    en: "Asks to publish the event, at the revision it just read",
  },
  "pisos-grupo": {
    kind: "look",
    es: "Lee el grupo de mapas: sus pisos, sus idiomas y sus revisiones",
    en: "Reads the maps group: its floors, its languages and its revisions",
  },
  "pisos-nombre": {
    kind: "request",
    es: "Pide agregar «Azotea QA» como nombre en español de Rooftop QA",
    en: "Asks to add “Azotea QA” as Rooftop QA's Spanish name",
  },
  "pisos-bienvenida": {
    kind: "request",
    es: "Pide agregar el texto de bienvenida en español",
    en: "Asks to add the Spanish welcome text",
  },
  "pisos-crear": {
    kind: "request",
    es: "Pide crear el piso «Basement QA» bajo el Lobby",
    en: "Asks to create the “Basement QA” floor below the Lobby",
  },
  "campanas-extender": {
    kind: "request",
    es: "Pide cambiar la fecha de término de la campaña",
    en: "Asks to change the campaign's end date",
  },
  "anuncios-crear": {
    kind: "draft",
    es: "Crea el anuncio como borrador en los dos kioscos de la entrada norte",
    en: "Creates the ad as a draft on the two north entrance kiosks",
  },
  "anuncios-activar": {
    kind: "request",
    es: "Pide activar el anuncio",
    en: "Asks to activate the ad",
  },
  "kioscos-etiquetas": {
    kind: "request",
    es: "Pide agregar la etiqueta «entrada» al kiosco",
    en: "Asks to add the “entrada” tag to the kiosk",
  },
  "sync-estado": {
    kind: "look",
    es: "Lee el estado del Sync Center del cliente: 14 cambios esperan",
    en: "Reads the client's Sync Center status: 14 changes are waiting",
  },
  "sync-fallas": {
    kind: "look",
    es: "Lee las fallas de la última semana: dos",
    en: "Reads the last week's failures: two",
  },
  "sync-pendientes": {
    kind: "look",
    es: "Lee los cambios pendientes del Mapa de ejemplo, lugar por lugar",
    en: "Reads the Mapa de ejemplo's pending changes, place by place",
  },
  "sync-aceptar": {
    kind: "request",
    es: "Pide aceptar los tres cambios elegidos",
    en: "Asks to accept the three chosen changes",
  },
  "sync-capturar": {
    kind: "run",
    es: "Captura el CMS ahora: dos cambios nuevos",
    en: "Captures the CMS now: two new changes",
  },
  "rutas-mapas": {
    kind: "look",
    es: "Lee los errores de ruta de la semana, por mapa",
    en: "Reads the week's route errors, by map",
  },
  "rutas-pares": {
    kind: "look",
    es: "Lee las rutas que fallan una y otra vez en el Mapa de ejemplo",
    en: "Reads the routes that keep failing on the Mapa de ejemplo",
  },
  "rutas-ficha": {
    kind: "look",
    es: "Abre una falla: sin camino accesible hasta los baños",
    en: "Opens one failure: no step-free path to the restrooms",
  },
  "rutas-reejecutar": {
    kind: "run",
    es: "Vuelve a pedir la ruta: sigue sin camino",
    en: "Asks for the route again: still no path",
  },
  "rutas-cache": {
    kind: "look",
    es: "Lee el caché de rutas del mapa: es anterior a la última publicación",
    en: "Reads the map's route cache: it predates the last publish",
  },
  "rutas-regenerar": {
    kind: "request",
    es: "Pide regenerar el caché de rutas completo, sin saltarse resguardos",
    en: "Asks to regenerate the whole route cache, skipping no guard",
  },
  "keys-buscar": {
    kind: "look",
    es: "Busca las API keys activas del cliente: tres",
    en: "Looks up the client's active API keys: three",
  },
  "keys-ficha": {
    kind: "look",
    es: "Lee qué permite la key de la web pública, y su revisión",
    en: "Reads what the public website key allows, and its revision",
  },
  "keys-origenes": {
    kind: "request",
    es: "Pide agregar el sitio de pruebas a sus orígenes",
    en: "Asks to add the staging site to its origins",
  },
  "keys-rotar": {
    kind: "request",
    es: "Pide una key nueva con los mismos permisos; la antigua sigue funcionando",
    en: "Asks for a new key with the same grants; the old one keeps working",
  },
}
