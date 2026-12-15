// What Claude did in each captured run (src/data/runs/<id>.json), in words for people. The example
// conversations show this line instead of the tool call: the reader sees what was asked, what
// Claude did and what came back, not tool names or JSON. The calls themselves stay documented in
// the reference (/reference/tools/).
//
// `kind` picks the line's icon: look (reads MapVX), map (moves the viewer), chat (draws in the
// chat), draft (writes a draft) or request (asks a person to approve).

export type ActionKind = "look" | "map" | "chat" | "draft" | "request"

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
}
