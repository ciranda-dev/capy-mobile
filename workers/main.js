// Capy's Pear-end: the room worker lives in the capy-worker package, the one worker the phone and
// the desktop both run (the way hello-pear-react-native's workers/main.js is just
// require('hello-pear-worker')). Its own package.json#imports makes its require('pear-runtime')
// pear-mobile on a phone; nothing here changes per platform. `npm run bundle:bare` packs this file
// into src/worker.bundle.js, which src/worker/bus.ts starts as '/worker.bundle'.
require('capy-worker')
