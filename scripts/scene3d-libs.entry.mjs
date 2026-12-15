// The libraries the SDK's 3D scene needs, bundled by `scripts/build.mjs` into
// `plugin/viewer/vendor/mapvx-3d/index.js` as the global `MapVX3DLibs`, keyed by the module name
// the SDK asks for. The SDK's UMD build leaves three.js and deck.gl out and loads them with
// `require(name)` when a map opens in 3D; the viewer loads this file only then and answers those
// calls from it (see `load3DLibraries` in `plugin/viewer/app.js`). One shared three.js instance
// serves the scene and every loader, as the SDK expects.
import * as deckGeoLayers from "@deck.gl/geo-layers"
import * as deckLayers from "@deck.gl/layers"
import * as deckMapbox from "@deck.gl/mapbox"
import * as three from "three"
import * as meshopt from "three/addons/libs/meshopt_decoder.module.js"
import * as draco from "three/addons/loaders/DRACOLoader.js"
import * as gltf from "three/addons/loaders/GLTFLoader.js"
import * as ktx2 from "three/addons/loaders/KTX2Loader.js"

export const modules = {
  three: three,
  "three/addons/libs/meshopt_decoder.module.js": meshopt,
  "three/addons/loaders/DRACOLoader.js": draco,
  "three/addons/loaders/GLTFLoader.js": gltf,
  "three/addons/loaders/KTX2Loader.js": ktx2,
  "@deck.gl/geo-layers": deckGeoLayers,
  "@deck.gl/layers": deckLayers,
  "@deck.gl/mapbox": deckMapbox,
}
