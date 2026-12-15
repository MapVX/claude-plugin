// The part of the Firebase Web SDK the viewer's sign-in uses, bundled by
// `scripts/build.mjs` into `plugin/viewer/vendor/firebase/auth.js` as the global
// `MapVXFirebase`. Vendored rather than loaded from Google's CDN so the page
// keeps `script-src 'self'` for everything but Google's popup helper.
export { initializeApp } from "firebase/app"
export {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getRedirectResult,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  onIdTokenChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from "firebase/auth"
